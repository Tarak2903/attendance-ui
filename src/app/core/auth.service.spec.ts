import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService, decodeJwt } from './auth.service';
import { ConfigService } from './config.service';

const API = 'https://api.example.test/dev';

const TOKENS = {
  status: 'AUTHENTICATED',
  accessToken: 'access-1',
  idToken: 'id-1',
  refreshToken: 'refresh-1',
  expiresIn: 3600,
  tokenType: 'Bearer',
};

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(ConfigService).set({ apiBaseUrl: API, environment: 'dev' });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function loginOk(): void {
    auth.login(' tarak ', 'pw').subscribe();
    const req = http.expectOne(`${API}/auth/login`);
    expect(req.request.body).toEqual({ username: 'tarak', password: 'pw' });
    req.flush({ status: 'CHOOSE_METHOD', methods: ['TOTP', 'EMAIL_OTP'], session: 'S1', loginId: 'L1' });
  }

  it('login stores the pending state and no tokens yet', () => {
    loginOk();
    expect(auth.pending()).toEqual({ username: 'tarak', session: 'S1', loginId: 'L1', methods: ['TOTP', 'EMAIL_OTP'] });
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('login with a temporary password goes to NEW_PASSWORD_REQUIRED', () => {
    auth.login('u', 'tmp').subscribe();
    http.expectOne(`${API}/auth/login`).flush({ status: 'NEW_PASSWORD_REQUIRED', session: 'S0' });
    expect(auth.pending()?.session).toBe('S0');
    expect(auth.pending()?.methods).toEqual([]);
  });

  it('TOTP success keeps the access token in memory and the refresh token in sessionStorage', () => {
    loginOk();
    auth.verifyTotp(' 123456 ').subscribe();
    const req = http.expectOne(`${API}/auth/challenge`);
    expect(req.request.body).toEqual({ method: 'TOTP', username: 'tarak', session: 'S1', code: '123456' });
    req.flush(TOKENS);
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.accessToken).toBe('access-1');
    expect(auth.pending()).toBeNull();
    expect(sessionStorage.getItem('att.refreshToken')).toBe('refresh-1');
    expect(sessionStorage.getItem('att.accessToken')).toBeNull();
  });

  it('email OTP: step 1 sends loginId, step 2 sends the OTP session and the code', () => {
    loginOk();
    auth.sendEmailOtp().subscribe();
    const first = http.expectOne(`${API}/auth/challenge`);
    expect(first.request.body).toEqual({ method: 'EMAIL_OTP', username: 'tarak', loginId: 'L1' });
    first.flush({ status: 'OTP_SENT', session: 'S2', destination: 't***@gmail.com' });
    expect(auth.pending()?.destination).toBe('t***@gmail.com');

    auth.verifyEmailOtp('654321').subscribe();
    const second = http.expectOne(`${API}/auth/challenge`);
    expect(second.request.body).toEqual({ method: 'EMAIL_OTP', username: 'tarak', loginId: 'L1', session: 'S2', code: '654321' });
    second.flush(TOKENS);
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('email OTP wrong code keeps the sign-in alive using the fresh session', () => {
    loginOk();
    auth.sendEmailOtp().subscribe();
    http.expectOne(`${API}/auth/challenge`).flush({ status: 'OTP_SENT', session: 'S2' });

    let failed = false;
    auth.verifyEmailOtp('000000').subscribe({ error: () => (failed = true) });
    http
      .expectOne(`${API}/auth/challenge`)
      .flush({ error: 'INVALID_CODE', message: 'Incorrect code', session: 'S3' }, { status: 401, statusText: 'Unauthorized' });
    expect(failed).toBe(true);
    expect(auth.pending()?.otpSession).toBe('S3');
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('a dead session (NOT_AUTHORIZED) clears the pending sign-in', () => {
    loginOk();
    auth.verifyTotp('111111').subscribe({ error: () => undefined });
    http.expectOne(`${API}/auth/challenge`).flush({ error: 'NOT_AUTHORIZED' }, { status: 401, statusText: 'Unauthorized' });
    expect(auth.pending()).toBeNull();
  });

  it('TOTP enrolment: start returns the secret, finish signs in', () => {
    auth.login('u', 'pw').subscribe();
    http.expectOne(`${API}/auth/login`).flush({ status: 'CHOOSE_METHOD', methods: ['TOTP_SETUP', 'EMAIL_OTP'], session: 'S1', loginId: 'L1' });

    auth.startTotpSetup().subscribe((r) => expect(r.secretCode).toBe('SECRET'));
    const start = http.expectOne(`${API}/auth/mfa/totp/setup`);
    expect(start.request.body).toEqual({ action: 'start', username: 'u', session: 'S1' });
    start.flush({ secretCode: 'SECRET', otpauthUri: 'otpauth://totp/x', session: 'S9' });

    auth.finishTotpSetup('123456').subscribe();
    const fin = http.expectOne(`${API}/auth/mfa/totp/setup`);
    expect(fin.request.body).toEqual({ action: 'verify', username: 'u', session: 'S9', code: '123456' });
    fin.flush(TOKENS);
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('restoreSession trades the stored refresh token for an access token', () => {
    sessionStorage.setItem('att.refreshToken', 'refresh-1');
    let ok: boolean | undefined;
    auth.restoreSession().subscribe((v) => (ok = v));
    const req = http.expectOne(`${API}/auth/refresh`);
    expect(req.request.body).toEqual({ refreshToken: 'refresh-1' });
    req.flush({ accessToken: 'access-2' });
    expect(ok).toBe(true);
    expect(auth.accessToken).toBe('access-2');
  });

  it('restoreSession with a rejected refresh token clears the session', () => {
    sessionStorage.setItem('att.refreshToken', 'bad');
    let ok: boolean | undefined;
    auth.restoreSession().subscribe((v) => (ok = v));
    http.expectOne(`${API}/auth/refresh`).flush({ error: 'INVALID_REFRESH_TOKEN' }, { status: 401, statusText: 'Unauthorized' });
    expect(ok).toBe(false);
    expect(sessionStorage.getItem('att.refreshToken')).toBeNull();
  });

  it('parallel refreshes share one request', () => {
    sessionStorage.setItem('att.refreshToken', 'refresh-1');
    auth.refresh().subscribe();
    auth.refresh().subscribe();
    http.expectOne(`${API}/auth/refresh`).flush({ accessToken: 'access-3' });
  });

  it('logout calls the API, then clears every trace of the session', () => {
    loginOk();
    auth.verifyTotp('123456').subscribe();
    http.expectOne(`${API}/auth/challenge`).flush(TOKENS);

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth.logout();
    expect(navigate).toHaveBeenCalledWith(['/login']);
    http.expectOne(`${API}/auth/logout`).flush({ status: 'SIGNED_OUT' });
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.username()).toBeNull();
    expect(sessionStorage.getItem('att.refreshToken')).toBeNull();
  });

  it('decodeJwt reads claims and tolerates garbage', () => {
    const payload = btoa(JSON.stringify({ sub: 'u1', auth_time: 5 })).replace(/=+$/, '');
    expect(decodeJwt(`h.${payload}.s`)).toEqual({ sub: 'u1', auth_time: 5 });
    expect(decodeJwt('garbage')).toEqual({});
  });
});

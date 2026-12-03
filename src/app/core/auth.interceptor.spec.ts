import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { authInterceptor } from './auth.interceptor';
import { ConfigService } from './config.service';

const API = 'https://api.example.test/dev';

describe('authInterceptor', () => {
  let http: HttpClient;
  let ctrl: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    TestBed.inject(ConfigService).set({ apiBaseUrl: API, environment: 'dev' });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => ctrl.verify());

  /** Sign in by hand so there is an access token + refresh token. */
  function signIn(): void {
    auth.login('u', 'p').subscribe();
    ctrl.expectOne(`${API}/auth/login`).flush({ status: 'CHOOSE_METHOD', methods: ['TOTP'], session: 'S', loginId: 'L' });
    auth.verifyTotp('123456').subscribe();
    ctrl.expectOne(`${API}/auth/challenge`).flush({
      status: 'AUTHENTICATED', accessToken: 'A1', idToken: 'I1', refreshToken: 'R1', expiresIn: 3600, tokenType: 'Bearer',
    });
  }

  it('adds the bearer token to protected API calls', () => {
    signIn();
    http.get(`${API}/attendance/history`).subscribe();
    expect(ctrl.expectOne(`${API}/attendance/history`).request.headers.get('Authorization')).toBe('Bearer A1');
  });

  it('does not add a token to the sign-in endpoints', () => {
    http.post(`${API}/auth/login`, {}).subscribe();
    expect(ctrl.expectOne(`${API}/auth/login`).request.headers.has('Authorization')).toBe(false);
  });

  it('never sends the token to another origin', () => {
    signIn();
    http.get('https://other.example.test/x').subscribe();
    expect(ctrl.expectOne('https://other.example.test/x').request.headers.has('Authorization')).toBe(false);
  });

  it('on 401 refreshes once and retries the request with the new token', () => {
    signIn();
    let body: unknown;
    http.get(`${API}/attendance/history`).subscribe((b) => (body = b));
    ctrl.expectOne(`${API}/attendance/history`).flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    ctrl.expectOne(`${API}/auth/refresh`).flush({ accessToken: 'A2' });
    const retry = ctrl.expectOne(`${API}/attendance/history`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer A2');
    retry.flush({ items: [] });
    expect(body).toEqual({ items: [] });
  });

  it('when refresh fails, clears the session and sends the user to the login page', () => {
    signIn();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    let failed = false;
    http.get(`${API}/me`).subscribe({ error: () => (failed = true) });
    ctrl.expectOne(`${API}/me`).flush({}, { status: 401, statusText: 'Unauthorized' });
    ctrl.expectOne(`${API}/auth/refresh`).flush({ error: 'INVALID_REFRESH_TOKEN' }, { status: 401, statusText: 'Unauthorized' });
    expect(failed).toBe(true);
    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { expired: 1 } });
  });

  it('non-401 errors pass through untouched', () => {
    signIn();
    let status = 0;
    http.post(`${API}/attendance`, {}).subscribe({ error: (e) => (status = e.status) });
    ctrl.expectOne(`${API}/attendance`).flush({ message: 'Already marked today' }, { status: 409, statusText: 'Conflict' });
    expect(status).toBe(409);
  });
});

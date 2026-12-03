import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, of, shareReplay, tap, throwError } from 'rxjs';
import { SESSION_ENDED_CODES, errorBody, errorCode } from './auth-errors';
import { ConfigService } from './config.service';
import { LoginResponse, OtpSentResponse, PendingLogin, Tokens, TotpSetupStart } from './models';

const REFRESH_KEY = 'att.refreshToken';
const USER_KEY = 'att.username';

/** Decode the payload of a JWT (display only; the Gateway authorizer does the real verification). */
export function decodeJwt(token: string): Record<string, unknown> {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4)));
  } catch {
    return {};
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ConfigService);
  private readonly router = inject(Router);

  /** Access token lives in memory only; the refresh token is kept in sessionStorage (cleared on tab close). */
  private readonly accessTokenSig = signal<string | null>(null);
  private readonly usernameSig = signal<string | null>(sessionStorage.getItem(USER_KEY));
  readonly pending = signal<PendingLogin | null>(null);

  readonly isAuthenticated = computed(() => this.accessTokenSig() !== null);
  readonly username = this.usernameSig.asReadonly();

  private refreshInFlight$: Observable<string> | null = null;

  get accessToken(): string | null {
    return this.accessTokenSig();
  }

  private url(path: string): string {
    return `${this.config.apiBaseUrl}${path}`;
  }

  // ------------------------------------------------------------------ step 1: password
  login(username: string, password: string): Observable<LoginResponse> {
    const user = username.trim();
    return this.http.post<LoginResponse>(this.url('/auth/login'), { username: user, password }).pipe(
      tap((res) => {
        this.pending.set(
          res.status === 'CHOOSE_METHOD'
            ? { username: user, session: res.session, loginId: res.loginId, methods: res.methods }
            : { username: user, session: res.session, methods: [] },
        );
      }),
    );
  }

  setNewPassword(newPassword: string): Observable<LoginResponse> {
    const p = this.requirePending();
    return this.http
      .post<LoginResponse>(this.url('/auth/challenge'), {
        method: 'NEW_PASSWORD',
        username: p.username,
        session: p.session,
        newPassword,
      })
      .pipe(
        tap((res) => {
          if (res.status === 'CHOOSE_METHOD') {
            this.pending.set({ username: p.username, session: res.session, loginId: res.loginId, methods: res.methods });
          }
        }),
        catchError((err) => this.endSessionIfDead(err)),
      );
  }

  // ------------------------------------------------------------------ step 2a: authenticator app
  verifyTotp(code: string): Observable<Tokens> {
    const p = this.requirePending();
    return this.http
      .post<Tokens>(this.url('/auth/challenge'), {
        method: 'TOTP',
        username: p.username,
        session: p.session,
        code: code.trim(),
      })
      .pipe(
        tap((t) => this.completeLogin(p.username, t)),
        catchError((err) => this.endSessionIfDead(err)),
      );
  }

  // ------------------------------------------------------------------ self-service sign-up
  signUp(email: string, password: string): Observable<unknown> {
    return this.http.post(this.url('/auth/signup'), { action: 'register', email, password });
  }

  confirmSignUp(email: string, code: string): Observable<unknown> {
    return this.http.post(this.url('/auth/signup'), { action: 'confirm', email, code: code.trim() });
  }

  resendSignUpCode(email: string): Observable<unknown> {
    return this.http.post(this.url('/auth/signup'), { action: 'resend', email });
  }

  /** First-time enrolment: returns the secret + otpauth URI to show as a QR code. */
  startTotpSetup(): Observable<TotpSetupStart> {
    const p = this.requirePending();
    return this.http
      .post<TotpSetupStart>(this.url('/auth/mfa/totp/setup'), {
        action: 'start',
        username: p.username,
        session: p.session,
      })
      .pipe(
        tap((res) => this.pending.set({ ...p, session: res.session })),
        catchError((err) => this.endSessionIfDead(err)),
      );
  }

  finishTotpSetup(code: string): Observable<Tokens> {
    const p = this.requirePending();
    return this.http
      .post<Tokens>(this.url('/auth/mfa/totp/setup'), {
        action: 'verify',
        username: p.username,
        session: p.session,
        code: code.trim(),
      })
      .pipe(
        tap((t) => this.completeLogin(p.username, t)),
        catchError((err) => this.endSessionIfDead(err)),
      );
  }

  // ------------------------------------------------------------------ step 2b: emailed code
  sendEmailOtp(): Observable<OtpSentResponse> {
    const p = this.requirePending();
    return this.http
      .post<OtpSentResponse>(this.url('/auth/challenge'), {
        method: 'EMAIL_OTP',
        username: p.username,
        loginId: p.loginId,
      })
      .pipe(
        tap((res) => this.pending.set({ ...p, otpSession: res.session, destination: res.destination })),
        catchError((err) => this.endSessionIfDead(err)),
      );
  }

  verifyEmailOtp(code: string): Observable<Tokens> {
    const p = this.requirePending();
    return this.http
      .post<Tokens>(this.url('/auth/challenge'), {
        method: 'EMAIL_OTP',
        username: p.username,
        loginId: p.loginId,
        session: p.otpSession,
        code: code.trim(),
      })
      .pipe(
        tap((t) => this.completeLogin(p.username, t)),
        catchError((err) => {
          // Wrong code with attempts left: Cognito hands back a fresh session to retry with.
          const fresh = errorBody(err)?.session;
          if (errorCode(err) === 'INVALID_CODE' && fresh) {
            this.pending.set({ ...p, otpSession: fresh });
            return throwError(() => err);
          }
          return this.endSessionIfDead(err);
        }),
      );
  }

  // ------------------------------------------------------------------ session
  private completeLogin(username: string, t: Tokens): void {
    this.accessTokenSig.set(t.accessToken);
    this.usernameSig.set(username);
    sessionStorage.setItem(USER_KEY, username);
    if (t.refreshToken) {
      sessionStorage.setItem(REFRESH_KEY, t.refreshToken);
    }
    this.pending.set(null);
  }

  /** At startup (page reload): trade the stored refresh token for a new access token. */
  restoreSession(): Observable<boolean> {
    if (!sessionStorage.getItem(REFRESH_KEY)) {
      return of(false);
    }
    return this.refresh().pipe(
      map(() => true),
      catchError(() => {
        this.clearSession();
        return of(false);
      }),
    );
  }

  /** Single-flight refresh so parallel 401s share one call. */
  refresh(): Observable<string> {
    if (this.refreshInFlight$) {
      return this.refreshInFlight$;
    }
    const refreshToken = sessionStorage.getItem(REFRESH_KEY);
    if (!refreshToken) {
      return throwError(() => new Error('No refresh token'));
    }
    this.refreshInFlight$ = this.http
      .post<{ accessToken: string }>(this.url('/auth/refresh'), { refreshToken })
      .pipe(
        map((r) => r.accessToken),
        tap((token) => this.accessTokenSig.set(token)),
        finalize(() => (this.refreshInFlight$ = null)),
        shareReplay(1),
      );
    return this.refreshInFlight$;
  }

  /** Revoke refresh tokens server-side, then clear local state. */
  logout(): void {
    if (this.accessTokenSig()) {
      // Best effort: even if this fails the local session is cleared below.
      this.http.post(this.url('/auth/logout'), {}).pipe(catchError(() => of(null))).subscribe();
    }
    this.clearSession();
    void this.router.navigate(['/login']);
  }

  /** Clear local state without calling the API (e.g. the session is already invalid). */
  clearSession(): void {
    this.accessTokenSig.set(null);
    this.usernameSig.set(null);
    this.pending.set(null);
    sessionStorage.removeItem(REFRESH_KEY);
    sessionStorage.removeItem(USER_KEY);
  }

  cancelLogin(): void {
    this.pending.set(null);
  }

  private requirePending(): PendingLogin {
    const p = this.pending();
    if (!p) {
      throw new Error('No sign-in in progress');
    }
    return p;
  }

  private endSessionIfDead(err: unknown): Observable<never> {
    const code = errorCode(err);
    if (code && SESSION_ENDED_CODES.has(code)) {
      this.pending.set(null);
    }
    return throwError(() => err);
  }
}

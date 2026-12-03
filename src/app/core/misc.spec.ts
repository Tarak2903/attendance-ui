import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { errorMessage } from './auth-errors';
import { AuthService } from './auth.service';
import { ConfigService } from './config.service';
import { authGuard, guestGuard, pendingLoginGuard } from './guards';
import { passwordProblems } from '../pages/new-password';
import { formatDate, formatTimeIst, todayIst } from './time';

describe('time helpers (IST)', () => {
  it('todayIst rolls over at IST midnight, not UTC midnight', () => {
    expect(todayIst(new Date('2026-12-03T18:29:00Z'))).toBe('2026-12-03'); // 23:59 IST
    expect(todayIst(new Date('2026-12-03T18:31:00Z'))).toBe('2026-12-04'); // 00:01 IST next day
  });

  it('formats the IST wall-clock time of an ISO timestamp', () => {
    expect(formatTimeIst('2026-12-03T09:45:12+05:30').toLowerCase()).toBe('09:45 am');
    expect(formatTimeIst('2026-12-03T21:05:00+05:30').toLowerCase()).toBe('09:05 pm');
    expect(formatTimeIst('not a date')).toBe('not a date');
  });

  it('formats a date', () => {
    expect(formatDate('2026-12-03')).toMatch(/Thu.*3 Dec.*2026/);
  });
});

describe('password rules', () => {
  it('flags every missing requirement', () => {
    expect(passwordProblems('abc')).toEqual(['at least 10 characters', 'an uppercase letter', 'a number', 'a symbol']);
  });
  it('accepts a strong password', () => {
    expect(passwordProblems('Str0ng-Passw0rd!')).toEqual([]);
  });
});

describe('error messages', () => {
  const err = (status: number, body: unknown) => new HttpErrorResponse({ status, error: body });

  it('maps known API error codes', () => {
    expect(errorMessage(err(401, { error: 'INVALID_CREDENTIALS' }))).toBe('Incorrect username or password.');
    expect(errorMessage(err(429, { error: 'OTP_RESEND_THROTTLED' }))).toContain('wait a minute');
  });
  it('explains network failures and server errors', () => {
    expect(errorMessage(err(0, null))).toContain('Cannot reach the server');
    expect(errorMessage(err(500, { message: 'Internal server error' }))).toContain('server had a problem');
  });
  it('shows the 409 message from the backend', () => {
    expect(errorMessage(err(409, { message: 'Already marked today' }))).toBe('Already marked today');
  });
});

describe('route guards', () => {
  let auth: AuthService;
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(ConfigService).set({ apiBaseUrl: 'https://x/dev', environment: 'dev' });
    auth = TestBed.inject(AuthService);
  });

  const run = (guard: typeof authGuard) => TestBed.runInInjectionContext(() => guard({} as never, {} as never));
  const url = (r: unknown) => TestBed.inject(Router).serializeUrl(r as UrlTree);

  it('authGuard blocks anonymous users', () => {
    expect(url(run(authGuard))).toBe('/login');
  });

  it('pendingLoginGuard needs a password step first', () => {
    expect(url(run(pendingLoginGuard))).toBe('/login');
    auth.pending.set({ username: 'u', session: 's', methods: [] });
    expect(run(pendingLoginGuard)).toBe(true);
  });

  it('guestGuard lets anonymous users reach the login page', () => {
    expect(run(guestGuard)).toBe(true);
  });
});

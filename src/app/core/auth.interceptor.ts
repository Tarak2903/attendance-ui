import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { ConfigService } from './config.service';

/** Endpoints that must NOT carry a bearer token (sign-in steps and token refresh). */
const PUBLIC_PATHS = ['/auth/login', '/auth/challenge', '/auth/mfa/totp/setup', '/auth/refresh', '/auth/signup'];

function withToken(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const config = inject(ConfigService);
  const auth = inject(AuthService);
  const router = inject(Router);

  // Only talk to our own API; never leak the token to another origin.
  if (!req.url.startsWith(config.apiBaseUrl)) {
    return next(req);
  }
  const path = req.url.slice(config.apiBaseUrl.length);
  if (PUBLIC_PATHS.some((p) => path.startsWith(p))) {
    return next(req);
  }

  return next(withToken(req, auth.accessToken)).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401) {
        return throwError(() => err);
      }
      // Access token expired (or revoked): refresh once and retry the original request.
      return auth.refresh().pipe(
        switchMap((token) => next(withToken(req, token))),
        catchError((refreshErr: unknown) => {
          auth.clearSession();
          void router.navigate(['/login'], { queryParams: { expired: 1 } });
          return throwError(() => refreshErr);
        }),
      );
    }),
  );
};

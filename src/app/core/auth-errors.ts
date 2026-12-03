import { HttpErrorResponse } from '@angular/common/http';

const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'Incorrect username or password.',
  INVALID_CODE: 'That code is not correct. Please try again.',
  NOT_AUTHORIZED: 'Your sign-in session expired or too many attempts were made. Please sign in again.',
  OTP_RESEND_THROTTLED: 'Please wait a minute before requesting another code.',
  TOO_MANY_REQUESTS: 'Too many requests. Please wait a moment and try again.',
  INVALID_PASSWORD: 'That password does not meet the password rules.',
  PASSWORD_RESET_REQUIRED: 'A password reset is required. Contact your administrator.',
  MISSING_FIELDS: 'Please fill in all fields.',
  INVALID_EMAIL: 'Please enter a valid email address.',
  ACCOUNT_EXISTS: 'An account with this email already exists. Sign in instead.',
  CODE_MISMATCH: 'That code is not correct. Please try again.',
  CODE_EXPIRED: 'That code has expired. Use "Send a new code".',
};

/** Error codes that mean the sign-in attempt can no longer continue. */
export const SESSION_ENDED_CODES = new Set(['NOT_AUTHORIZED', 'MISCONFIGURED', 'UNSUPPORTED_CHALLENGE']);

interface ApiErrorBody {
  error?: string;
  message?: string;
  session?: string;
}

export function errorBody(err: unknown): ApiErrorBody | null {
  return err instanceof HttpErrorResponse ? ((err.error as ApiErrorBody | null) ?? null) : null;
}

export function errorCode(err: unknown): string | undefined {
  return errorBody(err)?.error;
}

export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) {
      return 'Cannot reach the server. Check your connection and try again.';
    }
    const body = errorBody(err);
    if (body?.error && MESSAGES[body.error]) {
      return MESSAGES[body.error];
    }
    if (err.status === 401 || err.status === 403) {
      return 'You are not authorised. Please sign in again.';
    }
    if (err.status === 409 && body?.message) {
      return body.message;
    }
    if (err.status >= 500) {
      return 'The server had a problem. Please try again shortly.';
    }
    if (body?.message) {
      return body.message;
    }
  }
  return 'Something went wrong. Please try again.';
}

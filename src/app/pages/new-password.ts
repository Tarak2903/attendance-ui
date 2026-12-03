import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../core/auth-errors';
import { AuthService } from '../core/auth.service';

/** Mirrors the user pool policy: 10+ chars, upper, lower, number, symbol. */
export function passwordProblems(pw: string): string[] {
  const problems: string[] = [];
  if (pw.length < 10) problems.push('at least 10 characters');
  if (!/[a-z]/.test(pw)) problems.push('a lowercase letter');
  if (!/[A-Z]/.test(pw)) problems.push('an uppercase letter');
  if (!/[0-9]/.test(pw)) problems.push('a number');
  if (!/[^A-Za-z0-9]/.test(pw)) problems.push('a symbol');
  return problems;
}

function matchValidator(group: AbstractControl): ValidationErrors | null {
  return group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true };
}

@Component({
  selector: 'app-new-password',
  imports: [ReactiveFormsModule],
  template: `
    <section class="card narrow">
      <h1>Set a new password</h1>
      <p class="muted">Your administrator gave you a temporary password. Choose your own to continue.</p>

      @if (error()) {
        <div class="alert error" role="alert">{{ error() }}</div>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="field">
          <label for="password">New password</label>
          <input id="password" type="password" formControlName="password" autocomplete="new-password" />
          @if (problems().length && form.controls.password.dirty) {
            <span class="error-text">Needs {{ problems().join(', ') }}.</span>
          } @else {
            <span class="hint">At least 10 characters with upper and lower case, a number and a symbol.</span>
          }
        </div>
        <div class="field">
          <label for="confirm">Confirm password</label>
          <input id="confirm" type="password" formControlName="confirm" autocomplete="new-password" />
          @if (form.hasError('mismatch') && form.controls.confirm.dirty) {
            <span class="error-text">Passwords do not match.</span>
          }
        </div>
        <button class="btn block" type="submit" [disabled]="busy() || form.invalid || problems().length > 0">
          {{ busy() ? 'Saving…' : 'Save password' }}
        </button>
      </form>
    </section>
  `,
})
export class NewPasswordPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly form = this.fb.nonNullable.group(
    { password: ['', [Validators.required]], confirm: ['', [Validators.required]] },
    { validators: matchValidator },
  );

  protected problems(): string[] {
    const pw = this.form.controls.password.value;
    return pw ? passwordProblems(pw) : [];
  }

  submit(): void {
    if (this.form.invalid || this.busy() || this.problems().length) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.auth.setNewPassword(this.form.controls.password.value).subscribe({
      next: () => {
        this.busy.set(false);
        void this.router.navigate(['/verify']);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
        if (!this.auth.pending()) {
          void this.router.navigate(['/login']);
        }
      },
    });
  }
}

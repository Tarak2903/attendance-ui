import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../core/auth-errors';
import { AuthService } from '../core/auth.service';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  return group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true };
}

@Component({
  selector: 'app-signup',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <section class="card narrow">
      @if (step() === 'details') {
        <h1>Create account</h1>
        <p class="muted">We will email you a code to verify your address.</p>

        @if (error()) {
          <div class="alert error" role="alert">{{ error() }}</div>
        }

        <form [formGroup]="detailsForm" (ngSubmit)="register()" novalidate>
          <div class="field">
            <label for="email">Email</label>
            <input id="email" type="email" formControlName="email" autocomplete="email" autocapitalize="none" spellcheck="false" />
          </div>
          <div class="field">
            <label for="password">Password</label>
            <input id="password" type="password" formControlName="password" autocomplete="new-password" />
            <small class="muted">At least 10 characters with upper and lower case, a number and a symbol.</small>
          </div>
          <div class="field">
            <label for="confirm">Confirm password</label>
            <input id="confirm" type="password" formControlName="confirm" autocomplete="new-password" />
            @if (detailsForm.touched && detailsForm.hasError('mismatch')) {
              <small class="error-text">Passwords do not match.</small>
            }
          </div>
          <button class="btn block" type="submit" [disabled]="busy() || detailsForm.invalid">
            {{ busy() ? 'Creating…' : 'Create account' }}
          </button>
        </form>
      } @else {
        <h1>Verify your email</h1>
        <p class="muted">Enter the 6-digit code we sent to {{ email() }}.</p>

        @if (info()) {
          <div class="alert info" role="status">{{ info() }}</div>
        }
        @if (error()) {
          <div class="alert error" role="alert">{{ error() }}</div>
        }

        <form [formGroup]="codeForm" (ngSubmit)="confirm()" novalidate>
          <div class="field">
            <label for="code">Verification code</label>
            <input id="code" type="text" inputmode="numeric" formControlName="code" autocomplete="one-time-code" maxlength="6" />
          </div>
          <button class="btn block" type="submit" [disabled]="busy() || codeForm.invalid">
            {{ busy() ? 'Verifying…' : 'Verify' }}
          </button>
        </form>
        <p class="muted"><button class="btn link" type="button" (click)="resend()" [disabled]="busy()">Send a new code</button></p>
      }
      <p class="muted">Already have an account? <a routerLink="/login">Sign in</a></p>
    </section>
  `,
})
export class SignupPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly step = signal<'details' | 'code'>('details');
  protected readonly email = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly info = signal('');

  protected readonly detailsForm = this.fb.nonNullable.group(
    {
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required]],
      confirm: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );
  protected readonly codeForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  register(): void {
    if (this.detailsForm.invalid || this.busy()) {
      return;
    }
    const { email, password } = this.detailsForm.getRawValue();
    this.busy.set(true);
    this.error.set('');
    this.auth.signUp(email.trim(), password).subscribe({
      next: () => {
        this.busy.set(false);
        this.email.set(email.trim().toLowerCase());
        this.step.set('code');
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  confirm(): void {
    if (this.codeForm.invalid || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.auth.confirmSignUp(this.email(), this.codeForm.getRawValue().code).subscribe({
      next: () => {
        this.busy.set(false);
        void this.router.navigate(['/login'], { queryParams: { registered: 1 } });
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  resend(): void {
    this.busy.set(true);
    this.error.set('');
    this.info.set('');
    this.auth.resendSignUpCode(this.email()).subscribe({
      next: () => {
        this.busy.set(false);
        this.info.set('A new code is on its way.');
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}

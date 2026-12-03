import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { errorMessage } from '../core/auth-errors';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <section class="card narrow">
      <h1>Sign in</h1>
      <p class="muted">Use your attendance account. You will verify with a second step next.</p>

      @if (expired) {
        <div class="alert info" role="status">Your session ended. Please sign in again.</div>
      }
      @if (registered) {
        <div class="alert info" role="status">Account created. Sign in to continue.</div>
      }
      @if (error()) {
        <div class="alert error" role="alert">{{ error() }}</div>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="field">
          <label for="username">Username</label>
          <input id="username" type="text" formControlName="username" autocomplete="username" autocapitalize="none" spellcheck="false" />
        </div>
        <div class="field">
          <label for="password">Password</label>
          <input id="password" type="password" formControlName="password" autocomplete="current-password" />
        </div>
        <button class="btn block" type="submit" [disabled]="busy() || form.invalid">
          {{ busy() ? 'Signing in…' : 'Continue' }}
        </button>
      </form>
      <p class="muted">New here? <a routerLink="/signup">Create an account</a></p>
    </section>
  `,
})
export class LoginPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly expired = this.query.has('expired');
  protected readonly registered = this.query.has('registered');

  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly form = this.fb.nonNullable.group({
    username: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  submit(): void {
    if (this.form.invalid || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    const { username, password } = this.form.getRawValue();
    this.auth.login(username, password).subscribe({
      next: (res) => {
        this.busy.set(false);
        void this.router.navigate([res.status === 'NEW_PASSWORD_REQUIRED' ? '/new-password' : '/verify']);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
        this.form.controls.password.reset('');
      },
    });
  }
}

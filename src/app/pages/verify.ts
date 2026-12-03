import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorCode, errorMessage } from '../core/auth-errors';
import { AuthService } from '../core/auth.service';

type Step = 'choose' | 'totp' | 'setup' | 'email';

const RESEND_SECONDS = 60;

@Component({
  selector: 'app-verify',
  imports: [ReactiveFormsModule],
  template: `
    <section class="card narrow">
      <h1>Verify it's you</h1>
      <p class="muted">Signed in as <strong>{{ pending()?.username }}</strong>. Choose a second step.</p>

      @if (error()) {
        <div class="alert error" role="alert">{{ error() }}</div>
      }
      @if (info()) {
        <div class="alert success" role="status">{{ info() }}</div>
      }

      @switch (step()) {
        @case ('choose') {
          <div class="stack">
            @if (has('TOTP')) {
              <button class="btn block" type="button" (click)="chooseTotp()">Use my authenticator app</button>
            }
            @if (has('TOTP_SETUP')) {
              <button class="btn block" type="button" [disabled]="busy()" (click)="chooseSetup()">
                Set up an authenticator app
              </button>
            }
            @if (has('EMAIL_OTP')) {
              <button class="btn secondary block" type="button" [disabled]="busy()" (click)="chooseEmail()">
                Email me a code
              </button>
            }
            <button class="btn link" type="button" (click)="cancel()">Use a different account</button>
          </div>
        }

        @case ('totp') {
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="field">
              <label for="code">6-digit code from your authenticator app</label>
              <input id="code" class="code-input" formControlName="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" />
            </div>
            <button class="btn block" type="submit" [disabled]="busy() || form.invalid">{{ busy() ? 'Verifying…' : 'Verify' }}</button>
          </form>
          <p><button class="btn link" type="button" (click)="back()">Choose another method</button></p>
        }

        @case ('setup') {
          <p>Scan this QR code with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…), then enter the code it shows.</p>
          @if (qr()) {
            <img class="qr" [src]="qr()" width="200" height="200" alt="QR code to add this account to your authenticator app" />
          }
          @if (secret()) {
            <p class="muted">Can't scan? Enter this key manually:<br /><code>{{ secret() }}</code></p>
          }
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="field">
              <label for="code">6-digit code</label>
              <input id="code" class="code-input" formControlName="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" />
            </div>
            <button class="btn block" type="submit" [disabled]="busy() || form.invalid">{{ busy() ? 'Verifying…' : 'Finish setup' }}</button>
          </form>
          <p><button class="btn link" type="button" (click)="back()">Choose another method</button></p>
        }

        @case ('email') {
          <p>We sent a 6-digit code to <strong>{{ pending()?.destination || 'your email' }}</strong>. It expires in 5 minutes.</p>
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="field">
              <label for="code">Email code</label>
              <input id="code" class="code-input" formControlName="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" />
            </div>
            <button class="btn block" type="submit" [disabled]="busy() || form.invalid">{{ busy() ? 'Verifying…' : 'Verify' }}</button>
          </form>
          <p>
            <button class="btn link" type="button" [disabled]="busy() || cooldown() > 0" (click)="resend()">
              {{ cooldown() > 0 ? 'Resend code in ' + cooldown() + 's' : 'Resend code' }}
            </button>
            ·
            <button class="btn link" type="button" (click)="back()">Choose another method</button>
          </p>
        }
      }
    </section>
  `,
  styles: `
    .qr {
      display: block;
      margin: 0 auto 1rem;
      border: 1px solid var(--border);
      border-radius: 8px;
    }
    code {
      word-break: break-all;
    }
  `,
})
export class VerifyPage implements OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly pending = this.auth.pending;
  protected readonly step = signal<Step>('choose');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly info = signal('');
  protected readonly qr = signal('');
  protected readonly secret = signal('');
  protected readonly cooldown = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;

  protected readonly methods = computed(() => this.pending()?.methods ?? []);
  protected readonly form = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  protected has(m: 'TOTP' | 'TOTP_SETUP' | 'EMAIL_OTP'): boolean {
    return this.methods().includes(m);
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }

  chooseTotp(): void {
    this.reset('totp');
  }

  async chooseSetup(): Promise<void> {
    this.begin();
    this.auth.startTotpSetup().subscribe({
      next: async (res) => {
        // qrcode is CommonJS: depending on the bundler its API is on the namespace or on `default`.
        // A QR failure must not block enrolment: the secret key can be typed into the app instead.
        try {
          const mod: any = await import('qrcode');
          const QRCode = typeof mod.toDataURL === 'function' ? mod : mod.default;
          this.qr.set(await QRCode.toDataURL(res.otpauthUri, { width: 200, margin: 1 }));
        } catch {
          this.qr.set('');
        }
        this.secret.set(res.secretCode);
        this.busy.set(false);
        this.reset('setup');
      },
      error: (err) => this.fail(err),
    });
  }

  chooseEmail(): void {
    this.begin();
    this.auth.sendEmailOtp().subscribe({
      next: () => {
        this.busy.set(false);
        this.reset('email');
        this.startCooldown();
      },
      error: (err) => this.fail(err),
    });
  }

  resend(): void {
    this.begin();
    this.auth.sendEmailOtp().subscribe({
      next: () => {
        this.busy.set(false);
        this.info.set('A new code was sent.');
        this.startCooldown();
      },
      error: (err) => this.fail(err),
    });
  }

  submit(): void {
    if (this.form.invalid || this.busy()) {
      return;
    }
    const code = this.form.controls.code.value;
    const step = this.step();
    const call =
      step === 'totp' ? this.auth.verifyTotp(code) : step === 'setup' ? this.auth.finishTotpSetup(code) : this.auth.verifyEmailOtp(code);
    this.begin();
    call.subscribe({
      next: () => {
        this.busy.set(false);
        void this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        this.form.controls.code.reset('');
        this.fail(err);
      },
    });
  }

  back(): void {
    this.stopTimer();
    this.reset('choose');
  }

  cancel(): void {
    this.auth.cancelLogin();
    void this.router.navigate(['/login']);
  }

  private begin(): void {
    this.busy.set(true);
    this.error.set('');
    this.info.set('');
  }

  private reset(step: Step): void {
    this.step.set(step);
    this.form.reset({ code: '' });
    this.error.set('');
  }

  private fail(err: unknown): void {
    this.busy.set(false);
    this.error.set(errorMessage(err));
    // The sign-in attempt can no longer continue (expired / locked): go back to the start.
    if (!this.auth.pending() || errorCode(err) === 'NOT_AUTHORIZED') {
      this.auth.cancelLogin();
      void this.router.navigate(['/login'], { queryParams: { expired: 1 } });
    }
  }

  private startCooldown(): void {
    this.stopTimer();
    this.cooldown.set(RESEND_SECONDS);
    this.timer = setInterval(() => {
      this.cooldown.update((s) => Math.max(0, s - 1));
      if (this.cooldown() === 0) {
        this.stopTimer();
      }
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

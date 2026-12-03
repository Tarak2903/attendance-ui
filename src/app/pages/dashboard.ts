import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AttendanceApi } from '../core/attendance-api';
import { errorMessage } from '../core/auth-errors';
import { AuthService } from '../core/auth.service';
import { AttendanceRecord } from '../core/models';
import { formatDate, formatTimeIst, todayIst } from '../core/time';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink],
  template: `
    <section class="card">
      <h1>Hello, {{ auth.username() }}</h1>
      <p class="muted">{{ todayLabel }}</p>

      @if (error()) {
        <div class="alert error" role="alert">{{ error() }}</div>
      }

      @if (loading()) {
        <p class="muted">Loading…</p>
      } @else if (today(); as rec) {
        <div class="alert success" role="status">
          Attendance marked at <strong>{{ time(rec.markedAt) }}</strong> (signed in at {{ time(rec.signInAt) }}).
        </div>
      } @else {
        <p>You have not marked attendance today.</p>
        <button class="btn" type="button" [disabled]="busy()" (click)="mark()">
          {{ busy() ? 'Marking…' : 'Mark attendance' }}
        </button>
      }
    </section>

    <section class="card recent">
      <h2>Recent days</h2>
      @if (recent().length) {
        <table>
          <thead>
            <tr><th>Date</th><th>Signed in</th><th>Marked</th></tr>
          </thead>
          <tbody>
            @for (r of recent(); track r.date) {
              <tr>
                <td>{{ date(r.date) }}</td>
                <td>{{ time(r.signInAt) }}</td>
                <td>{{ time(r.markedAt) }}</td>
              </tr>
            }
          </tbody>
        </table>
        <p class="more"><a routerLink="/history">View full history</a></p>
      } @else if (!loading()) {
        <p class="muted">No attendance recorded in the last 7 days.</p>
      }
    </section>
  `,
  styles: `
    .recent {
      margin-top: 1rem;
    }
    .more {
      margin: 1rem 0 0;
    }
  `,
})
export class DashboardPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AttendanceApi);

  protected readonly todayLabel = formatDate(todayIst());
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly items = signal<AttendanceRecord[]>([]);

  protected readonly today = computed(() => this.items().find((r) => r.date === todayIst()) ?? null);
  protected readonly recent = computed(() => this.items().slice(0, 7));
  protected readonly time = formatTimeIst;
  protected readonly date = formatDate;

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api.history(7).subscribe({
      next: (res) => {
        this.items.set(res.items);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }

  mark(): void {
    this.busy.set(true);
    this.error.set('');
    this.api.mark().subscribe({
      next: (rec) => {
        this.items.update((list) => [rec, ...list.filter((r) => r.date !== rec.date)]);
        this.busy.set(false);
      },
      error: (err) => {
        this.busy.set(false);
        if (err?.status === 409) {
          // Already marked today (e.g. from another tab): just refresh.
          this.load();
          return;
        }
        this.error.set(errorMessage(err));
      },
    });
  }
}

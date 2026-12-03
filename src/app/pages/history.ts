import { Component, OnInit, inject, signal } from '@angular/core';
import { AttendanceApi } from '../core/attendance-api';
import { errorMessage } from '../core/auth-errors';
import { AttendanceRecord } from '../core/models';
import { formatDate, formatTimeIst } from '../core/time';

@Component({
  selector: 'app-history',
  template: `
    <section class="card">
      <h1>Attendance history</h1>

      <div class="field range">
        <label for="days">Show</label>
        <select id="days" (change)="change($any($event.target).value)">
          @for (opt of options; track opt.value) {
            <option [value]="opt.value" [selected]="opt.value === days()">{{ opt.label }}</option>
          }
        </select>
      </div>

      @if (error()) {
        <div class="alert error" role="alert">{{ error() }}</div>
      }

      @if (loading()) {
        <p class="muted">Loading…</p>
      } @else if (items().length) {
        <table>
          <thead>
            <tr><th>Date</th><th>Signed in</th><th>Marked</th></tr>
          </thead>
          <tbody>
            @for (r of items(); track r.date) {
              <tr>
                <td>{{ date(r.date) }}</td>
                <td>{{ time(r.signInAt) }}</td>
                <td>{{ time(r.markedAt) }}</td>
              </tr>
            }
          </tbody>
        </table>
        <p class="muted count">{{ items().length }} day{{ items().length === 1 ? '' : 's' }} recorded</p>
      } @else if (!error()) {
        <p class="muted">No attendance recorded in this period.</p>
      }
    </section>
  `,
  styles: `
    .range {
      max-width: 12rem;
    }
    .count {
      margin: 1rem 0 0;
    }
  `,
})
export class HistoryPage implements OnInit {
  private readonly api = inject(AttendanceApi);

  protected readonly options = [
    { value: 7, label: 'Last 7 days' },
    { value: 30, label: 'Last 30 days' },
    { value: 90, label: 'Last 90 days' },
    { value: 365, label: 'Last year' },
  ];
  protected readonly days = signal(30);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly items = signal<AttendanceRecord[]>([]);
  protected readonly time = formatTimeIst;
  protected readonly date = formatDate;

  ngOnInit(): void {
    this.load();
  }

  change(value: string): void {
    this.days.set(Number(value));
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.history(this.days()).subscribe({
      next: (res) => {
        this.items.set(res.items);
        this.loading.set(false);
      },
      error: (err) => {
        this.items.set([]);
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }
}

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ConfigService } from './config.service';
import { AttendanceRecord, HistoryResponse } from './models';

@Injectable({ providedIn: 'root' })
export class AttendanceApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ConfigService);

  /** Mark today's attendance (one mark per user per IST day; 409 when already marked). */
  mark(): Observable<AttendanceRecord> {
    return this.http.post<AttendanceRecord>(`${this.config.apiBaseUrl}/attendance`, {});
  }

  /** Newest first. `days` is 1-366. */
  history(days = 30): Observable<HistoryResponse> {
    const params = new HttpParams().set('days', String(days));
    return this.http.get<HistoryResponse>(`${this.config.apiBaseUrl}/attendance/history`, { params });
  }
}

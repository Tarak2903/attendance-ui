const IST = 'Asia/Kolkata';

/** Today's date (YYYY-MM-DD) in IST, the same day boundary the backend uses. */
export function todayIst(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(now);
}

/** "09:45 AM" in IST from an ISO-8601 timestamp. */
export function formatTimeIst(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: true }).format(d);
}

/** "Thu, 3 Dec 2026" from a YYYY-MM-DD date string. */
export function formatDate(date: string): string {
  const d = new Date(`${date}T00:00:00+05:30`);
  if (isNaN(d.getTime())) {
    return date;
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

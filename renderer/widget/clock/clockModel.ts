/** Pure formatting for the Clock widget. Uses Intl, so 12 h or 24 h follows the locale. No seconds. */

export interface ClockTime {
  /** "14:05" or "2:05". */
  time: string;
  /** "PM" in a 12-hour locale, else "". */
  period: string;
}

const clean = (s: string): string => s.replace(/[  ]/g, " ").trim();

export function formatTime(date: Date, locale?: string): ClockTime {
  const parts = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).formatToParts(date);
  let time = "";
  let period = "";
  for (const p of parts) {
    if (p.type === "dayPeriod") period = clean(p.value);
    else if (p.type !== "literal" || p.value.trim() !== "") time += p.value;
  }
  return { time: clean(time), period };
}

export function formatWeekday(date: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long" }).format(date);
}

/** "16 December" or "December 16", by locale. */
export function formatDay(date: Date, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(date);
}

/** Milliseconds until the next minute begins (60000 exactly on a boundary, so a timer never fires at 0). */
export function msToNextMinute(now: number): number {
  return 60_000 - (now % 60_000);
}

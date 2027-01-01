const DAY = 24 * 60 * 60 * 1000;

// shortcut: every business uses Pakistan time, give tenants a time zone when one is elsewhere.
const inPakistan = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Karachi',
});

/** The day before `now` in Pakistan, such as `2026-12-31`. */
export const dayBefore = (now: Date) => inPakistan.format(now.getTime() - DAY);

/** When the day starts, and when the next one does. Pakistan has no summer time. */
export function dayBounds(day: string) {
  const start = new Date(`${day}T00:00:00+05:00`);
  return { start, end: new Date(start.getTime() + DAY) };
}

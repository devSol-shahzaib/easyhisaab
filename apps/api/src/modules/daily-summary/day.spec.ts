import { dayBefore, dayBounds } from './day.js';

describe('days in Pakistan', () => {
  it('changes day at midnight in Pakistan, not in UTC', () => {
    expect(dayBefore(new Date('2026-12-31T18:59:59Z'))).toBe('2026-12-30');
    expect(dayBefore(new Date('2026-12-31T19:00:00Z'))).toBe('2026-12-31');
  });

  it('runs from midnight to midnight', () => {
    expect(dayBounds('2026-12-31')).toEqual({
      start: new Date('2026-12-30T19:00:00Z'),
      end: new Date('2026-12-31T19:00:00Z'),
    });
  });
});

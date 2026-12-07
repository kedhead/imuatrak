/**
 * Groups drop-in practices into calendar weeks (Monday–Sunday, guest's local
 * time) so the sign-up list can page one week at a time instead of showing
 * two months in one long column.
 */

export interface WeekGroup<T> {
  /** Local midnight on the Monday that starts the week, as epoch ms. */
  start: number;
  /** "This week", "Next week" or "Week of Jan 5". */
  label: string;
  items: T[];
}

const DAY = 24 * 60 * 60 * 1000;

/** Local midnight of the Monday on or before `d`. */
export function weekStart(d: Date): number {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const back = (m.getDay() + 6) % 7; // Mon → 0 … Sun → 6
  m.setDate(m.getDate() - back);
  return m.getTime();
}

export function weekLabel(start: number, now: Date = new Date()): string {
  // Round, because a DST change makes a week 1 hour longer or shorter.
  const diff = Math.round((start - weekStart(now)) / (7 * DAY));
  if (diff <= 0) return "This week";
  if (diff === 1) return "Next week";
  return `Week of ${new Date(start).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

/** Practices in start order, grouped by week. Weeks with none are left out. */
export function groupByWeek<T extends { startAt: string }>(items: T[], now: Date = new Date()): WeekGroup<T>[] {
  const sorted = [...items].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const weeks: WeekGroup<T>[] = [];
  for (const item of sorted) {
    const start = weekStart(new Date(item.startAt));
    let week = weeks[weeks.length - 1];
    if (!week || week.start !== start) {
      week = { start, label: weekLabel(start, now), items: [] };
      weeks.push(week);
    }
    week.items.push(item);
  }
  return weeks;
}

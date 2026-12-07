import { groupByWeek, weekLabel, weekStart } from "../dropInWeeks";

const at = (y: number, mo: number, d: number, h = 6) => new Date(y, mo - 1, d, h).toISOString();

describe("drop-in weeks", () => {
  // Monday Dec 7 2026
  const now = new Date(2026, 11, 7, 12);

  it("starts weeks on Monday", () => {
    expect(new Date(weekStart(new Date(2026, 11, 13, 9))).getDate()).toBe(7); // Sun → Mon Dec 7
    expect(new Date(weekStart(new Date(2026, 11, 14, 9))).getDate()).toBe(14); // Mon
    expect(new Date(weekStart(new Date(2027, 0, 1, 9))).getDate()).toBe(28); // Fri Jan 1 → Mon Dec 28
  });

  it("labels this week, next week, then by date", () => {
    expect(weekLabel(weekStart(now), now)).toBe("This week");
    expect(weekLabel(weekStart(new Date(2026, 11, 16)), now)).toBe("Next week");
    expect(weekLabel(weekStart(new Date(2027, 0, 9)), now)).toMatch(/^Week of /);
  });

  it("groups three practices a week, in order, skipping empty weeks", () => {
    const practices = [
      { id: "sat1", startAt: at(2026, 12, 12) },
      { id: "tue1", startAt: at(2026, 12, 8) },
      { id: "thu1", startAt: at(2026, 12, 10) },
      { id: "tue2", startAt: at(2026, 12, 15) },
      { id: "jan9", startAt: at(2027, 1, 9) },
    ];
    const weeks = groupByWeek(practices, now);
    expect(weeks.map((w) => w.items.map((p) => p.id))).toEqual([["tue1", "thu1", "sat1"], ["tue2"], ["jan9"]]);
    expect(weeks.map((w) => w.label).slice(0, 2)).toEqual(["This week", "Next week"]);
  });

  it("returns nothing for no practices", () => {
    expect(groupByWeek([], now)).toEqual([]);
  });
});

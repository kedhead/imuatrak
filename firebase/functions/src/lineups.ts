/**
 * Who to tell when a coach publishes a lineup (mirrors models/lineup.ts in
 * the app for seat names). The first publish tells everyone seated; a
 * re-publish only tells people whose seat changed or who were taken out, so
 * fixing one seat doesn't ping the whole crew again.
 */

interface Seat {
  uid?: string | null;
}
interface Boat {
  boatName?: string;
  boatType?: string;
  seats?: Seat[];
}
export interface LineupEventSnapshot {
  title?: string;
  startAt?: string;
  boatAssignments?: Boat[];
  lineupPublishedAt?: string;
}

const SPECS: Record<string, { paddlers: number; paired: boolean; crew: string[] }> = {
  OC1: { paddlers: 1, paired: false, crew: [] },
  OC2: { paddlers: 2, paired: false, crew: [] },
  OC4: { paddlers: 4, paired: false, crew: [] },
  OC6: { paddlers: 6, paired: false, crew: [] },
  DB10: { paddlers: 10, paired: true, crew: ["Drummer", "Steer"] },
  DB20: { paddlers: 20, paired: true, crew: ["Drummer", "Steer"] },
};
const BY_COUNT: Record<number, string> = { 1: "OC1", 2: "OC2", 4: "OC4", 6: "OC6", 10: "DB10", 12: "DB10", 20: "DB20", 22: "DB20" };

export function seatName(boat: Boat, seatIdx: number): string {
  const spec = SPECS[boat.boatType ?? BY_COUNT[boat.seats?.length ?? 0] ?? ""];
  if (!spec) return `seat ${seatIdx + 1}`;
  if (seatIdx >= spec.paddlers) return (spec.crew[seatIdx - spec.paddlers] ?? `seat ${seatIdx + 1}`).toLowerCase();
  if (spec.paired) return `seat ${Math.floor(seatIdx / 2) + 1}${seatIdx % 2 === 0 ? "L" : "R"}`;
  return `seat ${seatIdx + 1}`;
}

/**
 * uid → where they sit, ready to follow "you're": "in seat 4L",
 * "in Boat 2, seat 4L", "the drummer", "the steer in Boat 2". The boat is
 * named only when there's more than one.
 */
export function seatsByUid(boats: Boat[] | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const list = boats ?? [];
  list.forEach((boat, bi) => {
    const name = boat.boatName ?? `Boat ${bi + 1}`;
    (boat.seats ?? []).forEach((seat, si) => {
      if (!seat.uid) return;
      const where = seatName(boat, si);
      const isSeat = where.startsWith("seat ");
      const phrase = isSeat
        ? `in ${list.length > 1 ? `${name}, ` : ""}${where}`
        : `the ${where}${list.length > 1 ? ` in ${name}` : ""}`;
      out.set(seat.uid, phrase);
    });
  });
  return out;
}

export interface LineupPush {
  uid: string;
  title: string;
  body: string;
}

export function lineupPushes(
  before: LineupEventSnapshot | undefined,
  after: LineupEventSnapshot | undefined,
  when: string,
): LineupPush[] {
  if (!after?.lineupPublishedAt || after.lineupPublishedAt === before?.lineupPublishedAt) return [];
  const event = `${after.title ?? "practice"}${when ? ` (${when})` : ""}`;
  const now = seatsByUid(after.boatAssignments);
  // Only a previously published lineup counts as "before".
  const was = before?.lineupPublishedAt ? seatsByUid(before.boatAssignments) : new Map<string, string>();
  const pushes: LineupPush[] = [];
  for (const [uid, where] of now) {
    if (was.get(uid) === where) continue;
    pushes.push({
      uid,
      title: was.has(uid) ? "🛶 Your seat changed" : "🛶 Lineup posted",
      body: `${event}: you're ${where}.`,
    });
  }
  for (const uid of was.keys()) {
    if (!now.has(uid)) pushes.push({ uid, title: "🛶 Lineup updated", body: `${event}: you're no longer in a boat.` });
  }
  return pushes;
}

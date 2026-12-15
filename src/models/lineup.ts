/**
 * Boat lineups: draft and publish, pinned seats, and dragon-boat auto-fill.
 *
 * A coach edits a draft (clubs/{club}/events/{event}/lineup/draft, staff
 * only). Paddlers see event.boatAssignments, which changes only when the
 * coach publishes. Seats the coach filled by hand are pinned, and auto-fill
 * works around them: it seats everyone else so the boat is balanced side to
 * side and bow to stern, honouring each paddler's preferred side.
 *
 * Weights are entered by paddlers themselves (Settings) and readable only by
 * them and the club's coaches; only totals are ever shown.
 */
import {
  BOAT_SPECS,
  boatSeatCount,
  inferBoatType,
  type BoatAssignment,
  type BoatSpec,
  type BoatType,
  type PaddleSide,
  type SeatAssignment,
  type SeatOccupant,
} from "./club";

// ── Weights ───────────────────────────────────────────────────────────────────

export type WeightUnit = "lb" | "kg";

export interface PaddlerWeight {
  weight: number;
  unit: WeightUnit;
  updatedAt: string;
}

const KG_PER_LB = 0.45359237;
export const WEIGHT_LIMITS: Record<WeightUnit, { min: number; max: number }> = {
  lb: { min: 50, max: 450 },
  kg: { min: 20, max: 200 },
};

export function toKg(w: Pick<PaddlerWeight, "weight" | "unit">): number {
  return w.unit === "kg" ? w.weight : w.weight * KG_PER_LB;
}

export function fromKg(kg: number, unit: WeightUnit): number {
  return unit === "kg" ? kg : kg / KG_PER_LB;
}

/** "165" → 165, within sensible limits for the unit; null otherwise. */
export function parseWeight(text: string, unit: WeightUnit): number | null {
  const n = Number(text.trim().replace(",", "."));
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n * 10) / 10;
  const { min, max } = WEIGHT_LIMITS[unit];
  return rounded >= min && rounded <= max ? rounded : null;
}

/** 5.4 kg shown in pounds → "12 lb". */
export function formatWeight(kg: number, unit: WeightUnit): string {
  return `${Math.round(fromKg(Math.abs(kg), unit))} ${unit}`;
}

// ── Drafts ────────────────────────────────────────────────────────────────────

export interface LineupDraft {
  boats: BoatAssignment[];
  updatedAt: string;
  updatedBy: string;
}

export function specFor(boat: BoatAssignment): BoatSpec | null {
  const t = boat.boatType ?? inferBoatType(boat.seats.length);
  return t ? BOAT_SPECS[t] : null;
}

function cleanSeat(seat: SeatAssignment, keepPin: boolean): SeatAssignment {
  return {
    seatNumber: seat.seatNumber,
    uid: seat.uid ?? null,
    guest: seat.uid ? null : (seat.guest ?? null),
    ...(keepPin && seat.pinned && (seat.uid || seat.guest) ? { pinned: true } : {}),
  };
}

/** The copy paddlers see: no pins, explicit nulls (Firestore rejects undefined). */
export function publishedCopy(boats: BoatAssignment[]): BoatAssignment[] {
  return boats.map((b) => ({ ...b, seats: b.seats.map((s) => cleanSeat(s, false)) }));
}

/** Nobody seated anywhere: nothing worth showing paddlers yet. */
export function lineupIsEmpty(boats: BoatAssignment[] | undefined): boolean {
  return !(boats ?? []).some((b) => b.seats.some((s) => s.uid || s.guest));
}

/** Same people in the same seats (pins ignored)? */
export function sameLineup(a: BoatAssignment[] | undefined, b: BoatAssignment[] | undefined): boolean {
  return JSON.stringify(publishedCopy(a ?? [])) === JSON.stringify(publishedCopy(b ?? []));
}

/**
 * Resize a lineup to `numBoats` boats of `boatType` (the event form).
 * Whoever sat in a seat that still exists keeps it, guests and pins included.
 */
export function reshapeBoats(source: BoatAssignment[] | undefined, numBoats: number, boatType: BoatType): BoatAssignment[] {
  const seatsPerBoat = boatSeatCount(boatType);
  return Array.from({ length: numBoats }, (_, i) => {
    const old = source?.[i];
    return {
      boatName: old?.boatName ?? `Boat ${i + 1}`,
      boatType,
      seats: Array.from({ length: seatsPerBoat }, (_, j) => {
        const prev = old?.seats[j];
        return prev ? { ...cleanSeat(prev, true), seatNumber: j + 1 } : { seatNumber: j + 1, uid: null, guest: null };
      }),
    };
  });
}

/** The seat without its pin flag. */
export function unpinned(seat: SeatAssignment): SeatAssignment {
  const rest = { ...seat };
  delete rest.pinned;
  return rest;
}

/** Drop pins left on empty seats (someone was moved out of them). */
export function clearEmptyPins(boats: BoatAssignment[]): BoatAssignment[] {
  return boats.map((b) => ({
    ...b,
    seats: b.seats.map((s) => (s.pinned && !s.uid && !s.guest ? unpinned(s) : s)),
  }));
}

/** Mark one seat pinned or not. */
export function setPinned(boats: BoatAssignment[], boatIdx: number, seatIdx: number, pinned: boolean): BoatAssignment[] {
  return boats.map((b, bi) =>
    bi !== boatIdx
      ? b
      : {
          ...b,
          seats: b.seats.map((s, si) => {
            if (si !== seatIdx) return s;
            return pinned && (s.uid || s.guest) ? { ...s, pinned: true } : unpinned(s);
          }),
        },
  );
}

// ── Seat names ────────────────────────────────────────────────────────────────

/** "Drummer", "Steer", "4L" on a dragon boat; "3" in an outrigger. */
export function seatLabel(boat: BoatAssignment, seatIdx: number): string {
  const spec = specFor(boat);
  if (spec && seatIdx >= spec.paddlerSeats) {
    return spec.crewSeats[seatIdx - spec.paddlerSeats]?.label ?? String(seatIdx + 1);
  }
  if (spec?.paired) return `${Math.floor(seatIdx / 2) + 1}${seatIdx % 2 === 0 ? "L" : "R"}`;
  return String(seatIdx + 1);
}

// ── Balance ───────────────────────────────────────────────────────────────────

export interface Balance {
  leftKg: number;
  rightKg: number;
  /** Weight ahead of / behind the middle of the boat. */
  frontKg: number;
  backKg: number;
  seated: number;
  /** Seated people with no weight entered (counted at the average). */
  estimated: number;
}

interface Geometry {
  side: "L" | "R" | null;
  /** Bow crew 0, paddler rows 1..n, stern crew n + 1. */
  pos: number;
  center: number;
}

function geometry(spec: BoatSpec, seatIdx: number): Geometry {
  const rows = spec.paired ? Math.ceil(spec.paddlerSeats / 2) : spec.paddlerSeats;
  const center = (rows + 1) / 2;
  if (seatIdx >= spec.paddlerSeats) {
    const crew = spec.crewSeats[seatIdx - spec.paddlerSeats];
    return { side: null, pos: crew?.position === "bow" ? 0 : rows + 1, center };
  }
  if (spec.paired) return { side: seatIdx % 2 === 0 ? "L" : "R", pos: Math.floor(seatIdx / 2) + 1, center };
  return { side: null, pos: seatIdx + 1, center };
}

function addTo(b: Balance, g: Geometry, kg: number) {
  if (g.side === "L") b.leftKg += kg;
  if (g.side === "R") b.rightKg += kg;
  if (g.pos < g.center) b.frontKg += kg;
  else if (g.pos > g.center) b.backKg += kg;
  else {
    b.frontKg += kg / 2;
    b.backKg += kg / 2;
  }
}

/**
 * Totals for a boat. `kgOf` gives a seat's weight, or null if unknown; those
 * count at `fallbackKg` so an unknown paddler doesn't read as an empty seat.
 */
export function balanceOf(
  boat: BoatAssignment,
  kgOf: (seat: SeatAssignment) => number | null,
  fallbackKg: number,
): Balance {
  const spec = specFor(boat);
  const b: Balance = { leftKg: 0, rightKg: 0, frontKg: 0, backKg: 0, seated: 0, estimated: 0 };
  if (!spec) return b;
  boat.seats.forEach((seat, i) => {
    if (!seat.uid && !seat.guest) return;
    const kg = kgOf(seat);
    b.seated++;
    if (kg == null) b.estimated++;
    addTo(b, geometry(spec, i), kg ?? fallbackKg);
  });
  return b;
}

/** Plain-words read-out: "Left heavier by 12 lb", "Even side to side". */
export function balanceText(b: Balance, unit: WeightUnit): { sides: string; trim: string } {
  const even = 2; // kg
  const side = b.leftKg - b.rightKg;
  const trim = b.frontKg - b.backKg;
  return {
    sides: Math.abs(side) < even ? "Even side to side" : `${side > 0 ? "Left" : "Right"} heavier by ${formatWeight(side, unit)}`,
    trim: Math.abs(trim) < even ? "Even bow to stern" : `${trim > 0 ? "Bow" : "Stern"} heavier by ${formatWeight(trim, unit)}`,
  };
}

// ── Auto-fill ─────────────────────────────────────────────────────────────────

/** Someone auto-fill may seat. */
export interface Paddler {
  key: string;
  occupant: SeatOccupant;
  kg: number | null;
  side?: PaddleSide;
}

export interface LineupOption {
  boat: BoatAssignment;
  balance: Balance;
  /** Paddlers put on the side they asked not to paddle. */
  sideMisses: number;
  /** Didn't fit: more paddlers than open seats. */
  benched: Paddler[];
}

export function occupantKey(o: SeatOccupant): string {
  return "uid" in o ? `u:${o.uid}` : `g:${o.guest.hostUid}:${o.guest.name}`;
}

export function seatKey(seat: SeatAssignment): string | null {
  if (seat.uid) return `u:${seat.uid}`;
  if (seat.guest) return `g:${seat.guest.hostUid}:${seat.guest.name}`;
  return null;
}

/** Small, seedable PRNG so the same inputs give the same options. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Up to `count` balanced lineups for one dragon boat.
 *
 * Kept as they are: pinned paddler seats and the drummer/steer seats (their
 * weight still counts toward the balance). Every other paddler seat is filled
 * from `paddlers`, in order, until the seats run out; the rest are benched.
 * Lineups put people on their preferred side first, then even out the weight
 * left/right and bow/stern. Options differ by at least two seats.
 */
export function autoFillOptions(
  boat: BoatAssignment,
  paddlers: Paddler[],
  kgOfSeat: (seat: SeatAssignment) => number | null,
  opts: { count?: number; seed?: number; tries?: number } = {},
): LineupOption[] {
  const spec = specFor(boat);
  if (!spec?.paired) return [];
  const count = opts.count ?? 3;
  const tries = opts.tries ?? 40;
  const random = rng(opts.seed ?? 7);

  const isKept = (seat: SeatAssignment, i: number) =>
    i >= spec.paddlerSeats || (!!seat.pinned && !!(seat.uid || seat.guest));
  const keptKeys = new Set(
    boat.seats.flatMap((s, i) => (isKept(s, i) && seatKey(s) ? [seatKey(s)!] : [])),
  );
  const free = boat.seats.flatMap((s, i) => (isKept(s, i) ? [] : [i]));
  const pool = paddlers.filter((p) => !keptKeys.has(p.key));
  const seated = pool.slice(0, free.length);
  const benched = pool.slice(free.length);

  const known = [
    ...seated.map((p) => p.kg),
    ...boat.seats.filter((s, i) => isKept(s, i) && seatKey(s)).map(kgOfSeat),
  ].filter((k): k is number => k != null);
  const fallbackKg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 75;

  // Kept seats' contribution never changes; work it out once.
  const base: Balance = { leftKg: 0, rightKg: 0, frontKg: 0, backKg: 0, seated: 0, estimated: 0 };
  boat.seats.forEach((s, i) => {
    if (isKept(s, i) && seatKey(s)) addTo(base, geometry(spec, i), kgOfSeat(s) ?? fallbackKg);
  });
  const geo = free.map((i) => geometry(spec, i));

  /** slots[k] = index into `seated` sitting in free[k], or -1 for empty. */
  const cost = (slots: number[]) => {
    const b = { ...base };
    let misses = 0;
    slots.forEach((pi, k) => {
      if (pi < 0) return;
      const p = seated[pi]!;
      const g = geo[k]!;
      addTo(b, g, p.kg ?? fallbackKg);
      if ((p.side === "left" && g.side === "R") || (p.side === "right" && g.side === "L")) misses++;
    });
    return misses * 1000 + Math.abs(b.leftKg - b.rightKg) + 0.5 * Math.abs(b.frontKg - b.backKg);
  };

  const found = new Map<string, { slots: number[]; score: number }>();
  for (let t = 0; t < tries; t++) {
    const slots = free.map((_, k) => (k < seated.length ? k : -1));
    for (let k = slots.length - 1; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [slots[k], slots[j]] = [slots[j]!, slots[k]!];
    }
    let score = cost(slots);
    for (let improved = true; improved; ) {
      improved = false;
      for (let a = 0; a < slots.length; a++) {
        for (let c = a + 1; c < slots.length; c++) {
          if (slots[a] === slots[c]) continue;
          [slots[a], slots[c]] = [slots[c]!, slots[a]!];
          const next = cost(slots);
          if (next < score - 1e-9) {
            score = next;
            improved = true;
          } else {
            [slots[a], slots[c]] = [slots[c]!, slots[a]!];
          }
        }
      }
    }
    found.set(slots.join(","), { slots: [...slots], score });
  }

  const ranked = [...found.values()].sort((a, b) => a.score - b.score);
  const chosen: number[][] = [];
  for (const r of ranked) {
    if (chosen.length >= count) break;
    const differs = chosen.every((c) => c.filter((v, k) => v !== r.slots[k]).length >= 2);
    if (differs) chosen.push(r.slots);
  }

  return chosen.map((slots) => {
    const seats = boat.seats.map((s) => ({ ...s }));
    let misses = 0;
    slots.forEach((pi, k) => {
      const idx = free[k]!;
      const p = pi >= 0 ? seated[pi]! : null;
      seats[idx] = {
        seatNumber: boat.seats[idx]!.seatNumber,
        uid: p && "uid" in p.occupant ? p.occupant.uid : null,
        guest: p && "guest" in p.occupant ? p.occupant.guest : null,
      };
      const g = geo[k]!;
      if (p && ((p.side === "left" && g.side === "R") || (p.side === "right" && g.side === "L"))) misses++;
    });
    const filled = { ...boat, seats };
    const byKey = new Map(seated.map((p) => [p.key, p.kg]));
    const kgOf = (s: SeatAssignment) => {
      const k = seatKey(s);
      return k && byKey.has(k) ? byKey.get(k)! : kgOfSeat(s);
    };
    return { boat: filled, balance: balanceOf(filled, kgOf, fallbackKg), sideMisses: misses, benched };
  });
}

import type { BoatAssignment, SeatAssignment } from "../club";
import {
  autoFillOptions,
  balanceOf,
  balanceText,
  lineupIsEmpty,
  parseWeight,
  publishedCopy,
  reshapeBoats,
  sameLineup,
  seatKey,
  seatLabel,
  setPinned,
  toKg,
  type Paddler,
} from "../lineup";

const emptyBoat = (type: "DB20" | "DB10" | "OC6" = "DB20"): BoatAssignment =>
  reshapeBoats(undefined, 1, type)[0]!;

/** 20 paddlers, weights 60..98 kg, alternating side preference. */
const crew = (n = 20, sides: (i: number) => Paddler["side"] = (i) => (i % 3 === 0 ? "left" : i % 3 === 1 ? "right" : "either")): Paddler[] =>
  Array.from({ length: n }, (_, i) => ({ key: `u:p${i}`, occupant: { uid: `p${i}` }, kg: 60 + i * 2, side: sides(i) }));

const kgFrom = (list: Paddler[]) => {
  const m = new Map(list.map((p) => [p.key, p.kg]));
  return (s: SeatAssignment) => m.get(seatKey(s) ?? "") ?? null;
};

describe("weights", () => {
  it("parses sensible weights only", () => {
    expect(parseWeight("165", "lb")).toBe(165);
    expect(parseWeight(" 72,5 ", "kg")).toBe(72.5);
    expect(parseWeight("12", "lb")).toBeNull();
    expect(parseWeight("abc", "kg")).toBeNull();
  });
  it("converts pounds", () => {
    expect(toKg({ weight: 220.462, unit: "lb" })).toBeCloseTo(100, 1);
  });
});

describe("lineup shape", () => {
  it("names dragon boat seats by row and side", () => {
    const b = emptyBoat();
    expect(seatLabel(b, 0)).toBe("1L");
    expect(seatLabel(b, 7)).toBe("4R");
    expect(seatLabel(b, 20)).toBe("Drummer");
    expect(seatLabel(b, 21)).toBe("Steer");
    expect(seatLabel(emptyBoat("OC6"), 2)).toBe("3");
  });

  it("keeps people, guests and pins when the boat is resized", () => {
    const b = emptyBoat("DB10");
    b.seats[0] = { seatNumber: 1, uid: "kai", pinned: true };
    b.seats[1] = { seatNumber: 2, uid: null, guest: { hostUid: "kai", name: "Lei" } };
    const [r] = reshapeBoats([b], 1, "DB20");
    expect(r!.seats).toHaveLength(22);
    expect(r!.seats[0]).toEqual({ seatNumber: 1, uid: "kai", guest: null, pinned: true });
    expect(r!.seats[1]!.guest).toEqual({ hostUid: "kai", name: "Lei" });
  });

  it("publishes without pins", () => {
    const b = setPinned([emptyBoat()], 0, 0, true);
    expect(b[0]!.seats[0]!.pinned).toBeUndefined(); // empty seats can't be pinned
    b[0]!.seats[0] = { seatNumber: 1, uid: "kai", pinned: true };
    expect(publishedCopy(b)[0]!.seats[0]).toEqual({ seatNumber: 1, uid: "kai", guest: null });
    expect(sameLineup(b, publishedCopy(b))).toBe(true);
    expect(lineupIsEmpty([emptyBoat()])).toBe(true);
    expect(lineupIsEmpty(b)).toBe(false);
  });
});

describe("balance", () => {
  it("adds up sides and ends, counting unknown weights at the average", () => {
    const b = emptyBoat("DB10");
    b.seats[0] = { seatNumber: 1, uid: "a" }; // 1L, front
    b.seats[9] = { seatNumber: 10, uid: "b" }; // 5R, back
    const w: Record<string, number> = { a: 80 };
    const bal = balanceOf(b, (s) => (s.uid ? (w[s.uid] ?? null) : null), 70);
    expect(bal).toMatchObject({ leftKg: 80, rightKg: 70, frontKg: 80, backKg: 70, seated: 2, estimated: 1 });
    expect(balanceText(bal, "kg")).toEqual({ sides: "Left heavier by 10 kg", trim: "Bow heavier by 10 kg" });
  });
});

describe("auto-fill", () => {
  it("fills every seat, balanced, with nobody on their wrong side", () => {
    const list = crew();
    const opts = autoFillOptions(emptyBoat(), list, kgFrom(list));
    expect(opts.length).toBe(3);
    for (const o of opts) {
      expect(o.sideMisses).toBe(0);
      expect(o.benched).toEqual([]);
      const seatedKeys = o.boat.seats.slice(0, 20).map(seatKey);
      expect(new Set(seatedKeys).size).toBe(20);
      // 4 kg is the best possible here: with these side preferences the six
      // "either" paddlers (all ≡ 4 mod 6 kg) can't split any closer.
      expect(Math.abs(o.balance.leftKg - o.balance.rightKg)).toBeLessThanOrEqual(4);
      expect(Math.abs(o.balance.frontKg - o.balance.backKg)).toBeLessThan(4);
    }
    // Options really differ.
    const sig = (o: (typeof opts)[number]) => o.boat.seats.map(seatKey).join();
    expect(new Set(opts.map(sig)).size).toBe(3);
  });

  it("balances to within a couple of kg when sides are free", () => {
    const list = crew(20, () => "either");
    for (const o of autoFillOptions(emptyBoat(), list, kgFrom(list))) {
      expect(Math.abs(o.balance.leftKg - o.balance.rightKg)).toBeLessThan(2);
      expect(Math.abs(o.balance.frontKg - o.balance.backKg)).toBeLessThan(2);
    }
  });

  it("leaves pinned seats and the drummer/steer alone", () => {
    const list = crew(18);
    const boat = emptyBoat();
    boat.seats[0] = { seatNumber: 1, uid: "p0", pinned: true };
    boat.seats[20] = { seatNumber: 21, uid: "drum" };
    boat.seats[5] = { seatNumber: 6, uid: "p3" }; // not pinned: may move
    const opts = autoFillOptions(boat, list, kgFrom(list));
    for (const o of opts) {
      expect(o.boat.seats[0]).toMatchObject({ uid: "p0", pinned: true });
      expect(o.boat.seats[20]!.uid).toBe("drum");
      const keys = o.boat.seats.map(seatKey).filter(Boolean);
      expect(keys.filter((k) => k === "u:p0")).toHaveLength(1);
      expect(keys).toContain("u:p3");
    }
  });

  it("benches whoever doesn't fit, in order", () => {
    const list = crew(24);
    const [o] = autoFillOptions(emptyBoat(), list, kgFrom(list));
    expect(o!.benched.map((p) => p.key)).toEqual(["u:p20", "u:p21", "u:p22", "u:p23"]);
  });

  it("handles a short crew and unknown weights", () => {
    const list = crew(9).map((p, i) => (i < 3 ? { ...p, kg: null } : p));
    const opts = autoFillOptions(emptyBoat("DB10"), list, kgFrom(list));
    expect(opts.length).toBeGreaterThan(0);
    expect(opts[0]!.balance.seated).toBe(9);
    expect(opts[0]!.balance.estimated).toBe(3);
  });

  it("is only for dragon boats", () => {
    expect(autoFillOptions(emptyBoat("OC6"), crew(6), () => null)).toEqual([]);
  });
});

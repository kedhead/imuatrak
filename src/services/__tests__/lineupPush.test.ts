import { lineupPushes, seatName, seatsByUid } from "../../../firebase/functions/src/lineups";

const db20 = (uids: Record<number, string>) => ({
  boatName: "Boat 1",
  boatType: "DB20",
  seats: Array.from({ length: 22 }, (_, i) => ({ uid: uids[i] ?? null })),
});

describe("lineup publish pushes", () => {
  it("names seats like the app", () => {
    const b = db20({});
    expect(seatName(b, 0)).toBe("seat 1L");
    expect(seatName(b, 7)).toBe("seat 4R");
    expect(seatName(b, 20)).toBe("drummer");
    expect(seatName({ seats: Array(6).fill({}) }, 5)).toBe("seat 6");
    expect(seatsByUid([b, db20({ 1: "kai" })]).get("kai")).toBe("in Boat 1, seat 1R");
    expect(seatsByUid([db20({ 21: "pua" })]).get("pua")).toBe("the steer");
  });

  it("tells everyone seated on the first publish", () => {
    const after = { title: "Practice", boatAssignments: [db20({ 0: "kai", 20: "lei" })], lineupPublishedAt: "t1" };
    const pushes = lineupPushes({ title: "Practice" }, after, "Tue, Dec 15");
    expect(pushes).toEqual([
      { uid: "kai", title: "🛶 Lineup posted", body: "Practice (Tue, Dec 15): you're in seat 1L." },
      { uid: "lei", title: "🛶 Lineup posted", body: "Practice (Tue, Dec 15): you're the drummer." },
    ]);
  });

  it("on a re-publish, only tells people whose seat changed or who were taken out", () => {
    const before = { title: "Practice", boatAssignments: [db20({ 0: "kai", 1: "moana", 2: "lei" })], lineupPublishedAt: "t1" };
    const after = { title: "Practice", boatAssignments: [db20({ 0: "kai", 3: "moana", 4: "pua" })], lineupPublishedAt: "t2" };
    const pushes = lineupPushes(before, after, "");
    expect(pushes.map((p) => [p.uid, p.title])).toEqual([
      ["moana", "🛶 Your seat changed"],
      ["pua", "🛶 Lineup posted"],
      ["lei", "🛶 Lineup updated"],
    ]);
  });

  it("ignores edits that aren't a publish", () => {
    const ev = { boatAssignments: [db20({ 0: "kai" })], lineupPublishedAt: "t1" };
    expect(lineupPushes(ev, { ...ev, title: "Renamed" }, "")).toEqual([]);
    expect(lineupPushes(undefined, { boatAssignments: [db20({ 0: "kai" })] }, "")).toEqual([]);
  });
});

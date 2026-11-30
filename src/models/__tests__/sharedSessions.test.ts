import { buildSharedSession, matchEvent, thinTrack } from "../sharedSessions";
import type { Session } from "../index";

const ev = (id: string, startAt: string, endAt: string) => ({ id, title: id, startAt, endAt });

describe("matchEvent", () => {
  const events = [
    ev("practice", "2026-11-21T17:00:00Z", "2026-11-21T19:00:00Z"),
    ev("social", "2026-11-21T19:00:00Z", "2026-11-21T23:00:00Z"),
    ev("lastWeek", "2026-11-14T17:00:00Z", "2026-11-14T19:00:00Z"),
  ];
  it("picks the event the paddle overlaps most", () => {
    expect(matchEvent(events, { startedAt: "2026-11-21T17:15:00Z", endedAt: "2026-11-21T19:20:00Z" })?.id).toBe("practice");
  });
  it("returns nothing when there's no overlap", () => {
    expect(matchEvent(events, { startedAt: "2026-11-22T17:00:00Z", endedAt: "2026-11-22T18:00:00Z" })).toBeUndefined();
    expect(matchEvent(events, { startedAt: "2026-11-21T19:00:00Z", endedAt: "2026-11-21T19:00:00Z" })).toBeUndefined();
  });
  it("ignores bad dates", () => {
    expect(matchEvent(events, { startedAt: "nope", endedAt: "2026-11-21T18:00:00Z" })).toBeUndefined();
  });
});

describe("thinTrack", () => {
  it("keeps short tracks and both ends of long ones", () => {
    const pts = Array.from({ length: 1000 }, (_, i) => ({ lat: 21 + i / 1e4, lon: -157 }));
    const out = thinTrack(pts, 200);
    expect(out).toHaveLength(200);
    expect(out[0]).toEqual({ lat: 21, lon: -157 });
    expect(out[199]!.lat).toBeCloseTo(21.0999, 4);
    expect(thinTrack(pts.slice(0, 5))).toHaveLength(5);
  });
  it("drops bad points", () => {
    expect(thinTrack([{ lat: NaN, lon: 1 }, { lat: 1, lon: 2 }])).toEqual([{ lat: 1, lon: 2 }]);
  });
});

describe("buildSharedSession", () => {
  const session = {
    id: "s1",
    userId: "kai",
    craftType: "OC1",
    startedAt: "2026-11-21T17:15:00Z",
    endedAt: "2026-11-21T18:30:00Z",
    totals: { distanceMeters: 8000 },
    hr: { avg: 140, max: 170, zones: [] },
    splits: [],
    trackSummary: [{ t: 0, lat: 21.3, lon: -157.8, altM: 0, speedMps: 3 }],
  } as unknown as Session;

  it("copies stats and links the practice", () => {
    const out = buildSharedSession(session, { uid: "kai", name: "Kai K" }, { id: "p1", title: "Saturday practice" }, new Date("2026-11-21T19:00:00Z"));
    expect(out).toMatchObject({
      uid: "kai",
      name: "Kai K",
      craftType: "OC1",
      hr: { avg: 140, max: 170 },
      track: [{ lat: 21.3, lon: -157.8 }],
      eventId: "p1",
      eventTitle: "Saturday practice",
      sharedAt: "2026-11-21T19:00:00.000Z",
    });
    expect(out).not.toHaveProperty("avatarUrl");
  });

  it("leaves out the event when there isn't one", () => {
    expect(buildSharedSession(session, { uid: "kai", name: "Kai" })).not.toHaveProperty("eventId");
  });
});

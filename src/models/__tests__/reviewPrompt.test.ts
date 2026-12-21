import { shouldAskForReview, type ReviewState } from "../reviewPrompt";

const now = Date.parse("2026-12-21T12:00:00Z");
const paddle = { kind: "paddle" as const, durationSec: 45 * 60 };
const fresh = (n: number, lastAskedAt: string | null = null): ReviewState => ({ goodMoments: n, lastAskedAt });

describe("shouldAskForReview", () => {
  it("waits for a few good moments first", () => {
    expect(shouldAskForReview(fresh(1), paddle, now)).toBe(false);
    expect(shouldAskForReview(fresh(2), paddle, now)).toBe(false);
    expect(shouldAskForReview(fresh(3), paddle, now)).toBe(true);
  });
  it("ignores short test recordings", () => {
    expect(shouldAskForReview(fresh(9), { kind: "paddle", durationSec: 90 }, now)).toBe(false);
  });
  it("counts a published lineup as a good moment", () => {
    expect(shouldAskForReview(fresh(5), { kind: "lineupPublished" }, now)).toBe(true);
  });
  it("asks at most once every 120 days", () => {
    expect(shouldAskForReview(fresh(10, "2026-10-01T00:00:00Z"), paddle, now)).toBe(false);
    expect(shouldAskForReview(fresh(10, "2026-08-01T00:00:00Z"), paddle, now)).toBe(true);
  });
});

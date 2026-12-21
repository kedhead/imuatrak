/** When to ask for a store rating. Pure, so it's testable. See services/reviewPrompt.ts. */

export type ReviewMoment =
  /** Saved a paddle. Only counts if it was a real one (see MIN_PADDLE_SEC). */
  | { kind: "paddle"; durationSec: number }
  /** A coach published a lineup. */
  | { kind: "lineupPublished" };

export interface ReviewState {
  /** Good moments seen so far, this one included. */
  goodMoments: number;
  lastAskedAt: string | null;
}

/** A 10-minute paddle is a real outing; a 40-second test recording isn't. */
export const MIN_PADDLE_SEC = 10 * 60;
/** Give people a few good experiences before asking. */
export const MIN_GOOD_MOMENTS = 3;
export const ASK_EVERY_DAYS = 120;

export function isGoodMoment(m: ReviewMoment): boolean {
  return m.kind === "lineupPublished" || m.durationSec >= MIN_PADDLE_SEC;
}

export function shouldAskForReview(state: ReviewState, moment: ReviewMoment, nowMs: number): boolean {
  if (!isGoodMoment(moment)) return false;
  if (state.goodMoments < MIN_GOOD_MOMENTS) return false;
  if (!state.lastAskedAt) return true;
  const days = (nowMs - new Date(state.lastAskedAt).getTime()) / 86_400_000;
  return days >= ASK_EVERY_DAYS;
}

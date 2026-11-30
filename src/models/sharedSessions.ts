/**
 * Paddles shared with a club: a member's recorded session, copied into
 * clubs/{clubId}/sharedSessions/{sessionId} so teammates can see the route
 * and stats. The member's own session stays private (users/{uid}/sessions);
 * this copy is opt-in per session and removed when they stop sharing.
 *
 * Shape checked by firestore.rules (sharedSessions).
 */
import type { Session, Split, Totals, TrackSummaryPoint } from "./index";

export interface SharedSession {
  /** Same as the member's session id. */
  id: string;
  uid: string;
  name: string;
  avatarUrl?: string;
  craftType: string;
  startedAt: string;
  endedAt: string;
  totals: Totals;
  hr: { avg: number; max: number };
  splits: Split[];
  /** Route preview: lat/lon only, at most SHARED_TRACK_MAX points. */
  track: { lat: number; lon: number }[];
  /** The practice/race it was matched to, if any. */
  eventId?: string;
  eventTitle?: string;
  sharedAt: string;
}

export const SHARED_TRACK_MAX = 200;
export const SHARED_SPLITS_MAX = 60;

export interface EventWindow {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
}

/**
 * The club event this paddle belongs to: the one it overlaps most, so a
 * session that runs a little past one practice into a later social doesn't
 * get filed under the wrong one. ISO-8601 UTC strings compare as dates.
 */
export function matchEvent<T extends EventWindow>(
  events: T[],
  session: Pick<Session, "startedAt" | "endedAt">,
): T | undefined {
  const s = Date.parse(session.startedAt);
  const e = Date.parse(session.endedAt);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return undefined;
  let best: T | undefined;
  let bestOverlap = 0;
  for (const ev of events) {
    const overlap = Math.min(e, Date.parse(ev.endAt)) - Math.max(s, Date.parse(ev.startAt));
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      best = ev;
    }
  }
  return best;
}

/** Evenly thin a route to at most `max` points, keeping both ends. */
export function thinTrack(points: Pick<TrackSummaryPoint, "lat" | "lon">[], max = SHARED_TRACK_MAX): { lat: number; lon: number }[] {
  const clean = points
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon))
    .map((p) => ({ lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lon * 1e6) / 1e6 }));
  if (clean.length <= max) return clean;
  const out: { lat: number; lon: number }[] = [];
  const step = (clean.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(clean[Math.round(i * step)]!);
  return out;
}

/** The club copy of a session. */
export function buildSharedSession(
  session: Session,
  member: { uid: string; name: string; avatarUrl?: string },
  event?: Pick<EventWindow, "id" | "title">,
  now: Date = new Date(),
): Omit<SharedSession, "id"> {
  return {
    uid: member.uid,
    name: member.name.slice(0, 100),
    ...(member.avatarUrl ? { avatarUrl: member.avatarUrl } : {}),
    craftType: session.craftType,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    totals: session.totals,
    hr: { avg: session.hr?.avg ?? 0, max: session.hr?.max ?? 0 },
    splits: (session.splits ?? []).slice(0, SHARED_SPLITS_MAX),
    track: thinTrack(session.trackSummary ?? []),
    ...(event ? { eventId: event.id, eventTitle: event.title.slice(0, 100) } : {}),
    sharedAt: now.toISOString(),
  };
}

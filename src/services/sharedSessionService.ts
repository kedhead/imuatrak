/**
 * Share a recorded paddle with the club (and stop sharing), and read the
 * club's shared paddles. See src/models/sharedSessions.ts.
 */
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import type { Session } from "@/models";
import { buildSharedSession, matchEvent, type EventWindow, type SharedSession } from "@/models/sharedSessions";
import { db } from "./firebase";

const col = (clubId: string) => collection(db, "clubs", clubId, "sharedSessions");

/** The club event (practice, race…) this session took place during, if any. */
export async function findEventFor(
  clubId: string,
  session: Pick<Session, "startedAt" | "endedAt">,
): Promise<EventWindow | undefined> {
  // Same shape as linkSessionsToEvent: one range filter on startAt, the other
  // bound in memory.
  const snap = await getDocs(
    query(
      collection(db, "clubs", clubId, "events"),
      where("startAt", "<=", session.endedAt),
      orderBy("startAt", "desc"),
      limit(20),
    ),
  );
  const events = snap.docs.map((d) => {
    const e = d.data() as { title?: string; startAt?: string; endAt?: string };
    return { id: d.id, title: e.title ?? "Club event", startAt: e.startAt ?? "", endAt: e.endAt ?? "" };
  });
  return matchEvent(events, session);
}

export async function getShare(clubId: string, sessionId: string): Promise<SharedSession | null> {
  const snap = await getDoc(doc(col(clubId), sessionId));
  return snap.exists() ? { ...(snap.data() as Omit<SharedSession, "id">), id: snap.id } : null;
}

export function subscribeShare(
  clubId: string,
  sessionId: string,
  onData: (s: SharedSession | null) => void,
): () => void {
  return onSnapshot(
    doc(col(clubId), sessionId),
    (snap) => onData(snap.exists() ? { ...(snap.data() as Omit<SharedSession, "id">), id: snap.id } : null),
    () => onData(null),
  );
}

export async function shareSession(
  clubId: string,
  session: Session,
  member: { uid: string; name: string; avatarUrl?: string },
  event?: EventWindow,
): Promise<void> {
  await setDoc(doc(col(clubId), session.id), buildSharedSession(session, member, event));
}

export async function unshareSession(clubId: string, sessionId: string): Promise<void> {
  await deleteDoc(doc(col(clubId), sessionId));
}

/** Paddles shared from one event, longest first. */
export function subscribeEventShares(
  clubId: string,
  eventId: string,
  onData: (s: SharedSession[]) => void,
): () => void {
  return onSnapshot(
    query(col(clubId), where("eventId", "==", eventId)),
    (snap) =>
      onData(
        snap.docs
          .map((d) => ({ ...(d.data() as Omit<SharedSession, "id">), id: d.id }))
          .sort((a, b) => (b.totals?.distanceMeters ?? 0) - (a.totals?.distanceMeters ?? 0)),
      ),
    () => onData([]),
  );
}

/** The club's most recently shared paddles. */
export function subscribeRecentShares(
  clubId: string,
  max: number,
  onData: (s: SharedSession[]) => void,
): () => void {
  return onSnapshot(
    query(col(clubId), orderBy("sharedAt", "desc"), limit(max)),
    (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as Omit<SharedSession, "id">), id: d.id }))),
    () => onData([]),
  );
}

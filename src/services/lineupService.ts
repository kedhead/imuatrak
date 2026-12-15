/**
 * Lineup drafts, publishing, and paddler weights. See models/lineup.ts.
 *
 * clubs/{club}/events/{event}/lineup/draft   staff only
 * clubs/{club}/paddlerWeights/{uid}          the paddler and staff only
 */
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, setDoc, writeBatch } from "firebase/firestore";
import type { BoatAssignment, BoatType } from "@/models/club";
import { publishedCopy, reshapeBoats, toKg, type LineupDraft, type PaddlerWeight, type WeightUnit } from "@/models/lineup";
import { getUserClubs } from "./clubService";
import { db } from "./firebase";

const draftRef = (clubId: string, eventId: string) => doc(db, "clubs", clubId, "events", eventId, "lineup", "draft");

/** Staff: the event's unpublished lineup, or null when there's none. */
export function subscribeLineupDraft(
  clubId: string,
  eventId: string,
  onData: (draft: LineupDraft | null) => void,
): () => void {
  return onSnapshot(
    draftRef(clubId, eventId),
    (snap) => onData(snap.exists() ? (snap.data() as LineupDraft) : null),
    () => onData(null),
  );
}

export async function saveLineupDraft(clubId: string, eventId: string, boats: BoatAssignment[], uid: string): Promise<void> {
  const draft: LineupDraft = { boats, updatedAt: new Date().toISOString(), updatedBy: uid };
  await setDoc(draftRef(clubId, eventId), draft);
}

export async function discardLineupDraft(clubId: string, eventId: string): Promise<void> {
  await deleteDoc(draftRef(clubId, eventId));
}

/**
 * Make the draft the lineup paddlers see, and clear the draft. Seated
 * paddlers get a push (onLineupPublished, keyed off lineupPublishedAt).
 */
export async function publishLineup(clubId: string, eventId: string, boats: BoatAssignment[], uid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, "clubs", clubId, "events", eventId), {
    boatAssignments: publishedCopy(boats),
    lineupPublishedAt: new Date().toISOString(),
    lineupPublishedBy: uid,
  });
  batch.delete(draftRef(clubId, eventId));
  await batch.commit();
}

/** The event form changed the boats: reshape an open draft the same way. */
export async function reshapeLineupDraft(
  clubId: string,
  eventId: string,
  numBoats: number,
  boatType: BoatType,
  uid: string,
): Promise<void> {
  const snap = await getDoc(draftRef(clubId, eventId)).catch(() => null);
  if (!snap?.exists()) return;
  if (numBoats === 0) return discardLineupDraft(clubId, eventId);
  const draft = snap.data() as LineupDraft;
  await saveLineupDraft(clubId, eventId, reshapeBoats(draft.boats, numBoats, boatType), uid);
}

// ── Weights ──────────────────────────────────────────────────────────────────

/** Staff: every paddler's weight in kg by uid, and the unit most of them
 *  use (for showing totals the way the club thinks about weight). */
export async function getClubWeights(clubId: string): Promise<{ kg: Map<string, number>; unit: WeightUnit }> {
  const snap = await getDocs(collection(db, "clubs", clubId, "paddlerWeights"));
  const rows = snap.docs.map((d) => [d.id, d.data() as PaddlerWeight] as const);
  const kgCount = rows.filter(([, w]) => w.unit === "kg").length;
  return {
    kg: new Map(rows.map(([uid, w]) => [uid, toKg(w)])),
    unit: kgCount > rows.length / 2 ? "kg" : "lb",
  };
}

/** Your own weight, as saved (any club holds the same copy). */
export async function getMyWeight(uid: string): Promise<PaddlerWeight | null> {
  const clubs = await getUserClubs(uid);
  const clubId = clubs?.clubIds?.[0];
  if (!clubId) return null;
  const snap = await getDoc(doc(db, "clubs", clubId, "paddlerWeights", uid)).catch(() => null);
  return snap?.exists() ? (snap.data() as PaddlerWeight) : null;
}

/** Save (or with null, remove) your weight in every club you belong to. */
export async function syncMyWeight(uid: string, w: { weight: number; unit: WeightUnit } | null): Promise<void> {
  const clubs = await getUserClubs(uid);
  const results = await Promise.allSettled(
    (clubs?.clubIds ?? []).map((clubId) => {
      const ref = doc(db, "clubs", clubId, "paddlerWeights", uid);
      return w ? setDoc(ref, { ...w, updatedAt: new Date().toISOString() }) : deleteDoc(ref);
    }),
  );
  // One club refusing (say, you just left it) shouldn't fail the rest; all
  // of them failing means it didn't save anywhere.
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed && results.every((r) => r.status === "rejected")) throw failed.reason;
}

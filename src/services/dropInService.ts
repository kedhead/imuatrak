/** Drop-in guests: club settings and the sign-ups staff manage. */
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  DEFAULT_DROPIN_SETTINGS,
  type DropIn,
  type DropInFeeStatus,
  type DropInSettings,
} from "@/models/dropIns";
import { db } from "./firebase";

const settingsRef = (clubId: string) => doc(db, "clubs", clubId, "settings", "dropIns");

/** Staff (and the treasurer) only; anyone else gets the defaults. */
export function subscribeDropInSettings(clubId: string, onData: (s: DropInSettings) => void): () => void {
  return onSnapshot(
    settingsRef(clubId),
    (snap) =>
      onData(snap.exists() ? { ...DEFAULT_DROPIN_SETTINGS, ...(snap.data() as DropInSettings) } : DEFAULT_DROPIN_SETTINGS),
    () => onData(DEFAULT_DROPIN_SETTINGS),
  );
}

export async function saveDropInSettings(clubId: string, s: DropInSettings): Promise<void> {
  await setDoc(settingsRef(clubId), {
    enabled: s.enabled,
    feeCents: Math.max(0, Math.round(s.feeCents)),
    waiverText: s.waiverText,
    ...(s.maxPerPractice ? { maxPerPractice: s.maxPerPractice } : {}),
    // Firestore rejects undefined, so leave out empty optional fields.
    codes: s.codes.map((c) => ({
      code: c.code,
      ...(c.label ? { label: c.label } : {}),
      ...(c.expiresAt ? { expiresAt: c.expiresAt } : {}),
      ...(typeof c.maxUses === "number" ? { maxUses: c.maxUses } : {}),
      uses: c.uses ?? 0,
    })),
    ...(s.promo
      ? {
          promo: {
            title: s.promo.title.trim(),
            startAt: s.promo.startAt,
            endAt: s.promo.endAt,
            ...(s.promo.message?.trim() ? { message: s.promo.message.trim() } : {}),
          },
        }
      : {}),
    updatedAt: new Date().toISOString(),
  });
}

export function subscribeEventDropIns(
  clubId: string,
  eventId: string,
  onData: (d: DropIn[]) => void,
): () => void {
  return onSnapshot(
    query(collection(db, "clubs", clubId, "dropIns"), where("eventId", "==", eventId)),
    (snap) =>
      onData(
        snap.docs
          .map((d) => ({ ...(d.data() as Omit<DropIn, "id">), id: d.id }))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      ),
    () => onData([]),
  );
}

export async function setDropInFee(
  clubId: string,
  id: string,
  status: DropInFeeStatus,
  byUid: string,
): Promise<void> {
  await updateDoc(doc(db, "clubs", clubId, "dropIns", id), {
    feeStatus: status,
    ...(status === "paid"
      ? { confirmedAt: new Date().toISOString(), confirmedBy: byUid }
      : { confirmedAt: deleteField(), confirmedBy: deleteField() }),
  });
}

export async function removeDropIn(clubId: string, id: string): Promise<void> {
  await deleteDoc(doc(db, "clubs", clubId, "dropIns", id));
}

/** Drop-in guests signed up for an event (any member may read the count). */
export function subscribeDropInCount(clubId: string, eventId: string, onData: (n: number) => void): () => void {
  return onSnapshot(
    doc(db, "clubs", clubId, "dropInCounts", eventId),
    (snap) => onData(Math.max(0, (snap.data() as { count?: number } | undefined)?.count ?? 0)),
    () => onData(0),
  );
}

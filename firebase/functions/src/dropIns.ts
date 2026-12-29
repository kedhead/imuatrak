/**
 * Pure helpers for drop-in guest sign-ups (getDropInPage / submitDropIn).
 * No Firebase imports, so the app's Jest tests them
 * (src/services/__tests__/dropIns.test.ts).
 *
 * A drop-in is a guest paddler signing up for a practice on the public page
 * imuatrak.app/drop-in/<club>. They agree to the club's waiver, then either
 * enter a partner code (fee waived) or say how they'll pay the drop-in fee,
 * which the treasurer confirms like any other payment.
 */

export interface PartnerCode {
  code: string;
  /** Who it's for, e.g. "Kui's crew". Staff-only. */
  label?: string;
  /** ISO date-time; the code stops working after it. */
  expiresAt?: string;
  /** Stop after this many uses. */
  maxUses?: number;
  uses?: number;
}

export interface DropInSettings {
  enabled: boolean;
  feeCents: number;
  waiverText: string;
  /** Guests per practice; absent = no limit. */
  maxPerPractice?: number;
  codes: PartnerCode[];
  /** A "try the club" stretch (say, January) when drop-ins are free. */
  promo?: DropInPromo;
}

/**
 * Practices that start between startAt and endAt are free, no code needed,
 * and a guest can sign up for several of them on one form. Times are ISO,
 * set from the admin's local midnight so no club time zone is needed.
 */
export interface DropInPromo {
  title: string;
  message?: string;
  startAt: string;
  endAt: string;
}

export const PROMO_TITLE_MAX = 60;
export const PROMO_MESSAGE_MAX = 400;
/** Most practices one promo sign-up can cover. */
export const PROMO_MAX_PRACTICES = 20;

const isIso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** The stored promo, tidied; null when there's none or it's malformed. */
export function readPromo(raw: unknown): DropInPromo | null {
  const p = raw as Partial<DropInPromo> | null | undefined;
  if (!p || typeof p !== "object") return null;
  const title = typeof p.title === "string" ? p.title.trim().slice(0, PROMO_TITLE_MAX) : "";
  if (!title || !isIso(p.startAt) || !isIso(p.endAt) || p.endAt <= p.startAt) return null;
  const message = typeof p.message === "string" ? p.message.trim().slice(0, PROMO_MESSAGE_MAX) : "";
  return { title, startAt: p.startAt, endAt: p.endAt, ...(message ? { message } : {}) };
}

/** Is a practice starting at `startAt` free under the promo? */
export function promoCovers(promo: DropInPromo | null | undefined, startAt: string | undefined): boolean {
  return !!promo && !!startAt && startAt >= promo.startAt && startAt <= promo.endAt;
}

export const DROPIN_NAME_MAX = 80;
export const DROPIN_CONTACT_MAX = 120;
export const DROPIN_EXPERIENCE_MAX = 300;
export const DROPIN_WAIVER_MAX = 8000;
export const DROPIN_FEE_MAX_CENTS = 50_000;

/** Codes match regardless of case and stray spaces: " kui2026 " = "KUI2026". */
export function normalizeCode(code: string): string {
  return code.trim().replace(/\s+/g, "").toUpperCase();
}

export type CodeCheck =
  | { ok: true; index: number }
  | { ok: false; reason: "unknown" | "expired" | "used_up" };

export function checkCode(codes: PartnerCode[], entered: string, now: Date): CodeCheck {
  const want = normalizeCode(entered);
  if (!want) return { ok: false, reason: "unknown" };
  const index = codes.findIndex((c) => normalizeCode(c.code) === want);
  if (index < 0) return { ok: false, reason: "unknown" };
  const c = codes[index]!;
  if (c.expiresAt && Date.parse(c.expiresAt) < now.getTime()) return { ok: false, reason: "expired" };
  if (typeof c.maxUses === "number" && (c.uses ?? 0) >= c.maxUses) return { ok: false, reason: "used_up" };
  return { ok: true, index };
}

export const CODE_MESSAGES: Record<"unknown" | "expired" | "used_up", string> = {
  unknown: "That code isn't valid. Check it with the club, or leave it blank and pay the drop-in fee.",
  expired: "That code has expired. Check with the club, or leave it blank and pay the drop-in fee.",
  used_up: "That code has been used up. Check with the club, or leave it blank and pay the drop-in fee.",
};

export const PAY_METHODS = ["zelle", "venmo", "paypal", "cashapp", "link", "other", "cash"] as const;
export type DropInPayMethod = (typeof PAY_METHODS)[number];

export interface DropInInput {
  /** Legacy single practice; eventIds wins when both are sent. */
  eventId?: string;
  eventIds?: string[];
  name: string;
  email?: string;
  phone?: string;
  experience: string;
  waiverName: string;
  agreed: boolean;
  code?: string;
  payMethod?: string;
}

export type InputCheck =
  | {
      ok: true;
      value: { eventIds: string[]; name: string; experience: string; waiverName: string } & {
        email?: string;
        phone?: string;
        code?: string;
        payMethod?: DropInPayMethod;
      };
    }
  | { ok: false; message: string };

/** The practices picked: `eventIds`, or the older single `eventId`. Deduped. */
export function pickedEventIds(d: Record<string, unknown>): string[] {
  const list = Array.isArray(d.eventIds) ? d.eventIds : typeof d.eventId === "string" ? [d.eventId] : [];
  const ids = list
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.trim())
    .filter((x) => x && x.length <= 100 && !x.includes("/"));
  return [...new Set(ids)];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validate and tidy what the guest typed. `feeCents` is what these practices
 * cost (0 when a promo covers them all). Codes are checked separately.
 */
export function checkDropInInput(raw: unknown, feeCents: number): InputCheck {
  const d = (raw ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string).trim() : "");
  const eventIds = pickedEventIds(d);
  const name = str("name").replace(/\s+/g, " ");
  const email = str("email");
  const phone = str("phone");
  const experience = str("experience");
  const waiverName = str("waiverName").replace(/\s+/g, " ");
  const code = str("code");
  const payMethod = str("payMethod");

  if (eventIds.length === 0) return { ok: false, message: "Pick a practice." };
  if (eventIds.length > PROMO_MAX_PRACTICES) return { ok: false, message: `Pick up to ${PROMO_MAX_PRACTICES} practices.` };
  if (!name) return { ok: false, message: "Enter your name." };
  if (name.length > DROPIN_NAME_MAX) return { ok: false, message: "That name is too long." };
  if (!email && !phone) return { ok: false, message: "Add an email or phone number so the club can reach you." };
  if (email && (email.length > DROPIN_CONTACT_MAX || !EMAIL_RE.test(email))) return { ok: false, message: "That email doesn't look right." };
  if (phone && (phone.length > 30 || phone.replace(/\D/g, "").length < 7)) return { ok: false, message: "That phone number doesn't look right." };
  if (experience.length > DROPIN_EXPERIENCE_MAX) return { ok: false, message: "Please keep your paddling experience shorter." };
  if (d.agreed !== true) return { ok: false, message: "Please read and agree to the waiver." };
  if (!waiverName) return { ok: false, message: "Type your full name to sign the waiver." };
  if (waiverName.length > DROPIN_NAME_MAX) return { ok: false, message: "That name is too long." };
  if (code.length > 40) return { ok: false, message: "That code isn't valid." };
  // A fee is owed only without a code; the code itself is checked against the club's list.
  if (!code && feeCents > 0) {
    if (!(PAY_METHODS as readonly string[]).includes(payMethod)) return { ok: false, message: "Choose how you'll pay the drop-in fee." };
  }
  return {
    ok: true,
    value: {
      eventIds,
      name,
      experience,
      waiverName,
      ...(email ? { email } : {}),
      ...(phone ? { phone } : {}),
      ...(code ? { code } : {}),
      ...(!code && feeCents > 0 ? { payMethod: payMethod as DropInPayMethod } : {}),
    },
  };
}

/**
 * How far ahead the drop-in page lists practices. Was 3 weeks, which hid a
 * practice five weeks out that a club had already scheduled; guests plan
 * further ahead than that, especially around the holidays.
 */
export const DROPIN_WINDOW_DAYS = 60;

/** Practices on the drop-in page: type "practice", not yet ended, within `days`. */
export function openPractices<T extends { type?: string; startAt?: string; endAt?: string }>(
  events: T[],
  now: Date,
  days = DROPIN_WINDOW_DAYS,
): T[] {
  const nowIso = now.toISOString();
  const limit = new Date(now.getTime() + days * 86_400_000).toISOString();
  return events
    .filter((e) => e.type === "practice" && typeof e.startAt === "string" && typeof e.endAt === "string")
    .filter((e) => e.endAt! > nowIso && e.startAt! <= limit)
    .sort((a, b) => a.startAt!.localeCompare(b.startAt!));
}

/** "Jane Doe" → "Jane D." for staff pushes. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? "A guest";
  return `${parts[0]} ${parts[parts.length - 1]![0]!.toUpperCase()}.`;
}

// ── Payment screenshot ──────────────────────────────────────────────────────

/** Does this payment option ask for a screenshot? (Mirrors proofRequired in
 *  the app: unset means on for Zelle, off for the rest.) */
export function methodNeedsProof(m: { kind?: string; requireProof?: boolean } | undefined): boolean {
  return !!m && (m.requireProof ?? m.kind === "zelle");
}

export const PROOF_MAX_BYTES = 3 * 1024 * 1024;

export type ProofCheck =
  | { ok: true; proof: { base64: string; contentType: string; ext: string } | null }
  | { ok: false; message: string };

/** The guest's optional `proof: { base64, contentType }`, checked. */
export function checkProof(raw: unknown): ProofCheck {
  if (raw === undefined || raw === null) return { ok: true, proof: null };
  const p = raw as { base64?: unknown; contentType?: unknown };
  if (typeof p.base64 !== "string" || typeof p.contentType !== "string" || !p.base64) {
    return { ok: false, message: "That screenshot didn't upload. Please choose it again." };
  }
  if (!/^image\/(jpeg|png|webp)$/.test(p.contentType)) {
    return { ok: false, message: "The screenshot must be a JPG, PNG or WebP image." };
  }
  // base64 is 4 chars per 3 bytes.
  if (Math.floor((p.base64.length * 3) / 4) > PROOF_MAX_BYTES) {
    return { ok: false, message: "That screenshot is too large. Try a smaller one." };
  }
  const ext = p.contentType === "image/png" ? "png" : p.contentType === "image/webp" ? "webp" : "jpg";
  return { ok: true, proof: { base64: p.base64, contentType: p.contentType, ext } };
}

/** Storage path for a guest's screenshot. */
export function dropInProofPath(clubId: string, dropInId: string, ext: string): string {
  return `clubs/${clubId}/dropInProofs/${dropInId}.${ext}`;
}

/** Only ever delete a drop-in's own screenshot. */
export function isDropInProofPath(clubId: string, dropInId: string, path: unknown): path is string {
  return (
    typeof path === "string" &&
    new RegExp(`^clubs/${clubId}/dropInProofs/${dropInId}\\.(jpg|png|webp)$`).test(path)
  );
}

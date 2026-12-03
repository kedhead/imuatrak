/**
 * Drop-in guests: paddlers who sign up for a practice on the public page
 * imuatrak.app/drop-in/<club> without an account. The server side (checks,
 * partner codes, the per-practice cap) is firebase/functions/src/dropIns.ts
 * and the getDropInPage / submitDropIn functions; this is what the app reads
 * and the settings it writes (firestore.rules: settings/dropIns, dropIns).
 */

export interface PartnerCode {
  code: string;
  label?: string;
  expiresAt?: string;
  maxUses?: number;
  uses?: number;
}

export interface DropInSettings {
  enabled: boolean;
  feeCents: number;
  waiverText: string;
  maxPerPractice?: number;
  codes: PartnerCode[];
  updatedAt?: string;
}

export const DEFAULT_DROPIN_SETTINGS: DropInSettings = {
  enabled: false,
  feeCents: 2000,
  waiverText: "",
  codes: [],
};

export type DropInFeeStatus = "pending" | "paid" | "waived";

export interface DropIn {
  id: string;
  eventId: string;
  eventTitle: string;
  eventStartAt?: string;
  name: string;
  email?: string;
  phone?: string;
  experience: string;
  waiverName: string;
  waiverAgreedAt: string;
  waiverText?: string;
  feeCents: number;
  feeStatus: DropInFeeStatus;
  /** zelle | venmo | paypal | cashapp | link | other | cash */
  payMethod?: string;
  code?: string;
  codeLabel?: string;
  createdAt: string;
  confirmedAt?: string;
  confirmedBy?: string;
}

export const DROPIN_WAIVER_MAX = 8000;
export const DROPIN_CODES_MAX = 50;

/** Codes are matched without case or spaces; store them that way too. */
export function normalizeCode(code: string): string {
  return code.trim().replace(/\s+/g, "").toUpperCase();
}

/** The public sign-up link for a club. */
export function dropInLink(club: { id: string; slug?: string }): string {
  return `https://imuatrak.app/drop-in/${encodeURIComponent(club.slug || club.id)}`;
}

const METHOD_NAMES: Record<string, string> = {
  zelle: "Zelle",
  venmo: "Venmo",
  paypal: "PayPal",
  cashapp: "Cash App",
  link: "online",
  other: "other",
  cash: "cash at practice",
};

/** "Waived · KUI2026", "$20 paid via Zelle", "$20 via Venmo · to confirm". */
export function dropInFeeLabel(d: Pick<DropIn, "feeStatus" | "feeCents" | "payMethod" | "code">): string {
  if (d.feeStatus === "waived") return d.code ? `Waived · ${d.code}` : "No fee";
  const amount = `$${(d.feeCents / 100).toFixed(d.feeCents % 100 ? 2 : 0)}`;
  const via = d.payMethod ? ` via ${METHOD_NAMES[d.payMethod] ?? d.payMethod}` : "";
  return d.feeStatus === "paid" ? `${amount} paid${via}` : `${amount}${via} · to confirm`;
}

/** Is a code still usable (for the settings list)? */
export function codeState(c: PartnerCode, now: Date = new Date()): "active" | "expired" | "used_up" {
  if (c.expiresAt && Date.parse(c.expiresAt) < now.getTime()) return "expired";
  if (typeof c.maxUses === "number" && (c.uses ?? 0) >= c.maxUses) return "used_up";
  return "active";
}

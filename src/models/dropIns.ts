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
  /** A free "try the club" stretch: any dates the club chooses. */
  promo?: DropInPromo;
  updatedAt?: string;
}

/**
 * Practices starting between startAt and endAt are free on the drop-in page,
 * no code needed, and guests can tick several at once. Any period works: a
 * January try-it month, a summer intro, a novice week. Stored as ISO times
 * from the admin's local start and end of day.
 */
export interface DropInPromo {
  title: string;
  message?: string;
  startAt: string;
  endAt: string;
}

export const PROMO_TITLE_MAX = 60;
export const PROMO_MESSAGE_MAX = 400;

/** Local midnight at the start of `day`, and the last moment of `day`. */
export function promoRange(startDay: Date, endDay: Date): { startAt: string; endAt: string } {
  const s = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate(), 0, 0, 0, 0);
  const e = new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate(), 23, 59, 59, 999);
  return { startAt: s.toISOString(), endAt: e.toISOString() };
}

/** "Jan 1 – Jan 31" (adds the year when it isn't this year). */
export function promoDates(p: Pick<DropInPromo, "startAt" | "endAt">, now: Date = new Date()): string {
  const s = new Date(p.startAt);
  const e = new Date(p.endAt);
  const withYear = s.getFullYear() !== now.getFullYear() || e.getFullYear() !== now.getFullYear();
  const fmt = (d: Date) =>
    d.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });
  return `${fmt(s)} – ${fmt(e)}`;
}

export function promoState(p: Pick<DropInPromo, "startAt" | "endAt">, now: Date = new Date()): "upcoming" | "running" | "over" {
  const t = now.toISOString();
  return t < p.startAt ? "upcoming" : t > p.endAt ? "over" : "running";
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
  /** Promo title when the practice was free under a promo. */
  promo?: string;
  /** Screenshot of the guest's payment, stored by submitDropIn. */
  proofUrl?: string;
  proofPath?: string;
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

/**
 * The public sign-up link for a club. Always the club ID: slugs aren't
 * unique (and some clubs still carry a placeholder like "test"), so a slug
 * link could open the wrong club. Join links and the calendar feed use the ID
 * for the same reason; the page still accepts old slug links.
 */
export function dropInLink(club: { id: string }): string {
  return `https://imuatrak.app/drop-in/${encodeURIComponent(club.id)}`;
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
export function dropInFeeLabel(d: Pick<DropIn, "feeStatus" | "feeCents" | "payMethod" | "code" | "promo">): string {
  if (d.feeStatus === "waived") return d.promo ? `Free · ${d.promo}` : d.code ? `Waived · ${d.code}` : "No fee";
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

/** The drop-in form for embedding in a club's own website. */
export function dropInEmbedLink(club: { id: string }): string {
  return `https://imuatrak.app/embed/drop-in/${encodeURIComponent(club.id)}`;
}

/**
 * HTML a club pastes into its website builder's "Embed / HTML" block: the
 * form in an iframe, plus a few lines that resize the iframe to fit (the form
 * reports its height) and scroll it into view after a sign-up. Only messages
 * from imuatrak.app are trusted.
 */
export function dropInEmbedCode(club: { id: string }): string {
  return [
    `<iframe id="imuatrak-dropin" src="${dropInEmbedLink(club)}" title="Drop in for a practice" style="width:100%;min-height:900px;border:0;" loading="lazy"></iframe>`,
    `<script>`,
    `window.addEventListener("message", function (e) {`,
    `  if (e.origin !== "https://imuatrak.app" || !e.data || e.data.source !== "imuatrak") return;`,
    `  var f = document.getElementById("imuatrak-dropin");`,
    `  if (e.data.type === "imuatrak:height") f.style.height = e.data.height + "px";`,
    `  if (e.data.type === "imuatrak:scrollTop") f.scrollIntoView({ behavior: "smooth", block: "start" });`,
    `});`,
    `</script>`,
  ].join("\n");
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getFunctions, httpsCallable } from "firebase/functions";
import { firebaseApp } from "@/lib/firebase";
import { groupByWeek } from "@/lib/dropInWeeks";
import { formatMoney, imageAsBase64, PAY_METHOD_INFO, payLink, payMethodName, type PayMethod, type PayMethodKind } from "@/lib/payments";

interface Practice {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  location?: string;
  meetTime?: string;
  meetLocation?: string;
  spotsLeft?: number;
  /** Free under the club's promo. */
  free?: boolean;
}

interface Promo {
  title: string;
  message?: string;
  startAt: string;
  endAt: string;
}

/** Most practices one promo sign-up can cover (matches the server). */
const MAX_PICKS = 20;

interface PageData {
  club: { id: string; name: string; logoUrl?: string };
  feeCents: number;
  waiverText: string;
  hasCodes: boolean;
  payMethods: Pick<PayMethod, "kind" | "handle" | "url" | "qrUrl" | "instructions" | "label" | "requireProof">[];
  practices: Practice[];
  promo?: Promo;
}

interface Confirmation {
  eventTitle: string;
  startAt: string;
  /** Every practice booked (several during a promo). */
  practices?: { title: string; startAt: string }[];
  promo?: string;
  feeStatus: "pending" | "waived";
  feeCents: number;
  /** The payment screenshot was stored with the sign-up. */
  proofSaved?: boolean;
}

type GuestPayMethod = PageData["payMethods"][number];

const fns = () => getFunctions(firebaseApp);

function when(iso: string, opts: Intl.DateTimeFormatOptions) {
  return new Date(iso).toLocaleString(undefined, opts);
}

function errorMessage(e: unknown): string {
  const m = (e as { message?: string })?.message ?? "";
  // Callable errors arrive as "message" already written for the guest.
  return m && !/internal/i.test(m) ? m : "Something went wrong. Please try again.";
}

/** Tell the page embedding us (if any) something, e.g. our height. */
function postToParent(msg: Record<string, unknown>) {
  if (typeof window === "undefined" || window.parent === window) return;
  window.parent.postMessage({ source: "imuatrak", ...msg }, "*");
}

export default function DropInForm({ club, embedded = false }: { club: string; embedded?: boolean }) {
  const [page, setPage] = useState<PageData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Several free promo practices, or one paid practice.
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [experience, setExperience] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [waiverName, setWaiverName] = useState("");
  const [code, setCode] = useState("");
  const [payMethod, setPayMethod] = useState<string>("");
  const [website, setWebsite] = useState(""); // honeypot
  const [proof, setProof] = useState<File | null>(null);
  const proofPreview = useMemo(() => (proof ? URL.createObjectURL(proof) : null), [proof]);
  useEffect(() => () => { if (proofPreview) URL.revokeObjectURL(proofPreview); }, [proofPreview]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Confirmation | null>(null);

  useEffect(() => {
    httpsCallable<{ club: string }, PageData>(fns(), "getDropInPage")({ club })
      .then((r) => setPage(r.data))
      .catch((e) => setLoadError(errorMessage(e)));
  }, [club]);

  // Embedded: report our height whenever it changes, so the club's page can
  // size the iframe to fit (no inner scrollbar, no blank space).
  useEffect(() => {
    if (!embedded) return;
    const send = () => postToParent({ type: "imuatrak:height", height: Math.ceil(document.documentElement.scrollHeight) });
    send();
    const ro = new ResizeObserver(send);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, [embedded]);

  const pickedPractices = (page?.practices ?? []).filter((p) => picked.includes(p.id));
  const practice = pickedPractices[0];
  const allFree = pickedPractices.length > 0 && pickedPractices.every((p) => p.free);
  const feeDue = !!page && page.feeCents > 0 && !allFree && !code.trim();
  const showFee = !!page && page.feeCents > 0 && !allFree;
  const freeOpen = (page?.practices ?? []).filter((p) => p.free && p.spotsLeft !== 0);

  /**
   * Free promo practices tick on and off, any number of them. A paid
   * practice is booked on its own (one fee, one payment), so picking one
   * replaces the selection, and picking a free one clears a paid pick.
   */
  const toggle = (id: string) => {
    const p = page?.practices.find((x) => x.id === id);
    if (!p) return;
    setPicked((prev) => {
      if (!p.free) return [id];
      const onlyFree = prev.filter((x) => page?.practices.find((y) => y.id === x)?.free);
      if (onlyFree.includes(id)) return onlyFree.filter((x) => x !== id);
      return onlyFree.length >= MAX_PICKS ? onlyFree : [...onlyFree, id];
    });
  };
  // The online method they chose (not cash): its details show in the form so
  // they can pay, and attach the screenshot, before signing up.
  const chosen = feeDue && payMethod !== "cash" ? page?.payMethods.find((m) => m.kind === payMethod) : undefined;
  const needProof = !!chosen?.requireProof;
  const memoFor = (startAt?: string) =>
    `Drop-in${startAt ? ` ${when(startAt, { month: "short", day: "numeric" })}` : ""} – ${name.trim() || "your name"}`;
  const methods = useMemo(() => {
    const list = (page?.payMethods ?? []).map((m) => ({ id: m.kind as string, label: payMethodName(m as PayMethod), emoji: PAY_METHOD_INFO[m.kind as PayMethodKind]?.emoji ?? "💳" }));
    return [...list, { id: "cash", label: "Cash at practice", emoji: "💵" }];
  }, [page]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (picked.length === 0) return setError("Pick a practice.");
    if (feeDue && !payMethod) return setError("Choose how you'll pay the drop-in fee, or enter a partner code.");
    if (needProof && !proof) return setError(`Attach a screenshot of your ${chosen ? payMethodName(chosen as PayMethod) : ""} payment so the club can confirm it.`);
    setSubmitting(true);
    try {
      const shot = chosen && proof ? await imageAsBase64(proof, 1600) : undefined;
      const r = await httpsCallable<Record<string, unknown>, Confirmation & { ok: boolean }>(fns(), "submitDropIn")({
        club,
        eventIds: picked,
        eventId: picked[0],
        name,
        email,
        phone,
        experience,
        waiverName,
        agreed,
        code: code.trim(),
        payMethod: feeDue ? payMethod : "",
        ...(shot ? { proof: shot } : {}),
        website,
      });
      setDone(r.data);
      window.scrollTo({ top: 0, behavior: "smooth" });
      // Inside an iframe, ask the club's page to bring the confirmation into view.
      if (embedded) postToParent({ type: "imuatrak:scrollTop" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError) {
    return (
      <Shell embedded={embedded}>
        <div className="card" style={{ textAlign: "center", padding: 32 }}>
          <div style={{ fontSize: 40 }}>🛶</div>
          <p style={{ margin: "8px 0 0" }}>{loadError}</p>
        </div>
      </Shell>
    );
  }
  if (!page) return <Shell embedded={embedded}><p className="muted">Loading…</p></Shell>;

  if (done) {
    const p = page.practices.find((x) => x.id === picked[0]);
    const booked = done.practices ?? [{ title: done.eventTitle, startAt: done.startAt }];
    const method = page.payMethods.find((m) => m.kind === payMethod);
    return (
      <Shell club={page.club} embedded={embedded}>
        <div className="card" style={{ borderTop: "4px solid var(--success)" }}>
          <div style={{ fontSize: 36 }}>🤙</div>
          <h2 style={{ margin: "6px 0" }}>You&apos;re signed up{booked.length > 1 ? ` for ${booked.length} practices` : ""}!</h2>
          {booked.length > 1 ? (
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              {booked.map((b) => (
                <li key={b.startAt + b.title}>
                  <strong>{when(b.startAt, { weekday: "short", month: "short", day: "numeric" })}</strong> ·{" "}
                  {when(b.startAt, { hour: "numeric", minute: "2-digit" })} · {b.title}
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ margin: 0 }}>
              <strong>{done.eventTitle}</strong>
              <br />
              {when(done.startAt, { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}
            </p>
          )}
          {p?.location && <p className="muted" style={{ margin: "6px 0 0" }}>📍 {p.location}</p>}
          {(p?.meetTime || p?.meetLocation) && (
            <p className="muted" style={{ margin: "4px 0 0" }}>Meet {[p.meetTime, p.meetLocation].filter(Boolean).join(" at ")}</p>
          )}
        </div>

        <div className="card" style={{ marginTop: 12 }}>
          {done.feeStatus === "waived" ? (
            <p style={{ margin: 0 }}>
              {done.promo
                ? `Free with ${done.promo}. ✅`
                : done.feeCents === 0 && code
                  ? "Your partner code worked: no drop-in fee. ✅"
                  : "No drop-in fee. ✅"}
            </p>
          ) : payMethod === "cash" ? (
            <p style={{ margin: 0 }}>Bring <strong>{formatMoney(done.feeCents)} cash</strong> to practice.</p>
          ) : done.proofSaved ? (
            <p style={{ margin: 0 }}>
              📎 Your payment screenshot was sent with your sign-up. The club will confirm your {formatMoney(done.feeCents)} fee. Mahalo!
            </p>
          ) : method ? (
            <div style={{ display: "grid", gap: 10 }}>
              {proof && (
                <p style={{ margin: 0, color: "var(--danger)" }}>
                  We couldn&apos;t attach your screenshot. Please send it to the club yourself.
                </p>
              )}
              <p style={{ margin: 0 }}>
                {proof ? "Your" : "Please pay the"} <strong>{formatMoney(done.feeCents)}</strong> drop-in fee with {payMethodName(method as PayMethod)}:
              </p>
              <PayDetails method={method} cents={done.feeCents} memo={memoFor(done.startAt)} />
            </div>
          ) : (
            <p style={{ margin: 0 }}>The club will tell you how to pay the {formatMoney(done.feeCents)} drop-in fee.</p>
          )}
        </div>
        <p className="muted" style={{ fontSize: 13, textAlign: "center", marginTop: 16 }}>
          See you on the water. Questions? Reply to whoever shared this link with you.
        </p>
      </Shell>
    );
  }

  return (
    <Shell club={page.club} embedded={embedded}>
      <form onSubmit={submit} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
        {page.promo && <PromoBanner promo={page.promo} />}
        <section className="card">
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <h2 style={{ ...h2, margin: 0, flex: 1 }}>1 · Pick {freeOpen.length > 0 ? "your practices" : "a practice"}</h2>
            {freeOpen.length > 1 && (
              <button
                type="button"
                onClick={() => setPicked(freeOpen.slice(0, MAX_PICKS).map((p) => p.id))}
                style={{ background: "none", border: "none", padding: 0, color: "var(--aqua)", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
              >
                Pick all free practices
              </button>
            )}
          </div>
          {freeOpen.length > 0 && (
            <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>
              Tick as many <strong style={{ color: "var(--success)" }}>FREE</strong> practices as you like.
              {page.practices.some((p) => !p.free) ? " Paid practices are booked one at a time." : ""}
            </p>
          )}
          {page.practices.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No practices are scheduled in the next two months. Check back soon!</p>
          ) : (
            <PracticePicker practices={page.practices} selected={picked} onSelect={toggle} />
          )}
          {picked.length > 1 && (
            <p style={{ margin: "10px 0 0", fontSize: 14, fontWeight: 700 }}>✅ {picked.length} practices picked</p>
          )}
        </section>

        <section className="card" style={{ display: "grid", gap: 10 }}>
          <h2 style={h2}>2 · About you</h2>
          <input style={inp} required maxLength={80} placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          <input style={inp} type="email" maxLength={120} placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <input style={inp} type="tel" maxLength={30} placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
          <span className="muted" style={{ fontSize: 12, marginTop: -4 }}>Email or phone, so the club can reach you.</span>
          <textarea style={{ ...inp, minHeight: 70 }} maxLength={300} placeholder="Paddling experience (e.g. new to outrigger, OC1 for 2 years, raced V6)" value={experience} onChange={(e) => setExperience(e.target.value)} />
          {/* Honeypot: hidden from people, filled by bots. */}
          <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} style={{ position: "absolute", left: -10000, width: 1, height: 1, opacity: 0 }} name="website" />
        </section>

        <section className="card" style={{ display: "grid", gap: 10 }}>
          <h2 style={h2}>3 · Waiver</h2>
          <div style={{ maxHeight: 240, overflowY: "auto", whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.6, background: "var(--panel)", borderRadius: 8, padding: 12 }}>
            {page.waiverText || "No waiver text."}
          </div>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 15 }}>
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} style={{ marginTop: 4 }} />
            I have read and agree to the waiver above.
          </label>
          <input style={inp} maxLength={80} placeholder="Type your full name to sign" value={waiverName} onChange={(e) => setWaiverName(e.target.value)} />
        </section>

        {showFee && (
          <section className="card" style={{ display: "grid", gap: 10 }}>
            <h2 style={h2}>4 · Drop-in fee: {formatMoney(page.feeCents)}</h2>
            {page.hasCodes && (
              <>
                <input style={inp} maxLength={40} placeholder="Partner code (optional)" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" />
                <span className="muted" style={{ fontSize: 12, marginTop: -4 }}>Have a code from a partner club? Enter it to skip the fee.</span>
              </>
            )}
            {feeDue && (
              <div style={{ display: "grid", gap: 6 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>How will you pay?</span>
                {methods.map((m) => (
                  <label key={m.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 10px", borderRadius: 8, cursor: "pointer", border: `1.5px solid ${payMethod === m.id ? "var(--aqua)" : "var(--line)"}` }}>
                    <input type="radio" name="pay" checked={payMethod === m.id} onChange={() => setPayMethod(m.id)} />
                    {m.emoji} {m.label}
                  </label>
                ))}
                {!payMethod && <span className="muted" style={{ fontSize: 12 }}>Pick one to see how to pay.</span>}
                {chosen && (
                  <div style={{ display: "grid", gap: 10, marginTop: 6, padding: 12, borderRadius: 10, background: "var(--panel)" }}>
                    <span style={{ fontSize: 14 }}>
                      Send <strong>{formatMoney(page.feeCents)}</strong> with {payMethodName(chosen as PayMethod)}
                      {needProof ? ", then attach a screenshot of the payment." : ". You can attach a screenshot of the payment too."}
                    </span>
                    <PayDetails method={chosen} cents={page.feeCents} memo={memoFor(practice?.startAt)} />
                    <div
                      style={{
                        display: "flex", gap: 12, alignItems: "center", padding: 10, borderRadius: 10, background: "var(--bg)",
                        border: `1.5px dashed ${needProof && !proof ? "var(--aqua)" : "var(--line)"}`,
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {proofPreview && <img src={proofPreview} alt="Your payment screenshot" style={{ width: 48, height: 72, objectFit: "cover", borderRadius: 6, border: "1px solid var(--line)" }} />}
                      <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
                        <strong style={{ fontSize: 14 }}>
                          {proof ? "📎 Screenshot attached" : `📎 Payment screenshot${needProof ? " (required)" : " (optional)"}`}
                        </strong>
                        <div style={{ display: "flex", gap: 14 }}>
                          <label style={{ color: "var(--aqua)", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
                            {proof ? "Change" : "Choose screenshot"}
                            <input
                              type="file"
                              accept="image/*"
                              style={{ display: "none" }}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                if (f) setProof(f);
                              }}
                            />
                          </label>
                          {proof && (
                            <button type="button" onClick={() => setProof(null)} style={{ background: "none", border: "none", padding: 0, color: "var(--danger)", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {error && <div className="card" style={{ borderLeft: "4px solid var(--danger)" }}>{error}</div>}
        <button type="submit" className="btn" disabled={submitting || page.practices.length === 0} style={{ fontSize: 16, padding: "14px 18px", opacity: submitting ? 0.6 : 1 }}>
          {submitting
            ? proof && chosen
              ? "Uploading & signing up…"
              : "Signing up…"
            : picked.length > 1
              ? `Sign up for ${picked.length} practices`
              : practice
                ? `Sign up for ${when(practice.startAt, { weekday: "short", month: "short", day: "numeric" })}`
                : "Sign up"}
        </button>
        <p className="muted" style={{ fontSize: 12, textAlign: "center", margin: 0 }}>
          Your details go only to {page.club.name}&apos;s coaches and treasurer.
        </p>
      </form>
    </Shell>
  );
}

/** Who to pay and how: handle, instructions, QR code and app link. */
function PayDetails({ method, cents, memo }: { method: GuestPayMethod; cents: number; memo: string }) {
  const link = payLink(method as PayMethod, cents, memo);
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {method.handle && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", background: "var(--bg)", border: "1px solid var(--line)", borderRadius: 8, padding: "8px 12px" }}>
          <strong style={{ flex: 1, wordBreak: "break-all", userSelect: "all" }}>{method.handle}</strong>
          <button type="button" className="btn" style={{ fontSize: 13, padding: "6px 12px" }} onClick={() => void navigator.clipboard.writeText(method.handle!)}>Copy</button>
        </div>
      )}
      {method.instructions && <p className="muted" style={{ margin: 0 }}>{method.instructions}</p>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {method.qrUrl && <img src={method.qrUrl} alt="Payment QR code" style={{ width: 180, height: 180, objectFit: "contain", background: "#fff", borderRadius: 8 }} />}
      {link && (
        <a href={link} target="_blank" rel="noopener noreferrer" className="btn" style={{ textAlign: "center" }}>
          Open {payMethodName(method as PayMethod)} · {formatMoney(cents)}
        </a>
      )}
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Memo: <span style={{ userSelect: "all" }}>{memo}</span></p>
    </div>
  );
}

/**
 * Practices one week per page. Swipe sideways on a phone (native scroll
 * snapping), or use the arrows; a single week shows as a plain list.
 */
function PracticePicker({ practices, selected, onSelect }: { practices: Practice[]; selected: string[]; onSelect: (id: string) => void }) {
  const weeks = useMemo(() => groupByWeek(practices), [practices]);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const goTo = (i: number) => {
    const el = track.current;
    if (!el) return;
    const next = Math.max(0, Math.min(weeks.length - 1, i));
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    setIndex(next);
  };

  const onScroll = () => {
    const el = track.current;
    if (el && el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  if (weeks.length <= 1) {
    return <div style={{ display: "grid", gap: 8 }}>{practices.map((p) => <PracticeRow key={p.id} p={p} on={selected.includes(p.id)} onSelect={onSelect} />)}</div>;
  }

  const week = weeks[index] ?? weeks[0]!;
  const last = week.items[week.items.length - 1]!;
  const range = `${when(week.items[0]!.startAt, { month: "short", day: "numeric" })}${week.items.length > 1 ? ` – ${when(last.startAt, { month: "short", day: "numeric" })}` : ""}`;
  const arrow = (disabled: boolean): React.CSSProperties => ({
    width: 36, height: 36, borderRadius: "50%", border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)",
    fontSize: 20, lineHeight: 1, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.3 : 1, flexShrink: 0,
  });

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <button type="button" aria-label="Previous week" style={arrow(index === 0)} disabled={index === 0} onClick={() => goTo(index - 1)}>‹</button>
        <div style={{ flex: 1, textAlign: "center" }} aria-live="polite">
          <strong>{week.label}</strong>
          <div className="muted" style={{ fontSize: 13 }}>{range}</div>
        </div>
        <button type="button" aria-label="Next week" style={arrow(index === weeks.length - 1)} disabled={index === weeks.length - 1} onClick={() => goTo(index + 1)}>›</button>
      </div>

      <div ref={track} onScroll={onScroll} className="dropin-weeks" style={{ display: "flex", overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none", overscrollBehaviorX: "contain" }}>
        {weeks.map((w) => (
          <div key={w.start} style={{ flex: "0 0 100%", scrollSnapAlign: "start", display: "grid", gap: 8, alignContent: "start" }}>
            {w.items.map((p) => <PracticeRow key={p.id} p={p} on={selected.includes(p.id)} onSelect={onSelect} />)}
          </div>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 6, marginTop: 12, flexWrap: "wrap" }}>
        {weeks.map((w, i) => {
          const picked = w.items.some((p) => selected.includes(p.id));
          return (
            <button
              key={w.start}
              type="button"
              aria-label={`Jump to: ${w.label}${picked ? " (your pick)" : ""}`}
              onClick={() => goTo(i)}
              style={{
                width: i === index ? 18 : 8, height: 8, padding: 0, border: "none", borderRadius: 4, cursor: "pointer",
                background: i === index ? "var(--aqua)" : picked ? "var(--ink)" : "var(--line)", transition: "width 0.2s",
              }}
            />
          );
        })}
      </div>
      <div className="muted" style={{ fontSize: 12, textAlign: "center", marginTop: 6 }}>Swipe or use the arrows to see more weeks</div>
    </div>
  );
}

function PracticeRow({ p, on, onSelect }: { p: Practice; on: boolean; onSelect: (id: string) => void }) {
  const full = p.spotsLeft === 0;
  return (
    <label
      style={{
        display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 12px", borderRadius: 10, cursor: full ? "default" : "pointer",
        border: `2px solid ${on ? "var(--aqua)" : "var(--line)"}`, opacity: full ? 0.5 : 1,
      }}
    >
      {/* Free promo practices are checkboxes (pick several); paid ones are radios. */}
      <input type={p.free ? "checkbox" : "radio"} name="practice" value={p.id} disabled={full} checked={on} onChange={() => onSelect(p.id)} style={{ marginTop: 4 }} />
      <span style={{ flex: 1 }}>
        <strong>{when(p.startAt, { weekday: "short", month: "short", day: "numeric" })}</strong> · {when(p.startAt, { hour: "numeric", minute: "2-digit" })}
        <br />
        <span className="muted" style={{ fontSize: 14 }}>
          {p.title}
          {p.location ? ` · 📍 ${p.location}` : ""}
          {p.meetTime ? ` · meet ${p.meetTime}` : ""}
        </span>
      </span>
      {p.free && (
        <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.6, color: "#fff", background: "var(--success)", borderRadius: 999, padding: "2px 8px", alignSelf: "center" }}>
          FREE
        </span>
      )}
      {typeof p.spotsLeft === "number" && (
        <span className="muted" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{full ? "Full" : `${p.spotsLeft} spot${p.spotsLeft === 1 ? "" : "s"} left`}</span>
      )}
    </label>
  );
}

/** The club's promo: name, dates and their message. */
function PromoBanner({ promo }: { promo: Promo }) {
  const fmt = (iso: string) => when(iso, { month: "short", day: "numeric" });
  const upcoming = new Date().toISOString() < promo.startAt;
  return (
    <section
      className="card"
      style={{ borderTop: "4px solid var(--success)", background: "linear-gradient(180deg, rgba(34,197,94,0.10), transparent 70%), var(--card)" }}
    >
      <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1.2, color: "var(--success)" }}>
        🎉 {upcoming ? "COMING UP" : "FREE TO TRY"} · {fmt(promo.startAt)} – {fmt(promo.endAt)}
      </div>
      <h2 style={{ margin: "4px 0 6px", fontSize: 20, fontWeight: 800 }}>{promo.title}</h2>
      <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>
        {promo.message || "Practices in these dates are free for new paddlers. Pick as many as you like below."}
      </p>
    </section>
  );
}

function Shell({ children, club, embedded = false }: { children: React.ReactNode; club?: PageData["club"]; embedded?: boolean }) {
  return (
    <main className="container" style={{ maxWidth: 620, paddingTop: embedded ? 12 : 32, paddingBottom: embedded ? 16 : 80 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 20 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {club?.logoUrl && <img src={club.logoUrl} alt="" style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover", border: "2px solid var(--line)" }} />}
        <div>
          <div className="muted" style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1.2 }}>DROP IN FOR A PRACTICE</div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800 }}>{club?.name ?? "Guest paddlers"}</h1>
        </div>
      </div>
      {children}
      {/* A small credit: clubs embed this on their own sites, and it's how
          visiting paddlers find out where the form came from. */}
      <p className="muted" style={{ fontSize: 12, textAlign: "center", margin: "24px 0 0" }}>
        Made with{" "}
        <a
          href="https://imuatrak.app/?utm_source=drop-in&utm_medium=referral"
          target={embedded ? "_blank" : undefined}
          rel="noopener"
          style={{ color: "inherit", fontWeight: 700 }}
        >
          ImuaTrak
        </a>
        , the free paddling club app
      </p>
    </main>
  );
}

const h2: React.CSSProperties = { margin: "0 0 10px", fontSize: 16, fontWeight: 800 };
const inp: React.CSSProperties = { width: "100%", padding: "11px 12px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)", fontSize: 16, fontFamily: "inherit" };

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { getUserClub, getClubEvents, getClubMembers, createClubEvent, updateClubEvent, bulkCreateClubEvents, deleteClubEvent, rsvpClubEvent } from "@/lib/firebase";
import type { ClubEvent, ClubMember, EventType, MemberRole, RsvpStatus } from "@/lib/clubTypes";
import { SignupSheet } from "@/components/SignupSheet";
import { subscribeRecentShares, type SharedSession } from "@/lib/sharedSessions";
import { formatDuration, formatKm, formatPace } from "@/lib/format";

const TYPE_COLOR: Record<EventType, string> = {
  practice: "var(--blue-bright)",
  race: "#ef4444",
  social: "#0d9488",
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DURATIONS = [30, 45, 60, 90, 120];

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function EventsPage() {
  const { user, loading } = useAuth();
  const [clubId, setClubId] = useState<string | null>(null);
  const [myRole, setMyRole] = useState<MemberRole | null>(null);
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [tab, setTab] = useState<"list" | "single" | "bulk">("list");
  const [editingEvent, setEditingEvent] = useState<ClubEvent | null>(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  // Shared paddles, grouped by the event they were recorded during.
  const [shared, setShared] = useState<SharedSession[]>([]);
  // Events whose sign-up sheet is expanded. Opened via ?event=… deep links too.
  const [sheetsOpen, setSheetsOpen] = useState<Set<string>>(new Set());
  const toggleSheet = (id: string) =>
    setSheetsOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("event");
    if (id) setSheetsOpen(new Set([id]));
  }, []);

  const canManage = myRole === "owner" || myRole === "admin" || myRole === "coach";
  const now = new Date().toISOString();
  const upcoming = useMemo(() => events.filter((e) => e.endAt >= now).sort((a, b) => a.startAt.localeCompare(b.startAt)), [events, now]);
  const past = useMemo(() => events.filter((e) => e.endAt < now).sort((a, b) => b.startAt.localeCompare(a.startAt)), [events, now]);

  useEffect(() => {
    if (!user) return;
    getUserClub(user.uid).then((ctx) => {
      if (!ctx) return;
      setClubId(ctx.club.id);
      setMyRole(ctx.role);
      getClubEvents(ctx.club.id).then(setEvents);
      getClubMembers(ctx.club.id).then(setMembers).catch(() => undefined);
    });
  }, [user]);

  useEffect(() => {
    if (!clubId) return;
    return subscribeRecentShares(clubId, 200, setShared);
  }, [clubId]);
  const paddlesByEvent = useMemo(() => {
    const m = new Map<string, SharedSession[]>();
    for (const p of shared) if (p.eventId) m.set(p.eventId, [...(m.get(p.eventId) ?? []), p]);
    for (const list of m.values()) list.sort((a, b) => (b.totals?.distanceMeters ?? 0) - (a.totals?.distanceMeters ?? 0));
    return m;
  }, [shared]);

  const reload = (id: string) => getClubEvents(id).then(setEvents);

  const handleDelete = async (id: string, title: string) => {
    if (!clubId || !confirm(`Delete "${title}"?`)) return;
    await deleteClubEvent(clubId, id);
    setEvents((prev) => prev.filter((e) => e.id !== id));
  };

  const handleRsvp = async (eventId: string, status: RsvpStatus) => {
    if (!clubId || !user) return;
    const current = events.find((e) => e.id === eventId)?.rsvps.find((r) => r.uid === user.uid)?.status;
    const next = current === status ? null : status;
    // Optimistic update
    setEvents((prev) =>
      prev.map((e) => {
        if (e.id !== eventId) return e;
        const rsvps = e.rsvps.filter((r) => r.uid !== user.uid);
        if (next !== null) rsvps.push({ uid: user.uid, status: next });
        return { ...e, rsvps };
      }),
    );
    await rsvpClubEvent(clubId, eventId, user.uid, next);
  };

  if (loading) return <div className="container"><p style={{ color: "var(--muted)" }}>Loading…</p></div>;

  const myName = members.find((m) => m.uid === user?.uid)?.displayName ?? user?.displayName ?? "A member";
  const renderSheet = (eventId: string) =>
    clubId && user ? (
      <>
        {(paddlesByEvent.get(eventId)?.length ?? 0) > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.2, color: "var(--muted)", marginBottom: 6 }}>
              PADDLES FROM THIS EVENT
            </div>
            {paddlesByEvent.get(eventId)!.map((p) => (
              <Link
                key={p.id}
                href={`/dashboard/club/paddles/${p.id}`}
                style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderTop: "1px solid var(--line)", color: "inherit", textDecoration: "none", fontSize: 14 }}
              >
                <span><strong>{p.name}</strong> <span className="muted">· {p.craftType}</span></span>
                <span className="muted" style={{ whiteSpace: "nowrap" }}>
                  {formatKm(p.totals?.distanceMeters ?? 0)} km · {formatDuration(p.totals?.durationSec ?? 0)} · {formatPace(p.totals?.avgPaceSecPerKm ?? 0)} →
                </span>
              </Link>
            ))}
          </div>
        )}
        <SignupSheet clubId={clubId} eventId={eventId} uid={user.uid} myName={myName} isStaff={canManage} members={members} />
      </>
    ) : null;
  const sheetProps = {
    sheetsOpen,
    onToggleSheet: toggleSheet,
    renderSheet,
    paddleCount: (eventId: string) => paddlesByEvent.get(eventId)?.length ?? 0,
  };

  return (
    <main className="container" style={{ paddingBottom: 80 }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <Link href="/dashboard/club" style={{ color: "var(--muted)", fontSize: 13, textDecoration: "none" }}>← Club Dashboard</Link>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginTop: 8 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800 }}>Events</h1>
          {canManage && (
            <div style={{ display: "flex", gap: 8 }}>
              <TabBtn active={tab === "list"} onClick={() => setTab("list")}>All events</TabBtn>
              <TabBtn active={tab === "single"} onClick={() => setTab("single")} accent>+ Single event</TabBtn>
              <TabBtn active={tab === "bulk"} onClick={() => setTab("bulk")} accent>⊞ Bulk schedule</TabBtn>
            </div>
          )}
        </div>
      </div>

      {/* Forms */}
      {tab === "single" && clubId && user && (
        <SingleEventForm
          clubId={clubId}
          uid={user.uid}
          onCreated={() => { reload(clubId); setTab("list"); }}
          onCancel={() => setTab("list")}
        />
      )}
      {tab === "bulk" && clubId && user && (
        <BulkScheduleForm
          clubId={clubId}
          uid={user.uid}
          onCreated={(n) => { reload(clubId); setTab("list"); alert(`Created ${n} events!`); }}
          onCancel={() => setTab("list")}
        />
      )}
      {editingEvent && clubId && (
        <EditEventForm
          clubId={clubId}
          event={editingEvent}
          onSaved={(updated) => {
            setEvents((prev) => prev.map((e) => e.id === updated.id ? updated : e));
            setEditingEvent(null);
          }}
          onCancel={() => setEditingEvent(null)}
        />
      )}

      {/* Event list */}
      {tab === "list" && (
        <>
          {upcoming.length > 0 && (
            <EventSection title="Upcoming" events={upcoming} canManage={canManage} onDelete={handleDelete} onEdit={setEditingEvent} uid={user?.uid} onRsvp={handleRsvp} {...sheetProps} />
          )}
          {past.length > 0 && (
            <EventSection title="Past" events={past} canManage={canManage} onDelete={handleDelete} onEdit={setEditingEvent} muted uid={user?.uid} onRsvp={handleRsvp} {...sheetProps} />
          )}
          {events.length === 0 && (
            <div className="card" style={{ textAlign: "center", padding: 56, color: "var(--muted)" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>📅</div>
              <p style={{ fontSize: 18, fontWeight: 700, color: "var(--ink)", margin: "0 0 6px" }}>No events yet</p>
              {canManage && <p style={{ margin: 0 }}>Use the buttons above to schedule your first event or bulk-schedule a full season.</p>}
            </div>
          )}
        </>
      )}
    </main>
  );
}

// ─── Event list section ───────────────────────────────────────────────────────

const RSVP_OPTIONS: { status: RsvpStatus; label: string; color: string }[] = [
  { status: "going", label: "Going", color: "#16a34a" },
  { status: "maybe", label: "Maybe", color: "#ca8a04" },
  { status: "not_going", label: "Can't go", color: "#dc2626" },
];

function EventSection({
  title, events, canManage, onDelete, onEdit, muted, uid, onRsvp, sheetsOpen, onToggleSheet, renderSheet, paddleCount,
}: {
  /** Shared paddles recorded during each event. */
  paddleCount: (eventId: string) => number;
  sheetsOpen: Set<string>;
  onToggleSheet: (eventId: string) => void;
  renderSheet: (eventId: string) => React.ReactNode;
  title: string; events: ClubEvent[]; canManage: boolean;
  onDelete: (id: string, title: string) => void;
  onEdit: (event: ClubEvent) => void;
  muted?: boolean;
  uid?: string; onRsvp: (eventId: string, status: RsvpStatus) => void;
}) {
  return (
    <section style={{ marginBottom: 32 }}>
      <h2 style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", color: "var(--muted)", margin: "0 0 10px" }}>{title}</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {events.map((e) => {
          const start = new Date(e.startAt);
          const goingCount = e.rsvps.filter((r) => r.status === "going").length;
          const myRsvp = uid ? e.rsvps.find((r) => r.uid === uid)?.status : undefined;
          return (
            <div key={e.id} className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ opacity: muted ? 0.7 : 1, display: "grid", gridTemplateColumns: "4px 1fr auto", gap: 0 }}>
              <div style={{ background: TYPE_COLOR[e.type] }} />
              <div style={{ padding: "14px 16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                  <span style={{ background: TYPE_COLOR[e.type], color: "#fff", fontSize: 10, fontWeight: 800, letterSpacing: 1, borderRadius: 4, padding: "2px 7px", textTransform: "uppercase" }}>{e.type}</span>
                  <span style={{ fontWeight: 700, fontSize: 15 }}>{e.title}</span>
                </div>
                <div style={{ fontSize: 13, color: "var(--muted)", display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
                  <span>
                    {start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                    {" · "}
                    {start.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                  </span>
                  {e.location?.name && <span>📍 {e.location.name}</span>}
                  {goingCount > 0 && <span>✓ {goingCount} going</span>}
                </div>
                {/* RSVP buttons */}
                {uid && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    {RSVP_OPTIONS.map(({ status, label, color }) => {
                      const active = myRsvp === status;
                      return (
                        <button
                          key={status}
                          onClick={() => onRsvp(e.id, status)}
                          style={{
                            fontSize: 12, padding: "4px 12px", borderRadius: 20, cursor: "pointer", fontWeight: 600,
                            border: `1px solid ${active ? color : "var(--line)"}`,
                            background: active ? `${color}22` : "transparent",
                            color: active ? color : "var(--muted)",
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                    {paddleCount(e.id) > 0 && (
                      <button
                        onClick={() => onToggleSheet(e.id)}
                        style={{
                          fontSize: 12, padding: "4px 12px", borderRadius: 20, cursor: "pointer", fontWeight: 700,
                          border: "1px solid var(--aqua)", background: "color-mix(in srgb, var(--aqua) 14%, transparent)",
                          color: "var(--aqua)", marginLeft: "auto",
                        }}
                      >
                        🛶 {paddleCount(e.id)} paddle{paddleCount(e.id) === 1 ? "" : "s"}
                      </button>
                    )}
                    <button
                      onClick={() => onToggleSheet(e.id)}
                      style={{
                        fontSize: 12, padding: "4px 12px", borderRadius: 20, cursor: "pointer", fontWeight: 600,
                        border: `1px solid ${sheetsOpen.has(e.id) ? "var(--aqua)" : "var(--line)"}`,
                        background: "transparent",
                        color: sheetsOpen.has(e.id) ? "var(--aqua)" : "var(--muted)",
                        marginLeft: paddleCount(e.id) > 0 ? 0 : "auto",
                      }}
                    >
                      📝 Sign-up sheet {sheetsOpen.has(e.id) ? "▴" : "▾"}
                    </button>
                  </div>
                )}
              </div>
              {canManage && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 16px" }}>
                  <button
                    onClick={() => onEdit(e)}
                    style={{ fontSize: 12, color: "var(--blue-bright)", background: "none", border: "1px solid var(--blue-bright)", borderRadius: 6, padding: "4px 10px", cursor: "pointer", whiteSpace: "nowrap" }}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => onDelete(e.id, e.title)}
                    style={{ fontSize: 12, color: "#ef4444", background: "none", border: "1px solid #ef4444", borderRadius: 6, padding: "4px 10px", cursor: "pointer", whiteSpace: "nowrap" }}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
            {sheetsOpen.has(e.id) && (
              <div style={{ borderTop: "1px solid var(--line)", padding: "14px 16px" }}>{renderSheet(e.id)}</div>
            )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ─── Single event form ────────────────────────────────────────────────────────

function SingleEventForm({ clubId, uid, onCreated, onCancel }: { clubId: string; uid: string; onCreated: () => void; onCancel: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [type, setType] = useState<EventType>("practice");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("07:00");
  const [durationMin, setDurationMin] = useState(90);
  const [location, setLocation] = useState("");
  const [meetTime, setMeetTime] = useState("");
  const [maxStr, setMaxStr] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!title || !date || !time) return;
    setSaving(true);
    const startAt = new Date(`${date}T${time}`).toISOString();
    const endAt = new Date(new Date(startAt).getTime() + durationMin * 60 * 1000).toISOString();
    await createClubEvent(clubId, uid, { title, type, description, startAt, endAt, location, meetTime });
    setSaving(false);
    onCreated();
  };

  return (
    <div className="card" style={{ marginBottom: 28, padding: "24px 28px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>New Event</h3>
        <button onClick={onCancel} style={ghostBtn}>Cancel</button>
      </div>
      <form onSubmit={handleSubmit} style={{ display: "grid", gap: 16 }}>
        {/* Type */}
        <FormRow label="Event type">
          <div style={{ display: "flex", gap: 8 }}>
            {(["practice", "race", "social"] as EventType[]).map((t) => (
              <TypePill key={t} type={t} active={type === t} onClick={() => setType(t)} />
            ))}
          </div>
        </FormRow>

        {/* Title */}
        <FormRow label="Title *">
          <input required placeholder="e.g. Morning Practice" value={title} onChange={(e) => setTitle(e.target.value)} style={inp} />
        </FormRow>

        {/* Date & Time */}
        <FormRow label="Date & time *">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <input required type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} style={inp} />
            <input required type="time" value={time} onChange={(e) => setTime(e.target.value)} style={inp} />
            <select value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))} style={inp}>
              {DURATIONS.map((d) => <option key={d} value={d}>{d >= 60 ? `${d / 60}h` : `${d}m`} duration</option>)}
            </select>
          </div>
        </FormRow>

        {/* Location & meet */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <FormRow label="Location">
            <input placeholder="e.g. Keehi Lagoon" value={location} onChange={(e) => setLocation(e.target.value)} style={inp} />
          </FormRow>
          <FormRow label="Meet time">
            <input placeholder="e.g. 6:45 AM" value={meetTime} onChange={(e) => setMeetTime(e.target.value)} style={inp} />
          </FormRow>
        </div>

        {/* Capacity */}
        <FormRow label="Max participants (optional)">
          <input type="number" min={1} placeholder="Unlimited" value={maxStr} onChange={(e) => setMaxStr(e.target.value)} style={{ ...inp, maxWidth: 180 }} />
        </FormRow>

        {/* Description */}
        <FormRow label="Description">
          <textarea placeholder="Additional details…" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} style={{ ...inp, resize: "vertical" }} />
        </FormRow>

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" onClick={onCancel} style={ghostBtn}>Cancel</button>
          <button type="submit" disabled={saving} style={primaryBtn}>{saving ? "Creating…" : "Create Event"}</button>
        </div>
      </form>
    </div>
  );
}

// ─── Bulk schedule form ───────────────────────────────────────────────────────

function BulkScheduleForm({ clubId, uid, onCreated, onCancel }: { clubId: string; uid: string; onCreated: (n: number) => void; onCancel: () => void }) {
  const [type, setType] = useState<EventType>("practice");
  const [title, setTitle] = useState("Morning Practice");
  const [location, setLocation] = useState("");
  const [selectedDays, setSelectedDays] = useState<Set<number>>(new Set([2, 4, 6]));
  const [dayTimes, setDayTimes] = useState<Map<number, string>>(() => new Map([2, 4, 6].map((d) => [d, "07:00"])));
  const [rangeStart, setRangeStart] = useState(new Date().toISOString().slice(0, 10));
  const [rangeEnd, setRangeEnd] = useState(() => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return d.toISOString().slice(0, 10); });
  const [durationMin, setDurationMin] = useState(90);
  const [saving, setSaving] = useState(false);

  const toggleDay = (dow: number) => {
    setSelectedDays((prev) => {
      const next = new Set(prev);
      if (next.has(dow)) { next.delete(dow); } else { next.add(dow); setDayTimes((m) => new Map(m).set(dow, "07:00")); }
      return next;
    });
  };

  const previewCount = useMemo(() => {
    if (!rangeStart || !rangeEnd) return 0;
    let count = 0;
    const cur = new Date(rangeStart + "T00:00:00");
    const end = new Date(rangeEnd + "T23:59:59");
    while (cur <= end) { if (selectedDays.has(cur.getDay())) count++; cur.setDate(cur.getDate() + 1); }
    return count;
  }, [selectedDays, rangeStart, rangeEnd]);

  const handleCreate = async () => {
    if (selectedDays.size === 0) { alert("Select at least one day"); return; }
    if (!title.trim()) { alert("Enter a title"); return; }
    if (!rangeStart || !rangeEnd) { alert("Set a date range"); return; }
    if (previewCount === 0) { alert("No dates match your selection"); return; }
    if (!confirm(`Create ${previewCount} events?`)) return;

    setSaving(true);
    const schedule = Array.from(selectedDays).map((dow) => {
      const t = dayTimes.get(dow) ?? "07:00";
      const [h, m] = t.split(":").map(Number);
      return { dayOfWeek: dow, startHour: h ?? 7, startMinute: m ?? 0 };
    });
    const count = await bulkCreateClubEvents(clubId, uid, {
      title: title.trim(), type, location: location.trim() || undefined,
      schedule, durationMinutes: durationMin,
      rangeStart: new Date(rangeStart + "T00:00:00"),
      rangeEnd: new Date(rangeEnd + "T23:59:59"),
    });
    setSaving(false);
    onCreated(count);
  };

  return (
    <div className="card" style={{ marginBottom: 28, padding: "24px 28px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Bulk Schedule</h3>
        <button onClick={onCancel} style={ghostBtn}>Cancel</button>
      </div>

      <div style={{ display: "grid", gap: 20 }}>
        {/* Type */}
        <FormRow label="Event type">
          <div style={{ display: "flex", gap: 8 }}>
            {(["practice", "race", "social"] as EventType[]).map((t) => (
              <TypePill key={t} type={t} active={type === t} onClick={() => setType(t)} />
            ))}
          </div>
        </FormRow>

        {/* Title + Location */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <FormRow label="Title *">
            <input placeholder="e.g. Morning Practice" value={title} onChange={(e) => setTitle(e.target.value)} style={inp} />
          </FormRow>
          <FormRow label="Location (optional)">
            <input placeholder="e.g. Keehi Lagoon" value={location} onChange={(e) => setLocation(e.target.value)} style={inp} />
          </FormRow>
        </div>

        {/* Days of week */}
        <FormRow label="Days of week">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {DAY_NAMES.map((name, dow) => (
              <button key={dow} type="button" onClick={() => toggleDay(dow)}
                style={{ padding: "6px 14px", borderRadius: 20, border: "1.5px solid", borderColor: selectedDays.has(dow) ? "var(--blue-bright)" : "var(--line)", background: selectedDays.has(dow) ? "var(--blue-bright)" : "transparent", color: selectedDays.has(dow) ? "#fff" : "var(--muted)", fontWeight: 700, cursor: "pointer", fontSize: 13 }}>
                {name}
              </button>
            ))}
          </div>
        </FormRow>

        {/* Per-day start times */}
        {selectedDays.size > 0 && (
          <FormRow label="Start time per day">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 8 }}>
              {Array.from(selectedDays).sort().map((dow) => (
                <div key={dow} style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--bg-soft, var(--bg))", borderRadius: 8, padding: "8px 12px" }}>
                  <span style={{ fontWeight: 700, fontSize: 13, minWidth: 32, color: "var(--ink)" }}>{DAY_NAMES[dow]}</span>
                  <input type="time" value={dayTimes.get(dow) ?? "07:00"} onChange={(e) => setDayTimes((m) => new Map(m).set(dow, e.target.value))} style={{ ...inp, flex: 1, padding: "4px 8px", fontSize: 13 }} />
                </div>
              ))}
            </div>
          </FormRow>
        )}

        {/* Duration */}
        <FormRow label="Duration">
          <div style={{ display: "flex", gap: 8 }}>
            {DURATIONS.map((d) => (
              <button key={d} type="button" onClick={() => setDurationMin(d)}
                style={{ padding: "6px 14px", borderRadius: 20, border: "1.5px solid", borderColor: durationMin === d ? "var(--blue-bright)" : "var(--line)", background: durationMin === d ? "var(--blue-bright)" : "transparent", color: durationMin === d ? "#fff" : "var(--muted)", fontWeight: 700, cursor: "pointer", fontSize: 13 }}>
                {d >= 60 ? `${d / 60}h` : `${d}m`}
              </button>
            ))}
          </div>
        </FormRow>

        {/* Date range */}
        <FormRow label="Date range">
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 8, alignItems: "center" }}>
            <input type="date" value={rangeStart} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setRangeStart(e.target.value)} style={inp} />
            <span style={{ color: "var(--muted)", fontWeight: 700, textAlign: "center" }}>→</span>
            <input type="date" value={rangeEnd} min={rangeStart} onChange={(e) => setRangeEnd(e.target.value)} style={inp} />
          </div>
        </FormRow>

        {/* Preview + Create */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, borderTop: "1px solid var(--line)", paddingTop: 20 }}>
          <div>
            <span style={{ fontSize: 36, fontWeight: 800, color: previewCount > 0 ? "var(--blue-bright)" : "var(--muted)" }}>{previewCount}</span>
            <span style={{ fontSize: 14, color: "var(--muted)", marginLeft: 8, fontWeight: 600 }}>events will be created</span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={onCancel} style={ghostBtn}>Cancel</button>
            <button type="button" onClick={handleCreate} disabled={saving || previewCount === 0} style={{ ...primaryBtn, opacity: previewCount === 0 ? 0.5 : 1 }}>
              {saving ? "Creating…" : `Create ${previewCount} Event${previewCount !== 1 ? "s" : ""}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Edit event form ──────────────────────────────────────────────────────────

function EditEventForm({ clubId, event, onSaved, onCancel }: {
  clubId: string; event: ClubEvent;
  onSaved: (updated: ClubEvent) => void; onCancel: () => void;
}) {
  const [type, setType] = useState<EventType>(event.type);
  const [title, setTitle] = useState(event.title);
  const startD = new Date(event.startAt);
  const [date, setDate] = useState(startD.toISOString().slice(0, 10));
  const [time, setTime] = useState(startD.toTimeString().slice(0, 5));
  const endD = new Date(event.endAt);
  const durationMs = endD.getTime() - startD.getTime();
  const [durationMin, setDurationMin] = useState(Math.round(durationMs / 60000));
  const [location, setLocation] = useState(event.location?.name ?? "");
  const [meetTime, setMeetTime] = useState(event.meetTime ?? "");
  const [description, setDescription] = useState(event.description ?? "");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!title || !date || !time) return;
    setSaving(true);
    const startAt = new Date(`${date}T${time}`).toISOString();
    const endAt = new Date(new Date(startAt).getTime() + durationMin * 60000).toISOString();
    const updates = {
      type, title,
      startAt, endAt,
      ...(description ? { description } : {}),
      ...(location ? { location: { name: location } } : {}),
      ...(meetTime ? { meetTime } : {}),
    };
    await updateClubEvent(clubId, event.id, updates);
    setSaving(false);
    onSaved({ ...event, ...updates });
  };

  return (
    <div className="card" style={{ marginBottom: 28, padding: "24px 28px", border: "2px solid var(--blue-bright)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Edit Event</h3>
        <button onClick={onCancel} style={ghostBtn}>Cancel</button>
      </div>
      <form onSubmit={handleSubmit} style={{ display: "grid", gap: 16 }}>
        <FormRow label="Event type">
          <div style={{ display: "flex", gap: 8 }}>
            {(["practice", "race", "social"] as EventType[]).map((t) => (
              <TypePill key={t} type={t} active={type === t} onClick={() => setType(t)} />
            ))}
          </div>
        </FormRow>
        <FormRow label="Title *">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} style={inp} />
        </FormRow>
        <FormRow label="Date & time *">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inp} />
            <input required type="time" value={time} onChange={(e) => setTime(e.target.value)} style={inp} />
            <select value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))} style={inp}>
              {DURATIONS.map((d) => <option key={d} value={d}>{d >= 60 ? `${d / 60}h` : `${d}m`} duration</option>)}
            </select>
          </div>
        </FormRow>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <FormRow label="Location">
            <input value={location} onChange={(e) => setLocation(e.target.value)} style={inp} />
          </FormRow>
          <FormRow label="Meet time">
            <input value={meetTime} onChange={(e) => setMeetTime(e.target.value)} style={inp} />
          </FormRow>
        </div>
        <FormRow label="Description">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} style={{ ...inp, resize: "vertical" }} />
        </FormRow>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" onClick={onCancel} style={ghostBtn}>Cancel</button>
          <button type="submit" disabled={saving} style={primaryBtn}>{saving ? "Saving…" : "Save changes"}</button>
        </div>
      </form>
    </div>
  );
}

// ─── Shared UI pieces ─────────────────────────────────────────────────────────

function FormRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: "var(--muted)" }}>{label}</label>
      {children}
    </div>
  );
}

function TypePill({ type, active, onClick }: { type: EventType; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      style={{ flex: 1, padding: "8px 16px", borderRadius: 8, border: "1.5px solid", borderColor: active ? TYPE_COLOR[type] : "var(--line)", background: active ? TYPE_COLOR[type] : "transparent", color: active ? "#fff" : "var(--muted)", fontWeight: 700, cursor: "pointer", fontSize: 13, textTransform: "capitalize" }}>
      {type}
    </button>
  );
}

function TabBtn({ children, active, onClick, accent }: { children: React.ReactNode; active: boolean; onClick: () => void; accent?: boolean }) {
  return (
    <button onClick={onClick}
      style={{ fontSize: 13, padding: "8px 16px", borderRadius: 8, border: "1px solid", borderColor: active ? (accent ? "var(--blue-bright)" : "var(--line)") : "var(--line)", background: active ? (accent ? "var(--blue-bright)" : "var(--card)") : "transparent", color: active ? (accent ? "#fff" : "var(--ink)") : "var(--muted)", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
      {children}
    </button>
  );
}

const inp: React.CSSProperties = { padding: "10px 12px", borderRadius: 8, border: "1px solid var(--line)", fontSize: 14, background: "var(--bg)", color: "var(--ink)", width: "100%", boxSizing: "border-box" };
const primaryBtn: React.CSSProperties = { background: "var(--blue-bright)", color: "#fff", border: "none", borderRadius: 10, padding: "10px 22px", fontWeight: 700, cursor: "pointer", fontSize: 14 };
const ghostBtn: React.CSSProperties = { background: "transparent", color: "var(--muted)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 18px", fontWeight: 600, cursor: "pointer", fontSize: 13 };

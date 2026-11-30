"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { getUserClub } from "@/lib/firebase";
import type { MemberRole } from "@/lib/clubTypes";
import { formatDate, formatDuration, formatKm, formatPace, formatSpeed, formatTime } from "@/lib/format";
import { subscribeShare, unshareSession, type SharedSession } from "@/lib/sharedSessions";
import SessionMap from "@/components/SessionMap";

/** A teammate's paddle, shared with the club. */
export default function SharedPaddlePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [ctx, setCtx] = useState<{ clubId: string; role: MemberRole } | null | "none">(null);
  const [paddle, setPaddle] = useState<SharedSession | null | undefined>(undefined);

  useEffect(() => {
    if (!user) return;
    getUserClub(user.uid).then((r) => setCtx(r ? { clubId: r.club.id, role: r.role } : "none"));
  }, [user]);

  const clubId = ctx && ctx !== "none" ? ctx.clubId : null;
  useEffect(() => {
    if (!clubId || !id) return;
    return subscribeShare(clubId, id, setPaddle);
  }, [clubId, id]);

  if (loading || ctx === null || (clubId && paddle === undefined)) return <Shell><p className="muted">Loading…</p></Shell>;
  if (!user) return <Shell><p>Please <Link href="/login" style={{ color: "var(--blue-bright)" }}>sign in</Link>.</p></Shell>;
  if (ctx === "none" || !paddle) return <Shell><p className="muted">This paddle isn&apos;t shared any more.</p></Shell>;

  const t = paddle.totals;
  const mine = paddle.uid === user.uid;
  const isStaff = ctx.role === "owner" || ctx.role === "admin" || ctx.role === "coach";
  const points = (paddle.track ?? []).map((p) => [p.lat, p.lon] as [number, number]);

  const remove = async () => {
    const msg = mine
      ? "Stop sharing this paddle? It stays in your own history."
      : `Remove ${paddle.name}'s paddle from the club? It stays in their own history.`;
    if (!confirm(msg)) return;
    try {
      await unshareSession(ctx.clubId, paddle.id);
      router.replace("/dashboard/club/paddles");
    } catch {
      alert("Couldn't remove it. Please try again.");
    }
  };

  return (
    <Shell>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap", marginBottom: 20 }}>
        <div>
          <p style={{ margin: "0 0 4px", fontSize: 12, fontWeight: 600, letterSpacing: 1.5, textTransform: "uppercase", color: "var(--muted)" }}>
            {formatDate(paddle.startedAt)} · {formatTime(paddle.startedAt)}
          </p>
          <h1 style={{ fontSize: 32, margin: "0 0 4px", fontWeight: 800 }}>{paddle.name} · {paddle.craftType}</h1>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: 16 }}>
            {formatKm(t?.distanceMeters ?? 0)} km · {formatDuration(t?.durationSec ?? 0)} · {formatPace(t?.avgPaceSecPerKm ?? 0)}
          </p>
          {paddle.eventTitle && paddle.eventId && (
            <Link href={`/dashboard/club/events?event=${paddle.eventId}`} style={{ display: "inline-block", marginTop: 8, fontSize: 13, fontWeight: 700, color: "var(--blue-bright)" }}>
              📅 {paddle.eventTitle}
            </Link>
          )}
        </div>
        {(mine || isStaff) && (
          <button onClick={() => void remove()} style={{ fontSize: 13, padding: "6px 14px", borderRadius: 8, border: "1px solid rgba(239,68,68,0.4)", background: "rgba(239,68,68,0.08)", color: "#ef4444", cursor: "pointer", fontWeight: 600 }}>
            {mine ? "Stop sharing" : "Remove from club"}
          </button>
        )}
      </div>

      <div style={{ height: 420, borderRadius: 16, overflow: "hidden", border: "1px solid var(--line)", marginBottom: 20 }}>
        {points.length >= 2 ? (
          <SessionMap points={points} />
        ) : (
          <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)" }}>No GPS route</div>
        )}
      </div>

      <section style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", marginBottom: 20 }}>
        <Stat label="Distance" value={`${formatKm(t?.distanceMeters ?? 0)} km`} />
        <Stat label="Duration" value={formatDuration(t?.durationSec ?? 0)} />
        <Stat label="Avg pace" value={formatPace(t?.avgPaceSecPerKm ?? 0)} />
        <Stat label="Strokes" value={`${t?.strokeCount ?? 0}`} sub={`${Math.round(t?.avgStrokeRate ?? 0)} spm`} />
        <Stat label="Top speed" value={formatSpeed(t?.maxSpeedMps ?? 0)} />
        {paddle.hr?.avg > 0 && <Stat label="Avg heart rate" value={`${paddle.hr.avg} bpm`} sub={paddle.hr.max ? `max ${paddle.hr.max}` : undefined} />}
      </section>

      {paddle.splits?.length > 0 && (
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ color: "var(--muted)", textAlign: "left" }}>
                <th style={th}>Split</th><th style={th}>Distance</th><th style={th}>Time</th><th style={th}>Pace</th><th style={th}>Rate</th>
              </tr>
            </thead>
            <tbody>
              {paddle.splits.map((sp) => (
                <tr key={sp.index} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={td}>{sp.index + 1}</td>
                  <td style={td}>{formatKm(sp.distanceM)} km</td>
                  <td style={td}>{formatDuration(sp.durationSec)}</td>
                  <td style={td}>{sp.avgSpeedMps > 0 ? formatPace(1000 / sp.avgSpeedMps) : "—"}</td>
                  <td style={td}>{Math.round(sp.avgStrokeRate)} spm</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="container" style={{ paddingBottom: 80 }}>
      <Link href="/dashboard/club/paddles" style={{ color: "var(--muted)", fontSize: 13, textDecoration: "none" }}>← Club paddles</Link>
      <div style={{ height: 12 }} />
      {children}
    </main>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card" style={{ padding: "14px 16px" }}>
      <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: 1 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{value}</div>
      {sub && <div className="muted" style={{ fontSize: 12 }}>{sub}</div>}
    </div>
  );
}

const th: React.CSSProperties = { padding: "10px 14px", fontWeight: 600, fontSize: 12, textTransform: "uppercase", letterSpacing: 1 };
const td: React.CSSProperties = { padding: "10px 14px" };

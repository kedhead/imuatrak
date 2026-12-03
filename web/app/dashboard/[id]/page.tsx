"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { deleteUserSession, getClubMembers, getSessionGpxUrl, getUserClub, getUserSession, setSessionPublic } from "@/lib/firebase";
import { findEventFor, getShare, shareSession, unshareSession, type EventWindow } from "@/lib/sharedSessions";
import {
  formatDate,
  formatTime,
  formatDuration,
  formatKm,
  formatPace,
  formatSpeed,
} from "@/lib/format";
import type { DashboardSession } from "@/lib/types";
import SessionMap from "@/components/SessionMap";
import SpeedChart from "@/components/SpeedChart";
import ElevChart from "@/components/ElevChart";
import HrZones from "@/components/HrZones";

const BASE_URL = "https://imuatrak.app";

export default function DashboardSessionPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [session, setSession] = useState<DashboardSession | null>(null);
  const [fetching, setFetching] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [downloadingGpx, setDownloadingGpx] = useState(false);
  // Share with the club: teammates see the route and stats.
  const [club, setClub] = useState<{ id: string; name: string } | null>(null);
  const [me, setMe] = useState<{ name: string; avatarUrl?: string } | null>(null);
  const [clubShared, setClubShared] = useState(false);
  const [clubEvent, setClubEvent] = useState<EventWindow | undefined>();
  const [togglingClub, setTogglingClub] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (!user || !id) return;
    getUserSession(user.uid, id)
      .then(setSession)
      .finally(() => setFetching(false));
  }, [user, id]);

  useEffect(() => {
    if (!user || !session) return;
    let cancelled = false;
    void getUserClub(user.uid).then(async (r) => {
      if (!r || cancelled) return;
      setClub({ id: r.club.id, name: r.club.name });
      const [members, shared, ev] = await Promise.all([
        getClubMembers(r.club.id).catch(() => []),
        getShare(r.club.id, session.id).catch(() => null),
        findEventFor(r.club.id, session).catch(() => undefined),
      ]);
      if (cancelled) return;
      const m = members.find((x) => x.uid === user.uid);
      setMe({ name: m?.displayName ?? user.displayName ?? "Paddler", avatarUrl: m?.avatarUrl });
      setClubShared(!!shared);
      setClubEvent(ev);
    });
    return () => {
      cancelled = true;
    };
  }, [user, session]);

  const handleClubToggle = async () => {
    if (!user || !session || !club || !me || togglingClub) return;
    const next = !clubShared;
    setTogglingClub(true);
    try {
      if (next) await shareSession(club.id, session, { uid: user.uid, ...me }, clubEvent);
      else await unshareSession(club.id, session.id);
      setClubShared(next);
    } catch {
      alert("Couldn't update club sharing. Please try again.");
    } finally {
      setTogglingClub(false);
    }
  };

  const handleToggle = async () => {
    if (!user || !session || toggling) return;
    const next = !session.isPublic;
    setToggling(true);
    setSession((s) => s && { ...s, isPublic: next });
    try {
      await setSessionPublic(user.uid, session, next);
    } catch {
      setSession((s) => s && { ...s, isPublic: !next });
    } finally {
      setToggling(false);
    }
  };

  const handleCopy = async () => {
    if (!session) return;
    await navigator.clipboard.writeText(`${BASE_URL}/s/${session.id}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const handleDownloadGpx = async () => {
    if (!session?.trackStoragePath) return;
    setDownloadingGpx(true);
    try {
      const url = await getSessionGpxUrl(session.trackStoragePath);
      const a = document.createElement("a");
      a.href = url;
      a.download = `imuatrak-${session.id}.gpx`;
      a.click();
    } catch {
      alert("Could not get download link. The file may not have uploaded yet.");
    } finally {
      setDownloadingGpx(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !session || deleting) return;
    if (!confirm("Delete this session permanently? This cannot be undone.")) return;
    setDeleting(true);
    try {
      await deleteUserSession(user.uid, session);
      router.replace("/dashboard");
    } catch {
      setDeleting(false);
      alert("Failed to delete session. Please try again.");
    }
  };

  if (loading || !user) return null;

  if (fetching) {
    return (
      <main className="container">
        <div style={{ color: "var(--muted)", padding: "80px 0", textAlign: "center" }}>
          Loading…
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="container">
        <p style={{ color: "var(--muted)" }}>Session not found.</p>
        <Link href="/dashboard" style={{ color: "var(--blue-bright)" }}>
          ← Back to dashboard
        </Link>
      </main>
    );
  }

  const points = session.trackSummary.map((p) => [p.lat, p.lon] as [number, number]);

  return (
    <main className="container">
      {/* Back link + delete */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <Link href="/dashboard" style={{ color: "var(--muted)", fontSize: 14, textDecoration: "none" }}>
          ← My Sessions
        </Link>
        <button
          onClick={() => void handleDelete()}
          disabled={deleting}
          style={{
            fontSize: 13, padding: "6px 14px", borderRadius: 8, border: "1px solid rgba(239,68,68,0.4)",
            background: "rgba(239,68,68,0.08)", color: "#ef4444", cursor: deleting ? "default" : "pointer",
            opacity: deleting ? 0.6 : 1, fontWeight: 600,
          }}
        >
          {deleting ? "Deleting…" : "Delete session"}
        </button>
      </div>

      {/* Title row */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div>
          <p style={{ margin: "0 0 4px", fontSize: 12, fontWeight: 600, letterSpacing: 1.5, textTransform: "uppercase", color: "var(--muted)" }}>
            {formatDate(session.startedAt)} · {formatTime(session.startedAt)}
          </p>
          <h1 style={{ fontSize: 36, margin: "0 0 4px", fontWeight: 800 }}>{session.craftType}</h1>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: 16 }}>
            {formatKm(session.totals.distanceMeters)} km &nbsp;·&nbsp;
            {formatDuration(session.totals.durationSec)} &nbsp;·&nbsp;
            {formatPace(session.totals.avgPaceSecPerKm)}
          </p>
        </div>

        {/* Sharing controls + GPX download */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {club && (
            <button
              onClick={() => void handleClubToggle()}
              disabled={togglingClub || !me}
              title={clubEvent ? `From ${clubEvent.title}` : undefined}
              style={{
                fontSize: 13,
                padding: "8px 16px",
                borderRadius: 10,
                border: `1px solid ${clubShared ? "var(--aqua)" : clubEvent ? "var(--aqua)" : "var(--line)"}`,
                background: clubShared ? "color-mix(in srgb, var(--aqua) 18%, transparent)" : "transparent",
                color: clubShared ? "var(--aqua)" : "var(--ink)",
                cursor: togglingClub ? "default" : "pointer",
                opacity: togglingClub ? 0.6 : 1,
                fontWeight: 700,
              }}
            >
              {clubShared ? `🛶 Shared with ${club.name}` : `🛶 Share with ${club.name}`}
            </button>
          )}
          {club && clubShared && (
            <Link href={`/dashboard/club/paddles/${session.id}`} style={{ fontSize: 13, color: "var(--blue-bright)", fontWeight: 700 }}>
              View in club →
            </Link>
          )}
          <button
            onClick={handleToggle}
            disabled={toggling}
            style={{
              fontSize: 13,
              padding: "8px 16px",
              borderRadius: 10,
              border: "1px solid var(--line)",
              background: session.isPublic ? "rgba(59,130,246,0.15)" : "transparent",
              color: session.isPublic ? "var(--blue-bright)" : "var(--muted)",
              cursor: toggling ? "default" : "pointer",
              opacity: toggling ? 0.6 : 1,
              fontWeight: 600,
            }}
          >
            {session.isPublic ? "Public" : "Private"}
          </button>
          {session.isPublic && (
            <>
              <button
                onClick={handleCopy}
                style={{
                  fontSize: 13,
                  padding: "8px 16px",
                  borderRadius: 10,
                  border: "1px solid var(--line)",
                  background: "transparent",
                  color: copied ? "var(--success)" : "var(--muted)",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                {copied ? "Copied!" : "Copy link"}
              </button>
              <Link
                href={`/s/${session.id}`}
                target="_blank"
                className="btn"
                style={{ fontSize: 13, padding: "8px 16px" }}
              >
                Public page ↗
              </Link>
            </>
          )}
          {session.trackStoragePath && (
            <button
              onClick={() => void handleDownloadGpx()}
              disabled={downloadingGpx}
              style={{
                fontSize: 13, padding: "8px 16px", borderRadius: 10,
                border: "1px solid var(--line)", background: "transparent",
                color: "var(--muted)", cursor: downloadingGpx ? "default" : "pointer",
                opacity: downloadingGpx ? 0.6 : 1, fontWeight: 600,
              }}
            >
              {downloadingGpx ? "Preparing…" : "↓ GPX"}
            </button>
          )}
        </div>
      </div>

      {club && clubEvent && !clubShared && (
        <div className="card" style={{ marginBottom: 16, borderLeft: "4px solid var(--aqua)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span>
            This was during <strong>{clubEvent.title}</strong> ({formatDate(clubEvent.startAt)}). Share it so the crew can see it on the practice.
          </span>
          <button className="btn" style={{ fontSize: 13, padding: "8px 16px" }} onClick={() => void handleClubToggle()} disabled={togglingClub || !me}>
            Share with {club.name}
          </button>
        </div>
      )}

      {/* Map */}
      <div
        style={{
          height: 420,
          borderRadius: 16,
          overflow: "hidden",
          border: "1px solid var(--line)",
          marginBottom: 20,
        }}
      >
        {points.length >= 2 ? (
          <SessionMap points={points} />
        ) : (
          <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)" }}>
            No GPS track recorded
          </div>
        )}
      </div>

      {/* Stats */}
      <section
        style={{
          display: "grid",
          gap: 10,
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          marginBottom: 8,
        }}
      >
        <Stat label="Distance" value={`${formatKm(session.totals.distanceMeters)} km`} />
        <Stat label="Duration" value={formatDuration(session.totals.durationSec)} />
        <Stat label="Avg pace" value={formatPace(session.totals.avgPaceSecPerKm)} />
        <Stat
          label="Strokes"
          value={`${session.totals.strokeCount}`}
          sub={`avg ${Math.round(session.totals.avgStrokeRate)} spm`}
        />
        <Stat
          label="Avg HR"
          value={session.hr.avg > 0 ? `${session.hr.avg} bpm` : "—"}
          sub={session.hr.max > 0 ? `max ${session.hr.max}` : undefined}
        />
        <Stat label="Max speed" value={formatSpeed(session.totals.maxSpeedMps)} />
        <Stat
          label="Moving time"
          value={formatDuration(session.totals.movingDurationSec || session.totals.durationSec)}
        />
        <Stat
          label="Calories"
          value={session.totals.calories > 0 ? `${Math.round(session.totals.calories)} kcal` : "—"}
          sub={session.totals.calories === 0 ? "Set weight in Settings" : undefined}
        />
      </section>

      {/* Speed chart */}
      {session.trackSummary.length >= 2 && (
        <section className="chart-section">
          <h2 className="chart-label">Speed</h2>
          <SpeedChart points={session.trackSummary} />
        </section>
      )}

      {/* Elevation chart */}
      {session.trackSummary.length >= 2 && (
        <section className="chart-section">
          <h2 className="chart-label">Elevation</h2>
          <ElevChart points={session.trackSummary} />
        </section>
      )}

      {/* Weather */}
      {session.weather && (
        <section className="chart-section">
          <h2 className="chart-label">Conditions</h2>
          <div
            className="card"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap: 10,
              padding: "16px 20px",
            }}
          >
            <Stat
              label={session.weather.end ? "Wind (start)" : "Wind"}
              value={`${Math.round(session.weather.start.windMps * 1.944)} kts`}
              sub={`${session.weather.start.windDeg}°`}
            />
            <Stat label={session.weather.end ? "Temp (start)" : "Temperature"} value={`${Math.round(session.weather.start.airTempC)}°C`} />
            {session.weather.start.conditions && (
              <Stat label="Conditions" value={session.weather.start.conditions} />
            )}
            <Stat label="Gusts" value={`${Math.round(session.weather.start.gustMps * 1.944)} kts`} />
            {session.weather.end && (
              <>
                <Stat
                  label="Wind (end)"
                  value={`${Math.round(session.weather.end.windMps * 1.944)} kts`}
                  sub={`${session.weather.end.windDeg}°`}
                />
                <Stat label="Temp (end)" value={`${Math.round(session.weather.end.airTempC)}°C`} />
              </>
            )}
          </div>
        </section>
      )}

      {/* HR zones */}
      <HrZones hr={session.hr} />

      {/* Splits */}
      {session.splits.length > 0 && (
        <section className="chart-section">
          <h2 className="chart-label">Splits</h2>
          <div className="card" style={{ padding: 0, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ color: "var(--muted)", textAlign: "left" }}>
                  <th style={th}>#</th>
                  <th style={th}>Time</th>
                  <th style={th}>Pace</th>
                  <th style={th}>Stroke rate</th>
                  <th style={th}>HR</th>
                </tr>
              </thead>
              <tbody>
                {session.splits.map((sp) => (
                  <tr key={sp.index} style={{ borderTop: "1px solid var(--line)" }}>
                    <td style={td}>{sp.index + 1}</td>
                    <td style={td}>{formatDuration(sp.durationSec)}</td>
                    <td style={td}>{formatPace(sp.durationSec / (sp.distanceM / 1000))}</td>
                    <td style={td}>{Math.round(sp.avgStrokeRate)} spm</td>
                    <td style={td}>{sp.avgHr > 0 ? `${Math.round(sp.avgHr)} bpm` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card">
      <div style={{ color: "var(--muted)", fontSize: 11, textTransform: "uppercase", letterSpacing: 1, fontWeight: 600 }}>
        {label}
      </div>
      <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

const th: React.CSSProperties = { padding: "12px 16px", fontWeight: 600, fontSize: 12, textTransform: "uppercase", letterSpacing: 1 };
const td: React.CSSProperties = { padding: "12px 16px" };

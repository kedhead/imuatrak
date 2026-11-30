"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { getUserClub } from "@/lib/firebase";
import { formatDuration, formatKm, formatPace } from "@/lib/format";
import { subscribeRecentShares, type SharedSession } from "@/lib/sharedSessions";

/** Paddles teammates recorded and shared with the club, newest first. */
export default function ClubPaddlesPage() {
  const { user, loading } = useAuth();
  const [clubId, setClubId] = useState<string | null | "none">(null);
  const [paddles, setPaddles] = useState<SharedSession[] | null>(null);

  useEffect(() => {
    if (!user) return;
    getUserClub(user.uid).then((r) => setClubId(r ? r.club.id : "none"));
  }, [user]);
  useEffect(() => {
    if (!clubId || clubId === "none") return;
    return subscribeRecentShares(clubId, 50, setPaddles);
  }, [clubId]);

  return (
    <main className="container" style={{ paddingBottom: 80 }}>
      <Link href="/dashboard/club" style={{ color: "var(--muted)", fontSize: 13, textDecoration: "none" }}>← Club Dashboard</Link>
      <h1 style={{ margin: "8px 0 6px", fontSize: 28, fontWeight: 800 }}>Club paddles</h1>
      <p className="muted" style={{ margin: "0 0 20px" }}>
        Paddles teammates recorded in ImuaTrak and shared with the club. To share yours, open it under My Sessions and click
        “Share with club”.
      </p>
      {loading || clubId === null || (clubId !== "none" && paddles === null) ? (
        <p className="muted">Loading…</p>
      ) : !user ? (
        <p>Please <Link href="/login" style={{ color: "var(--blue-bright)" }}>sign in</Link>.</p>
      ) : clubId === "none" ? (
        <p className="muted">Join a club in the app first.</p>
      ) : paddles!.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: 28 }}>
          <div style={{ fontSize: 40 }}>🛶</div>
          <p className="muted" style={{ margin: "8px 0 0" }}>Nobody has shared a paddle yet.</p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <tbody>
              {paddles!.map((p) => (
                <tr key={p.id} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={td}>
                    <Link href={`/dashboard/club/paddles/${p.id}`} style={{ color: "inherit", textDecoration: "none" }}>
                      <div style={{ fontWeight: 700 }}>{p.name} <span className="muted" style={{ fontWeight: 500 }}>· {p.craftType}</span></div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {p.eventTitle ? `${p.eventTitle} · ` : ""}
                        {new Date(p.startedAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                      </div>
                    </Link>
                  </td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{formatKm(p.totals?.distanceMeters ?? 0)} km</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{formatDuration(p.totals?.durationSec ?? 0)}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{formatPace(p.totals?.avgPaceSecPerKm ?? 0)}</td>
                  <td style={{ ...td, textAlign: "right" }}>
                    <Link href={`/dashboard/club/paddles/${p.id}`} style={{ color: "var(--blue-bright)", fontWeight: 700, fontSize: 13 }}>View →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

const td: React.CSSProperties = { padding: "12px 16px", verticalAlign: "middle" };

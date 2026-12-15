import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { BoatAssignment, SeatAssignment } from "@/models/club";
import {
  autoFillOptions,
  balanceText,
  specFor,
  type LineupOption,
  type Paddler,
  type WeightUnit,
} from "@/models/lineup";
import { getClubWeights } from "@/services/lineupService";
import { Button } from "../Button";
import { GradientCard } from "../GradientCard";
import { colors, radii, spacing, type } from "../theme";

/**
 * Up to three balanced lineups for one dragon boat, to pick from. Pinned
 * seats, the drummer and the steer stay where the coach put them.
 */
export function AutoFillSheet({
  visible,
  clubId,
  boat,
  pool,
  nameOf,
  onClose,
  onApply,
}: {
  visible: boolean;
  clubId: string;
  boat: BoatAssignment | null;
  /** Who's going (and not seated in another boat), in RSVP order. kg is filled in here. */
  pool: Omit<Paddler, "kg">[];
  nameOf: (seat: SeatAssignment) => string | null;
  onClose: () => void;
  onApply: (boat: BoatAssignment) => void;
}) {
  const [weights, setWeights] = useState<{ kg: Map<string, number>; unit: WeightUnit } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    getClubWeights(clubId)
      .then((w) => {
        setError(null);
        setWeights(w);
      })
      .catch(() => {
        setError("Couldn't load paddler weights, so balancing uses headcount only.");
        setWeights({ kg: new Map(), unit: "lb" });
      });
  }, [visible, clubId]);

  const options: LineupOption[] = useMemo(() => {
    if (!visible || !boat || !weights) return [];
    const kgOfUid = (uid: string | null | undefined) => (uid ? (weights.kg.get(uid) ?? null) : null);
    const paddlers: Paddler[] = pool.map((p) => ({ ...p, kg: "uid" in p.occupant ? kgOfUid(p.occupant.uid) : null }));
    return autoFillOptions(boat, paddlers, (s) => kgOfUid(s.uid));
  }, [visible, boat, pool, weights]);

  const spec = boat ? specFor(boat) : null;
  const unit = weights?.unit ?? "lb";

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.head}>
          <View style={styles.flex}>
            <Text style={styles.title}>✨ Auto-fill {boat?.boatName ?? ""}</Text>
            <Text style={styles.sub}>
              Seats who&apos;s going, on their preferred side, balanced left/right and bow/stern. 📌 Pinned seats, the
              drummer and the steer stay put.
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={colors.muted} />
          </Pressable>
        </View>

        {!weights ? (
          <ActivityIndicator color={colors.ocean} style={{ marginTop: spacing.xl }} />
        ) : (
          <ScrollView contentContainerStyle={styles.body}>
            {!!error && <Text style={styles.warn}>{error}</Text>}
            {options.length === 0 ? (
              <Text style={styles.muted}>
                {pool.length === 0
                  ? "Nobody's free to seat: everyone going is already in a pinned seat or another boat."
                  : "Couldn't build a lineup for this boat."}
              </Text>
            ) : (
              options.map((o, i) => {
                const text = balanceText(o.balance, unit);
                const rows = spec ? Math.ceil(spec.paddlerSeats / 2) : 0;
                const short = (s: SeatAssignment | undefined) => {
                  const n = s ? nameOf(s) : null;
                  return n ? n.split(" ")[0] : "—";
                };
                return (
                  <GradientCard key={i} padded style={styles.option}>
                    <Text style={styles.optionTitle}>Option {i + 1}</Text>
                    <Text style={styles.balance}>⚖️ {text.sides}</Text>
                    <Text style={styles.balance}>↕️ {text.trim}</Text>
                    {o.balance.estimated > 0 && (
                      <Text style={styles.note}>
                        {o.balance.estimated} without a weight in their profile, so counted at the crew average.
                      </Text>
                    )}
                    {o.sideMisses > 0 && (
                      <Text style={styles.note}>
                        {o.sideMisses} on their less-preferred side (too many asked for the same side).
                      </Text>
                    )}
                    {o.benched.length > 0 && (
                      <Text style={styles.note}>
                        Not seated (no room): {o.benched.map((p) => nameOf(asSeat(p)) ?? "guest").join(", ")}.
                        Add a boat to fit everyone.
                      </Text>
                    )}

                    <View style={styles.boat}>
                      {spec?.crewSeats
                        .map((c, ci) => ({ ...c, idx: spec.paddlerSeats + ci }))
                        .filter((c) => c.position === "bow")
                        .map((c) => (
                          <Text key={c.label} style={styles.crew}>{c.label}: {short(o.boat.seats[c.idx])}</Text>
                        ))}
                      {Array.from({ length: rows }, (_, r) => {
                        const l = o.boat.seats[r * 2];
                        const rr = o.boat.seats[r * 2 + 1];
                        return (
                          <View key={r} style={styles.row}>
                            <Text style={[styles.seat, l?.pinned && styles.pinned]} numberOfLines={1}>
                              {l?.pinned ? "📌 " : ""}{short(l)}
                            </Text>
                            <Text style={styles.rowNum}>{r + 1}</Text>
                            <Text style={[styles.seat, styles.right, rr?.pinned && styles.pinned]} numberOfLines={1}>
                              {short(rr)}{rr?.pinned ? " 📌" : ""}
                            </Text>
                          </View>
                        );
                      })}
                      {spec?.crewSeats
                        .map((c, ci) => ({ ...c, idx: spec.paddlerSeats + ci }))
                        .filter((c) => c.position === "stern")
                        .map((c) => (
                          <Text key={c.label} style={styles.crew}>{c.label}: {short(o.boat.seats[c.idx])}</Text>
                        ))}
                    </View>

                    <Button title={`Use option ${i + 1}`} gradient="ocean" onPress={() => onApply(o.boat)} />
                  </GradientCard>
                );
              })
            )}
            <Text style={styles.footer}>
              Using an option updates the draft. Paddlers see it only after you tap Publish.
            </Text>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

function asSeat(p: Pick<Paddler, "occupant">): SeatAssignment {
  return {
    seatNumber: 0,
    uid: "uid" in p.occupant ? p.occupant.uid : null,
    guest: "guest" in p.occupant ? p.occupant.guest : null,
  };
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheet: { flex: 1, backgroundColor: colors.bgSoft },
  head: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "flex-start",
    padding: spacing.lg,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  title: { fontSize: type.size.lg, fontWeight: type.weight.heavy, color: colors.ink },
  sub: { fontSize: type.size.sm, color: colors.muted, marginTop: 4, lineHeight: 19 },
  body: { padding: spacing.lg, gap: spacing.md, paddingBottom: 60 },
  muted: { fontSize: type.size.sm, color: colors.muted },
  warn: { fontSize: type.size.sm, color: colors.sunset },
  option: { gap: 6 },
  optionTitle: { fontSize: type.size.md, fontWeight: type.weight.heavy, color: colors.ink },
  balance: { fontSize: type.size.sm, fontWeight: type.weight.bold, color: colors.inkSoft },
  note: { fontSize: type.size.xs, color: colors.muted, lineHeight: 17 },
  boat: {
    marginVertical: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.bgSoft,
    gap: 3,
  },
  crew: { textAlign: "center", fontSize: type.size.xs, fontWeight: type.weight.bold, color: colors.ocean },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  rowNum: { width: 18, textAlign: "center", fontSize: type.size.xs, color: colors.muted },
  seat: { flex: 1, fontSize: type.size.sm, color: colors.ink },
  right: { textAlign: "right" },
  pinned: { fontWeight: type.weight.bold, color: colors.ocean },
  footer: { fontSize: type.size.xs, color: colors.muted, textAlign: "center" },
});

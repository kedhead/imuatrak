import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import type { SharedSession } from "@/models/sharedSessions";
import { useSettings } from "@/services/settings";
import { AnimatedPressable } from "./AnimatedPressable";
import { Avatar } from "./Avatar";
import { formatDistance, formatDuration, formatPaceStr } from "./format";
import { colors, spacing, type } from "./theme";

/** One teammate's shared paddle in a list; opens the full view. */
export function SharedPaddleRow({ paddle, showEvent = false }: { paddle: SharedSession; showEvent?: boolean }) {
  const router = useRouter();
  const units = useSettings((s) => s.units);
  const t = paddle.totals;
  const when = new Date(paddle.startedAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return (
    <AnimatedPressable style={styles.row} onPress={() => router.push(`/club/paddle/${paddle.id}` as never)}>
      <Avatar uri={paddle.avatarUrl} name={paddle.name} uid={paddle.uid} size={36} />
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1}>
          {paddle.name} <Text style={styles.craft}>· {paddle.craftType}</Text>
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {formatDistance(t?.distanceMeters ?? 0, units)} · {formatDuration(t?.durationSec ?? 0)} ·{" "}
          {formatPaceStr(t?.avgPaceSecPerKm ?? 0, units)}
        </Text>
        {showEvent && (
          <Text style={styles.event} numberOfLines={1}>
            {paddle.eventTitle ? `${paddle.eventTitle} · ` : ""}{when}
          </Text>
        )}
      </View>
      <Ionicons name="map-outline" size={18} color={colors.ocean} />
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  flex: { flex: 1, minWidth: 0 },
  name: { fontSize: type.size.md, fontWeight: type.weight.bold, color: colors.ink },
  craft: { color: colors.muted, fontWeight: type.weight.medium },
  meta: { fontSize: type.size.sm, color: colors.inkSoft, marginTop: 2, ...type.mono },
  event: { fontSize: type.size.xs, color: colors.muted, marginTop: 2 },
});

import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MapView, { Marker, Polyline, type LatLng } from "react-native-maps";
import type { SharedSession } from "@/models/sharedSessions";
import { currentUser } from "@/services/auth";
import { useClub } from "@/services/clubStore";
import { useSettings } from "@/services/settings";
import { subscribeShare, unshareSession } from "@/services/sharedSessionService";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { formatDate, formatDistance, formatDuration, formatPaceStr, formatTime } from "@/ui/format";
import { GradientCard } from "@/ui/GradientCard";
import { Metric } from "@/ui/Metric";
import { SplitsChart } from "@/ui/SplitsChart";
import { colors, craftColor, radii, spacing, type } from "@/ui/theme";

// Same guard as the session screen: Android's map SDK kills the process when
// the build has no API key, so show a placeholder instead of mounting it.
const MAPS_AVAILABLE =
  Platform.OS !== "android" || !!process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY;

/** A teammate's paddle, shared with the club. */
export default function SharedPaddleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const club = useClub((s) => s.club);
  const role = useClub((s) => s.role);
  const units = useSettings((s) => s.units);
  const uid = currentUser()?.uid;
  const [paddle, setPaddle] = useState<SharedSession | null | undefined>(undefined);
  const mapRef = useRef<MapView>(null);

  const clubId = club?.id;
  useEffect(() => {
    if (!clubId || !id) return;
    return subscribeShare(clubId, id, setPaddle);
  }, [clubId, id]);

  const coords: LatLng[] = useMemo(
    () => (paddle?.track ?? []).map((p) => ({ latitude: p.lat, longitude: p.lon })),
    [paddle],
  );
  useEffect(() => {
    if (coords.length < 2 || !mapRef.current) return;
    mapRef.current.fitToCoordinates(coords, {
      edgePadding: { top: 40, right: 40, bottom: 40, left: 40 },
      animated: false,
    });
  }, [coords]);

  if (paddle === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.ocean} />
      </View>
    );
  }
  if (!paddle || !club) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>This paddle isn't shared any more.</Text>
      </View>
    );
  }

  const t = paddle.totals;
  const mine = paddle.uid === uid;
  const isStaff = role === "owner" || role === "admin" || role === "coach";
  const start = coords[0];
  const end = coords[coords.length - 1];

  const remove = () => {
    Alert.alert(
      mine ? "Stop sharing?" : "Remove from club?",
      mine
        ? "Your teammates won't see this paddle any more. It stays in your own history."
        : `${paddle.name}'s paddle will be removed from the club. It stays in their own history.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: mine ? "Stop sharing" : "Remove",
          style: "destructive",
          onPress: async () => {
            try {
              await unshareSession(club.id, paddle.id);
              router.back();
            } catch {
              Alert.alert("Couldn't remove", "Please try again.");
            }
          },
        },
      ],
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: paddle.craftType }} />
      <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
        <GradientCard gradient="ocean">
          <View style={styles.who}>
            <Avatar uri={paddle.avatarUrl} name={paddle.name} uid={paddle.uid} size={40} />
            <View style={styles.flex}>
              <Text style={styles.whoName} numberOfLines={1}>{paddle.name}</Text>
              <Text style={styles.whoMeta}>
                {paddle.craftType} · {formatDate(paddle.startedAt)} · {formatTime(paddle.startedAt)}
              </Text>
            </View>
          </View>
          {paddle.eventTitle && paddle.eventId && (
            <Pressable onPress={() => router.push(`/club/event/${paddle.eventId}` as never)} style={styles.eventChip}>
              <Ionicons name="calendar-outline" size={13} color={colors.white} />
              <Text style={styles.eventChipText} numberOfLines={1}>{paddle.eventTitle}</Text>
            </Pressable>
          )}
          <View style={styles.heroStats}>
            <Stat value={formatDistance(t?.distanceMeters ?? 0, units)} label="Distance" />
            <Stat value={formatDuration(t?.durationSec ?? 0)} label="Time" />
            <Stat value={formatPaceStr(t?.avgPaceSecPerKm ?? 0, units)} label="Avg pace" />
          </View>
        </GradientCard>

        <View style={styles.mapBox}>
          {coords.length >= 2 && MAPS_AVAILABLE ? (
            <MapView
              ref={mapRef}
              style={styles.map}
              initialRegion={start ? { latitude: start.latitude, longitude: start.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 } : undefined}
              pitchEnabled={false}
              rotateEnabled={false}
              toolbarEnabled={false}
            >
              <Polyline coordinates={coords} strokeColor={craftColor(paddle.craftType)} strokeWidth={5} />
              {start && <Marker coordinate={start} title="Start" pinColor={colors.seafoam} />}
              {end && start !== end && <Marker coordinate={end} title="End" pinColor={colors.coral} />}
            </MapView>
          ) : (
            <View style={[styles.map, styles.mapPlaceholder]}>
              <Text style={styles.muted}>{coords.length >= 2 ? "Map unavailable in this build" : "No GPS route"}</Text>
            </View>
          )}
        </View>

        <GradientCard>
          <Metric
            label="Strokes"
            value={`${t?.strokeCount ?? 0} · ${Math.round(t?.avgStrokeRate ?? 0)} spm`}
            icon="repeat"
            accent={craftColor(paddle.craftType)}
          />
          {paddle.hr?.avg > 0 && <Metric label="Avg heart rate" value={`${paddle.hr.avg} bpm`} icon="heart" accent={colors.coral} />}
          <Metric
            label="Top speed"
            value={t?.maxSpeedMps ? `${(t.maxSpeedMps * (units === "imperial" ? 2.23694 : 3.6)).toFixed(1)} ${units === "imperial" ? "mph" : "km/h"}` : "—"}
            icon="speedometer-outline"
            accent={colors.aqua}
          />
        </GradientCard>

        {paddle.splits?.length > 0 && (
          <>
            <Text style={styles.section}>Splits</Text>
            <GradientCard>
              <SplitsChart splits={paddle.splits} imperial={units === "imperial"} />
            </GradientCard>
          </>
        )}

        {(mine || isStaff) && (
          <Button title={mine ? "Stop sharing with the club" : "Remove from club"} variant="danger" onPress={remove} />
        )}
      </ScrollView>
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgSoft },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 80 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bgSoft, padding: spacing.xl },
  muted: { color: colors.muted, fontSize: type.size.sm },
  flex: { flex: 1, minWidth: 0 },
  who: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  whoName: { color: colors.white, fontSize: type.size.lg, fontWeight: type.weight.heavy },
  whoMeta: { color: "rgba(255,255,255,0.85)", fontSize: type.size.sm, marginTop: 2 },
  eventChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    marginTop: spacing.md,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  eventChipText: { color: colors.white, fontSize: type.size.xs, fontWeight: type.weight.bold },
  heroStats: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.lg },
  stat: { flex: 1 },
  statValue: { color: colors.white, fontSize: type.size.xl, fontWeight: type.weight.heavy, ...type.mono },
  statLabel: { color: "rgba(255,255,255,0.8)", fontSize: type.size.xs, marginTop: 2 },
  mapBox: { borderRadius: radii.lg, overflow: "hidden" },
  map: { width: "100%", height: 260 },
  mapPlaceholder: { alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  section: { fontSize: type.size.sm, fontWeight: type.weight.bold, color: colors.muted, marginLeft: spacing.xs },
});

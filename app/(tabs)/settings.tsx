import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as Application from "expo-application";
import * as ImagePicker from "expo-image-picker";
import { router, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CRAFT_TYPES, type CraftType } from "@/models";
import { clubGrantsAdFree, formatBirthday, paddleSideLabel, type PaddleSide } from "@/models/club";
import { fromKg, parseWeight, toKg, WEIGHT_LIMITS, type PaddlerWeight, type WeightUnit } from "@/models/lineup";
import { useAds } from "@/services/ads";
import { getMyWeight, syncMyWeight } from "@/services/lineupService";
import { signOut, watchAuth, updateDisplayName, deleteAccount, type AuthUser } from "@/services/auth";
import { leaveClub, syncMemberDisplayName, syncMemberProfile, uploadAvatar } from "@/services/clubService";
import { useClub } from "@/services/clubStore";
import { loadSavedStrap, useHeartRateStrap } from "@/services/heartRateStrap";
import { useSettings, type Units } from "@/services/settings";
import { getManageSubscriptionUrl, useSubscription } from "@/services/subscriptionStore";
import { useDmUnreadCount } from "@/services/unread";
import { UNIT_ID } from "@/ui/AdBanner";
import { NATIVE_UNIT_ID } from "@/ui/NativeAdCard";
import { Avatar } from "@/ui/Avatar";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { ClubSwitcher } from "@/ui/ClubSwitcher";
import { GradientCard } from "@/ui/GradientCard";
import { GradientHeader } from "@/ui/GradientHeader";
import { NotificationStatusCard } from "@/ui/NotificationStatusCard";
import { Pill } from "@/ui/Pill";
import { ScreenBackground } from "@/ui/ScreenBackground";
import { colors, radii, spacing, type } from "@/ui/theme";

const KG_TO_LBS = 2.20462;
const KM_TO_MI = 0.621371;

function kgDisplay(kg: number, imperial: boolean) {
  return imperial ? String(Math.round(kg * KG_TO_LBS * 10) / 10) : String(kg);
}
function kmDisplay(km: number, imperial: boolean) {
  return km > 0 ? String(Math.round(km * (imperial ? KM_TO_MI : 1) * 10) / 10) : "";
}

// The birthday is stored as "MM-DD"; the date picker needs a Date. Use a
// fixed year (the value is only read for month/day).
function birthdayToDate(mmdd: string | undefined): Date {
  if (mmdd) {
    const [m, d] = mmdd.split("-").map(Number);
    if (m && d) return new Date(2000, m - 1, d);
  }
  return new Date(2000, 0, 1);
}

export default function Settings() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [uploadedAvatarUrl, setUploadedAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const dmUnread = useDmUnreadCount(user?.uid);
  const strapName = useHeartRateStrap((s) => s.saved?.name ?? null);
  useEffect(() => {
    void loadSavedStrap();
  }, []);
  const [savingName, setSavingName] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const units = useSettings((s) => s.units);
  const defaultCraft = useSettings((s) => s.defaultCraft);
  const weightKg = useSettings((s) => s.weightKg);
  const weeklyGoalDistanceKm = useSettings((s) => s.weeklyGoalDistanceKm);
  const weeklyGoalDurationMin = useSettings((s) => s.weeklyGoalDurationMin);
  const setUnits = useSettings((s) => s.setUnits);
  const setDefaultCraft = useSettings((s) => s.setDefaultCraft);
  const setWeightKg = useSettings((s) => s.setWeightKg);
  const setWeeklyGoalDistanceKm = useSettings((s) => s.setWeeklyGoalDistanceKm);
  const setWeeklyGoalDurationMin = useSettings((s) => s.setWeeklyGoalDurationMin);
  const imperial = units === "imperial";
  const [weightInput, setWeightInput] = useState(() => kgDisplay(weightKg, imperial));
  const [goalDistInput, setGoalDistInput] = useState(() => kmDisplay(weeklyGoalDistanceKm, imperial));
  const [goalDurInput, setGoalDurInput] = useState(
    weeklyGoalDurationMin > 0 ? String(weeklyGoalDurationMin) : "",
  );

  // Re-sync display inputs when the unit preference changes
  useEffect(() => {
    setWeightInput(kgDisplay(weightKg, units === "imperial"));
    setGoalDistInput(kmDisplay(weeklyGoalDistanceKm, units === "imperial"));
  }, [units, weightKg, weeklyGoalDistanceKm]);
  const club = useClub((s) => s.club);
  const role = useClub((s) => s.role);
  const loaded = useClub((s) => s.loaded);
  const myClubs = useClub((s) => s.myClubs);
  const loadClubs = useClub((s) => s.load);
  const isAdFree = useSubscription((s) => s.isAdFree);
  // clubGrantsAdFree also checks a trial's end date, so a lapsed trial isn't
  // shown as ad-free in the gap before the daily expiry sweep updates it.
  const clubAdFree = clubGrantsAdFree(club);
  const routerHook = useRouter();

  useEffect(() => watchAuth((u) => {
    setUser(u);
    setDisplayName(u?.displayName ?? "");
  }), []);

  // The roster copy is the source of truth for a photo, but it only refreshes
  // when the club store reloads — hold the freshly uploaded URL locally so the
  // new picture appears immediately.
  const members = useClub((s) => s.members);
  const myMember = useMemo(
    () => members.find((m) => m.uid === user?.uid),
    [members, user?.uid],
  );
  const rosterAvatarUrl = myMember?.avatarUrl;
  const avatarUrl = uploadedAvatarUrl ?? rosterAvatarUrl;

  // Paddling profile (birthday + preferred side), stored on the member doc and
  // synced across every club. Seeded from the roster copy; re-seed when it loads.
  const [birthday, setBirthday] = useState<string | undefined>(undefined);
  const [paddleSide, setPaddleSide] = useState<PaddleSide | undefined>(undefined);
  const [showBirthdayPicker, setShowBirthdayPicker] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  useEffect(() => {
    setBirthday(myMember?.birthday);
    setPaddleSide(myMember?.paddleSide);
  }, [myMember?.birthday, myMember?.paddleSide]);

  // Boat weight, for balancing dragon boats. Kept apart from the member doc
  // (which the whole club can read): only you and your coaches see it. Shown
  // in your app units; null draft means "not edited".
  const boatUnit: WeightUnit = imperial ? "lb" : "kg";
  const [boatWeight, setBoatWeight] = useState<PaddlerWeight | null>(null);
  const [boatWeightDraft, setBoatWeightDraft] = useState<string | null>(null);
  useEffect(() => {
    if (!user?.uid) return;
    let live = true;
    getMyWeight(user.uid)
      .then((w) => {
        if (live) setBoatWeight(w);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [user?.uid]);
  const savedBoatWeight = boatWeight ? String(Math.round(fromKg(toKg(boatWeight), boatUnit))) : "";
  const boatWeightText = boatWeightDraft ?? savedBoatWeight;
  const boatWeightDirty = boatWeightDraft !== null && boatWeightDraft.trim() !== savedBoatWeight;

  const memberProfileDirty =
    !!myMember && (birthday !== myMember.birthday || paddleSide !== myMember.paddleSide);
  const profileDirty = memberProfileDirty || boatWeightDirty;

  const onSaveProfile = async () => {
    if (!user || savingProfile) return;
    let nextWeight: { weight: number; unit: WeightUnit } | null = null;
    if (boatWeightDirty && boatWeightText.trim()) {
      const weight = parseWeight(boatWeightText, boatUnit);
      if (weight === null) {
        const { min, max } = WEIGHT_LIMITS[boatUnit];
        Alert.alert("Check your weight", `Enter a number between ${min} and ${max} ${boatUnit}.`);
        return;
      }
      nextWeight = { weight, unit: boatUnit };
    }
    setSavingProfile(true);
    try {
      if (boatWeightDirty) {
        await syncMyWeight(user.uid, nextWeight);
        setBoatWeight(nextWeight ? { ...nextWeight, updatedAt: new Date().toISOString() } : null);
        setBoatWeightDraft(null);
      }
      if (memberProfileDirty) {
        await syncMemberProfile(user.uid, { birthday, paddleSide });
      }
      await loadClubs(user.uid);
      Alert.alert("Saved", "Your paddling profile is updated.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Please try again.";
      Alert.alert("Couldn't save your paddling profile", msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const onPickAvatar = async () => {
    if (!user || uploadingAvatar) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission needed", "Allow photo library access to set a profile photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      // Avatars render small; a heavy crop keeps the upload under the 2 MB cap
      // the Cloud Function enforces.
      quality: 0.7,
    });
    if (result.canceled || result.assets.length === 0) return;

    const asset = result.assets[0]!;
    setUploadingAvatar(true);
    try {
      const url = await uploadAvatar(asset.uri, asset.mimeType ?? "image/jpeg");
      setUploadedAvatarUrl(url);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Please try again.";
      Alert.alert("Couldn't update photo", msg);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const onSaveName = async () => {
    const trimmed = displayName.trim();
    if (!trimmed || !user) return;
    setSavingName(true);
    try {
      await updateDisplayName(trimmed);
      // Propagate to the roster in every club they belong to, not just active.
      await syncMemberDisplayName(user.uid, trimmed);
      Alert.alert("Name updated");
    } catch {
      Alert.alert("Error", "Failed to update name");
    } finally {
      setSavingName(false);
    }
  };

  const onImportGpx = async () => {
    if (importing) return;
    setImporting(true);
    try {
      // expo-document-picker is a native module that ships with builds AFTER
      // 1.0 (78). A static import would crash older binaries at bundle-load,
      // so it must stay a dynamic import — the catch turns "module missing"
      // into an upgrade prompt instead of a crash.
      let DocumentPicker: typeof import("expo-document-picker");
      try {
        DocumentPicker = await import("expo-document-picker");
      } catch {
        Alert.alert(
          "Update required",
          "GPX import needs the newest version of ImuaTrak. Please update from the App Store and try again.",
        );
        return;
      }

      const res = await DocumentPicker.getDocumentAsync({
        // GPX has no universally-registered MIME type — Garmin exports often
        // arrive as octet-stream — so accept anything and let the parser vet it.
        type: ["application/gpx+xml", "application/xml", "text/xml", "application/octet-stream", "*/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.[0]) return;

      const FileSystem = await import("expo-file-system/legacy");
      const xml = await FileSystem.readAsStringAsync(res.assets[0].uri);
      const { importGpx } = await import("@/services/gpxImport");
      const { session, pointCount } = await importGpx(xml, { craftType: defaultCraft, weightKg });

      const km = session.totals.distanceMeters / 1000;
      const dist = imperial ? `${(km * KM_TO_MI).toFixed(2)} mi` : `${km.toFixed(2)} km`;
      Alert.alert(
        "Workout imported",
        `${dist} · ${pointCount} GPS points · logged as ${session.craftType}. It's now in your History.`,
        [
          { text: "View session", onPress: () => routerHook.push(`/session/${session.id}`) },
          { text: "Done", style: "cancel" },
        ],
      );
    } catch (e) {
      Alert.alert(
        "Import failed",
        e instanceof Error ? e.message : "Could not read that file. Make sure it's a GPX export.",
      );
    } finally {
      setImporting(false);
    }
  };

  const onLeaveClub = () => {
    if (!club || !user) return;
    Alert.alert(
      "Leave club?",
      `You will be removed from ${club.name}. You can rejoin with an invite link.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: async () => {
            await leaveClub(club.id, user.uid);
            // Reload rather than clear: with multiple memberships, leaving one
            // club should drop the user into the next one, not into the
            // "no club" empty state.
            await loadClubs(user.uid);
          },
        },
      ],
    );
  };

  const onSignOut = () => {
    Alert.alert("Sign out?", "You'll need to sign in again to sync sessions.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          await signOut();
          router.replace("/onboarding");
        },
      },
    ]);
  };

  const onDeleteAccount = () => {
    Alert.alert(
      "Delete Account?",
      "This will permanently erase your account and all your paddling sessions. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Account",
          style: "destructive",
          onPress: () => {
            Alert.alert(
              "Are you absolutely sure?",
              "All sessions, data, and club memberships will be permanently deleted.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Yes, Delete Everything",
                  style: "destructive",
                  onPress: async () => {
                    try {
                      await deleteAccount();
                      router.replace("/onboarding");
                    } catch {
                      Alert.alert("Error", "Could not delete your account. Please try again.");
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  };

  return (
    <ScreenBackground>
      <GradientHeader title="Settings" subtitle="Make it yours" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 120 }}>
        <Section title="Account">
          <GradientCard>
            <Text style={styles.label}>EMAIL</Text>
            <Text style={styles.body}>{user?.email ?? user?.uid ?? "Not signed in"}</Text>
            {user && (
              <>
                <Text style={[styles.label, { marginTop: spacing.md }]}>PHOTO</Text>
                <Pressable style={styles.avatarRow} onPress={onPickAvatar} disabled={uploadingAvatar}>
                  <Avatar
                    uri={avatarUrl}
                    name={displayName || user.displayName || "Member"}
                    uid={user.uid}
                    size={56}
                  />
                  {uploadingAvatar ? (
                    <ActivityIndicator size="small" color={colors.ocean} />
                  ) : (
                    <Text style={styles.avatarHint}>
                      {avatarUrl ? "Change photo" : "Add a photo"}
                    </Text>
                  )}
                </Pressable>

                <Text style={[styles.label, { marginTop: spacing.md }]}>DISPLAY NAME</Text>
                <TextInput
                  style={styles.nameInput}
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Your name"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="words"
                  returnKeyType="done"
                  onSubmitEditing={onSaveName}
                />
                {displayName.trim() !== (user.displayName ?? "") && (
                  <Button
                    title={savingName ? "Saving…" : "Save name"}
                    gradient="aqua"
                    onPress={onSaveName}
                    disabled={savingName}
                    style={{ marginTop: spacing.sm }}
                  />
                )}
                {myMember && (
                  <>
                    <Text style={[styles.label, { marginTop: spacing.md }]}>BIRTHDAY</Text>
                    <Pressable style={styles.selectRow} onPress={() => setShowBirthdayPicker(true)}>
                      <Ionicons name="gift-outline" size={18} color={colors.ocean} />
                      <Text style={styles.selectValue}>
                        {formatBirthday(birthday) ?? "Add your birthday"}
                      </Text>
                      {birthday && (
                        <Pressable onPress={() => setBirthday(undefined)} hitSlop={10}>
                          <Ionicons name="close-circle" size={18} color={colors.muted} />
                        </Pressable>
                      )}
                    </Pressable>
                    <Text style={styles.fieldHint}>
                      Only the month and day are saved, so your club can celebrate it.
                    </Text>

                    <Text style={[styles.label, { marginTop: spacing.md }]}>PADDLING SIDE</Text>
                    <View style={styles.sideRow}>
                      {(["left", "right", "either"] as PaddleSide[]).map((s) => (
                        <Pressable
                          key={s}
                          style={[styles.sideChip, paddleSide === s && styles.sideChipOn]}
                          onPress={() => setPaddleSide(paddleSide === s ? undefined : s)}
                        >
                          <Text style={[styles.sideChipText, paddleSide === s && styles.sideChipTextOn]}>
                            {paddleSideLabel(s)}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text style={styles.fieldHint}>Helps coaches seat you on the right side.</Text>

                    <Text style={[styles.label, { marginTop: spacing.md }]}>YOUR WEIGHT · DRAGON BOAT BALANCE ({boatUnit.toUpperCase()})</Text>
                    <TextInput
                      style={styles.nameInput}
                      value={boatWeightText}
                      onChangeText={setBoatWeightDraft}
                      placeholder={`e.g. ${boatUnit === "lb" ? "165" : "75"}`}
                      placeholderTextColor={colors.muted}
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      maxLength={5}
                      accessibilityLabel={`Your weight in ${boatUnit}, for dragon boat balance`}
                    />
                    <Text style={styles.fieldHint}>
                      Coaches use this to balance the weight left to right and front to back in dragon boats. Only you and your coaches can see it. Leave blank to remove it.
                    </Text>

                    {showBirthdayPicker && (
                      <>
                        <DateTimePicker
                          value={birthdayToDate(birthday)}
                          mode="date"
                          display={Platform.OS === "ios" ? "spinner" : "default"}
                          onChange={(event, date) => {
                            if (Platform.OS !== "ios") setShowBirthdayPicker(false);
                            if (event.type === "dismissed" || !date) return;
                            const mm = String(date.getMonth() + 1).padStart(2, "0");
                            const dd = String(date.getDate()).padStart(2, "0");
                            setBirthday(`${mm}-${dd}`);
                          }}
                        />
                        {Platform.OS === "ios" && (
                          <Button
                            title="Done"
                            gradient="ocean"
                            onPress={() => setShowBirthdayPicker(false)}
                            style={{ marginTop: spacing.sm }}
                          />
                        )}
                      </>
                    )}

                    {profileDirty && (
                      <Button
                        title={savingProfile ? "Saving…" : "Save paddling profile"}
                        gradient="aqua"
                        onPress={onSaveProfile}
                        disabled={savingProfile}
                        style={{ marginTop: spacing.sm }}
                      />
                    )}
                  </>
                )}

                <Button
                  title={dmUnread > 0 ? `Messages (${dmUnread > 9 ? "9+" : dmUnread})` : "Messages"}
                  gradient="ocean"
                  onPress={() => router.push("/dm")}
                  style={{ marginTop: spacing.md }}
                />
                <Button title="Sign out" variant="danger" onPress={onSignOut} style={{ marginTop: spacing.md }} />
                <Button title="Delete Account" variant="danger" onPress={onDeleteAccount} style={{ marginTop: spacing.sm }} />
              </>
            )}
            {!user && (
              <Button
                title="Sign in"
                gradient="aqua"
                onPress={() => router.push("/onboarding")}
                style={{ marginTop: spacing.md }}
              />
            )}
          </GradientCard>
        </Section>

        <Section title="ImuaTrak+">
          <GradientCard>
            {isAdFree ? (
              <>
                <View style={styles.clubRow}>
                  <Text style={styles.body}>Ad-Free Active</Text>
                  <Ionicons name="checkmark-circle" size={18} color={colors.teal} />
                </View>
                <Pressable
                  style={({ pressed }) => [styles.settingsRow, pressed && styles.rowPressed]}
                  onPress={() => {
                    void getManageSubscriptionUrl().then((url) => Linking.openURL(url));
                  }}
                >
                  <Text style={styles.settingsRowText}>Manage Subscription</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              </>
            ) : (
              <>
                {clubAdFree && (
                  <View style={[styles.clubRow, { marginBottom: spacing.sm }]}>
                    <Text style={styles.body}>Ad-Free via Club</Text>
                    <Ionicons name="checkmark-circle" size={18} color={colors.teal} />
                  </View>
                )}
                <Pressable
                  style={({ pressed }) => [styles.settingsRow, pressed && styles.rowPressed]}
                  onPress={() => routerHook.push("/paywall")}
                >
                  <Text style={styles.settingsRowText}>
                    {clubAdFree ? "ImuaTrak+ Subscription" : "Remove Ads"}
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              </>
            )}
          </GradientCard>
        </Section>

        <Section title="My Club">
          <GradientCard>
            {club !== null ? (
              <>
                <View style={styles.clubRow}>
                  <Text style={styles.body}>{club.name}</Text>
                  {role !== null && (
                    <Badge label={role} color={colors.ocean} variant="soft" />
                  )}
                </View>
                {/* Open to every member, not just staff — sharing the club's
                    permanent link is how most people recruit. */}
                <Pressable
                  style={({ pressed }) => [styles.settingsRow, pressed && styles.rowPressed]}
                  onPress={() => routerHook.push("/club/invite")}
                >
                  <Text style={styles.settingsRowText}>Invite members</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
                {(role === "owner" || role === "admin") && (
                  <Pressable
                    style={({ pressed }) => [styles.settingsRow, pressed && styles.rowPressed]}
                    onPress={() => routerHook.push("/club/admin")}
                  >
                    <Text style={styles.settingsRowText}>Club Settings</Text>
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                  </Pressable>
                )}
                <Pressable
                  style={({ pressed }) => [styles.settingsRow, pressed && styles.rowPressed]}
                  onPress={() => setSwitcherOpen(true)}
                >
                  <Text style={styles.settingsRowText}>
                    {myClubs.length > 1 ? `Switch club (${myClubs.length})` : "Join another club"}
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
                <Button title="Leave Club" variant="danger" onPress={onLeaveClub} style={{ marginTop: spacing.md }} />
              </>
            ) : loaded ? (
              <Pressable
                style={({ pressed }) => [styles.settingsRow, pressed && styles.rowPressed]}
                onPress={() => routerHook.push("/club/create")}
              >
                <Text style={styles.settingsRowText}>Join or create a club</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </GradientCard>
        </Section>

        {user && (
          <Section title="Notifications">
            <NotificationStatusCard uid={user.uid} />
          </Section>
        )}

        <Section title="Units">
          <View style={styles.choices}>
            {(
              [
                { label: "Metric (km)", value: "metric" as Units },
                { label: "Imperial (mi)", value: "imperial" as Units },
              ]
            ).map((o) => (
              <Pill
                key={o.value}
                label={o.label}
                selected={units === o.value}
                onPress={() => void setUnits(o.value)}
              />
            ))}
          </View>
        </Section>

        <Section title="Default craft">
          <View style={styles.choices}>
            {CRAFT_TYPES.map((c) => (
              <Pill
                key={c}
                label={c}
                selected={defaultCraft === c}
                onPress={() => void setDefaultCraft(c as CraftType)}
              />
            ))}
          </View>
        </Section>

        <Section title="Physical">
          <GradientCard>
            <Text style={styles.label}>BODY WEIGHT</Text>
            <Text style={[styles.body, { color: colors.muted, fontSize: type.size.xs, marginBottom: spacing.sm }]}>
              Used to estimate calorie burn ({imperial ? "lbs" : "kg"})
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <TextInput
                style={[styles.nameInput, { flex: 1 }]}
                value={weightInput}
                onChangeText={setWeightInput}
                keyboardType="decimal-pad"
                returnKeyType="done"
                onSubmitEditing={() => {
                  const n = parseFloat(weightInput);
                  const kg = imperial ? n / KG_TO_LBS : n;
                  if (!isNaN(kg) && kg > 0 && kg < 300) void setWeightKg(kg);
                  else setWeightInput(kgDisplay(weightKg, imperial));
                }}
                onBlur={() => {
                  const n = parseFloat(weightInput);
                  const kg = imperial ? n / KG_TO_LBS : n;
                  if (!isNaN(kg) && kg > 0 && kg < 300) void setWeightKg(kg);
                  else setWeightInput(kgDisplay(weightKg, imperial));
                }}
              />
              <Text style={[styles.body, { color: colors.muted }]}>{imperial ? "lbs" : "kg"}</Text>
            </View>
          </GradientCard>
        </Section>

        <Section title="Heart rate">
          <GradientCard onPress={() => router.push("/heart-rate-strap")}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <Ionicons name="heart" size={22} color={colors.coral} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, { fontWeight: type.weight.bold }]}>Heart-rate strap</Text>
                <Text style={[styles.body, { color: colors.muted, fontSize: type.size.xs }]}>
                  {strapName ?? "Pair a Garmin, Polar or other Bluetooth chest strap"}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </View>
          </GradientCard>
        </Section>

        <Section title="Weekly Goals">
          <GradientCard>
            <Text style={[styles.body, { color: colors.muted, fontSize: type.size.xs, marginBottom: spacing.md }]}>
              Set targets to see progress on your home screen. Leave blank to disable.
            </Text>
            <Text style={styles.label}>DISTANCE</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.md }}>
              <TextInput
                style={[styles.nameInput, { flex: 1 }]}
                value={goalDistInput}
                onChangeText={setGoalDistInput}
                keyboardType="decimal-pad"
                returnKeyType="done"
                placeholder={imperial ? "e.g. 30" : "e.g. 50"}
                placeholderTextColor={colors.muted}
                onSubmitEditing={() => {
                  const n = parseFloat(goalDistInput);
                  const km = imperial ? n / KM_TO_MI : n;
                  void setWeeklyGoalDistanceKm(!isNaN(km) && km > 0 ? km : 0);
                  if (isNaN(n) || n <= 0) setGoalDistInput("");
                }}
                onBlur={() => {
                  const n = parseFloat(goalDistInput);
                  const km = imperial ? n / KM_TO_MI : n;
                  void setWeeklyGoalDistanceKm(!isNaN(km) && km > 0 ? km : 0);
                  if (isNaN(n) || n <= 0) setGoalDistInput("");
                }}
              />
              <Text style={[styles.body, { color: colors.muted }]}>{imperial ? "mi" : "km"} / week</Text>
            </View>
            <Text style={styles.label}>TIME</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <TextInput
                style={[styles.nameInput, { flex: 1 }]}
                value={goalDurInput}
                onChangeText={setGoalDurInput}
                keyboardType="number-pad"
                returnKeyType="done"
                placeholder="e.g. 180"
                placeholderTextColor={colors.muted}
                onSubmitEditing={() => {
                  const n = parseInt(goalDurInput, 10);
                  void setWeeklyGoalDurationMin(!isNaN(n) && n > 0 ? n : 0);
                  if (isNaN(n) || n <= 0) setGoalDurInput("");
                }}
                onBlur={() => {
                  const n = parseInt(goalDurInput, 10);
                  void setWeeklyGoalDurationMin(!isNaN(n) && n > 0 ? n : 0);
                  if (isNaN(n) || n <= 0) setGoalDurInput("");
                }}
              />
              <Text style={[styles.body, { color: colors.muted }]}>min / week</Text>
            </View>
          </GradientCard>
        </Section>

        <Section title="Data">
          <GradientCard>
            <Text style={[styles.body, { color: colors.muted, fontSize: type.size.xs }]}>
              Have a Garmin, Suunto, Polar or other watch? Export your workout as a
              GPX file and import it here — distance, splits and heart rate come along.
            </Text>
            <Pressable
              style={({ pressed }) => [styles.settingsRow, (pressed || importing) && styles.rowPressed]}
              onPress={() => void onImportGpx()}
              disabled={importing}
            >
              <Text style={styles.settingsRowText}>
                {importing ? "Importing…" : "Import GPX workout"}
              </Text>
              <Ionicons name="download-outline" size={18} color={colors.muted} />
            </Pressable>
          </GradientCard>
        </Section>

        <View style={styles.legalRow}>
          <Pressable onPress={() => void Linking.openURL("https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")}>
            <Text style={styles.legalLink}>Terms of Use (EULA)</Text>
          </Pressable>
          <Text style={styles.legalDot}>•</Text>
          <Pressable onPress={() => void Linking.openURL("https://imuatrak.app/privacy")}>
            <Text style={styles.legalLink}>Privacy Policy</Text>
          </Pressable>
        </View>
        {/* Long-press shows ad diagnostics: production builds hide AdMob's
            errors, and they're the only way to tell no-fill from bad IDs. */}
        <Pressable onLongPress={showAdDiagnostics} delayLongPress={600}>
          <Text style={styles.versionText}>
            Version {Application.nativeApplicationVersion} ({Application.nativeBuildVersion})
          </Text>
        </Pressable>
      </ScrollView>
      <ClubSwitcher visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </ScreenBackground>
  );
}

function showAdDiagnostics() {
  const ads = useAds.getState();
  const sub = useSubscription.getState();
  const club = useClub.getState().club;
  Alert.alert(
    "Ad diagnostics",
    [
      `Banner (Stats, chat): ${ads.lastAdResult ?? "no request this session (open Stats or a chat first)"}`,
      `Banner unit: ${UNIT_ID ?? "none"}`,
      `Native card (Sessions, Club): ${ads.lastNativeAdResult ?? "no request this session (open Sessions or Club first)"}`,
      `Native unit: ${NATIVE_UNIT_ID ?? "none"}`,
      `Ad-free (own plan): ${sub.isAdFree ? "yes" : "no"}`,
      `Ad-free (club): ${clubGrantsAdFree(club) ? "yes" : "no"}`,
      `Personalized ads: ${ads.personalizedAds ? "yes" : "no"}`,
    ].join("\n\n"),
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { color: colors.ink, fontSize: type.size.md },
  label: { fontSize: type.size.xs, fontWeight: type.weight.heavy, color: colors.muted, letterSpacing: type.spacing.label, textTransform: "uppercase", marginBottom: spacing.xs },
  nameInput: { backgroundColor: colors.bgSoft, borderRadius: radii.md, padding: spacing.sm + 2, fontSize: type.size.md, color: colors.ink },
  selectRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.bgSoft,
    borderRadius: radii.md,
    padding: spacing.sm + 2,
  },
  selectValue: { flex: 1, fontSize: type.size.md, color: colors.ink },
  fieldHint: { fontSize: type.size.xs, color: colors.muted, marginTop: spacing.xs },
  sideRow: { flexDirection: "row", gap: spacing.sm },
  sideChip: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.bgSoft,
  },
  sideChipOn: { borderColor: colors.ocean, backgroundColor: "rgba(7,49,79,0.06)" },
  sideChipText: { fontSize: type.size.sm, fontWeight: type.weight.bold, color: colors.muted },
  sideChipTextOn: { color: colors.ocean },
  avatarRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.xs },
  avatarHint: { fontSize: type.size.sm, color: colors.ocean, fontWeight: type.weight.medium },
  sectionTitle: {
    fontSize: type.size.xs,
    fontWeight: type.weight.heavy,
    letterSpacing: type.spacing.label,
    color: colors.muted,
    textTransform: "uppercase",
    marginLeft: spacing.xs,
  },
  legalRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md },
  legalLink: { color: colors.ocean, fontSize: type.size.xs, fontWeight: type.weight.bold },
  legalDot: { color: colors.muted, fontSize: type.size.xs },
  versionText: { color: colors.muted, fontSize: type.size.xs, textAlign: "center", paddingVertical: spacing.sm },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  clubRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  settingsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.bgSoft,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    minHeight: 44,
    marginTop: spacing.md,
  },
  rowPressed: { opacity: 0.7 },
  settingsRowText: { color: colors.ink, fontSize: type.size.md },
});

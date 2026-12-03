import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import {
  codeState,
  DEFAULT_DROPIN_SETTINGS,
  DROPIN_CODES_MAX,
  DROPIN_WAIVER_MAX,
  dropInEmbedCode,
  dropInLink,
  normalizeCode,
  type DropInSettings,
  type PartnerCode,
} from "@/models/dropIns";
import { parseMoney } from "@/models/payments";
import { useClub } from "@/services/clubStore";
import { saveDropInSettings, subscribeDropInSettings } from "@/services/dropInService";
import { Button } from "@/ui/Button";
import { GradientCard } from "@/ui/GradientCard";
import { ScreenBackground } from "@/ui/ScreenBackground";
import { colors, radii, spacing, type } from "@/ui/theme";

const WAIVER_STARTER = `RELEASE OF LIABILITY AND ASSUMPTION OF RISK

I am voluntarily taking part in an outrigger canoe practice with [CLUB NAME]. I understand that paddling on the ocean involves risks, including capsizing, cold water, waves, weather, marine life, and injury from equipment or other paddlers, and I accept those risks.

I confirm that I can swim, that I am in good health, and that I will follow the coaches' and steerspersons' instructions, including wearing a leash or life vest when asked.

I release [CLUB NAME], its coaches, officers and members from any claims arising from my participation, except in cases of gross negligence.

Have the club's own waiver reviewed before using this text.`;

/** Club Settings → Drop-in guests. Owners/admins edit; coaches can look. */
export default function DropInSettingsScreen() {
  const router = useRouter();
  const club = useClub((s) => s.club);
  const role = useClub((s) => s.role);
  const canEdit = role === "owner" || role === "admin";
  const [loaded, setLoaded] = useState<DropInSettings | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [feeText, setFeeText] = useState("20");
  const [capText, setCapText] = useState("");
  const [waiver, setWaiver] = useState("");
  const [codes, setCodes] = useState<PartnerCode[]>([]);
  const [newCode, setNewCode] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newMax, setNewMax] = useState("");
  const [saving, setSaving] = useState(false);

  const clubId = club?.id;
  useEffect(() => {
    if (!clubId) return;
    return subscribeDropInSettings(clubId, (s) => {
      setLoaded((prev) => {
        // Fill the form once; later snapshots (e.g. a code's use count) only
        // refresh the codes so unsaved typing isn't overwritten.
        if (!prev) {
          setEnabled(s.enabled);
          setFeeText(String((s.feeCents ?? DEFAULT_DROPIN_SETTINGS.feeCents) / 100));
          setCapText(s.maxPerPractice ? String(s.maxPerPractice) : "");
          setWaiver(s.waiverText ?? "");
        }
        setCodes(s.codes ?? []);
        return s;
      });
    });
  }, [clubId]);

  if (!club) return null;
  const link = dropInLink(club);

  const addCode = () => {
    const code = normalizeCode(newCode);
    if (!code) return Alert.alert("Code", "Type a code, e.g. KUI2026.");
    if (codes.some((c) => normalizeCode(c.code) === code)) return Alert.alert("Code", "That code already exists.");
    if (codes.length >= DROPIN_CODES_MAX) return Alert.alert("Code", `Up to ${DROPIN_CODES_MAX} codes.`);
    const max = parseInt(newMax, 10);
    setCodes((prev) => [
      ...prev,
      { code, ...(newLabel.trim() ? { label: newLabel.trim().slice(0, 40) } : {}), ...(max > 0 ? { maxUses: max } : {}), uses: 0 },
    ]);
    setNewCode("");
    setNewLabel("");
    setNewMax("");
  };

  const save = async () => {
    const fee = parseMoney(feeText || "0");
    if (fee === null || fee > 50000) return Alert.alert("Drop-in fee", "Enter a fee like 20 or 0 for free.");
    const cap = capText ? parseInt(capText, 10) : undefined;
    if (capText && (!cap || cap < 1)) return Alert.alert("Guest limit", "Enter a number, or leave it empty for no limit.");
    if (enabled && !waiver.trim()) return Alert.alert("Waiver", "Add your club's waiver before turning drop-ins on.");
    setSaving(true);
    try {
      await saveDropInSettings(club.id, { enabled, feeCents: fee, waiverText: waiver.trim(), maxPerPractice: cap, codes });
      Alert.alert("Saved", enabled ? "Drop-in sign-ups are open. Share the link with guests." : "Drop-in settings saved.");
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenBackground>
      <KeyboardAwareScrollView contentContainerStyle={styles.scroll} bottomOffset={24} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>
          Guest paddlers sign up for a practice on a web page, no app or account needed. They sign your waiver, then
          pay the drop-in fee your usual way or enter a partner code to skip it. Coaches see them on the practice.
        </Text>

        <GradientCard padded>
          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.title}>Take drop-in sign-ups</Text>
              <Text style={styles.help}>Every upcoming practice is open to guests.</Text>
            </View>
            <Switch value={enabled} onValueChange={setEnabled} disabled={!canEdit} />
          </View>
        </GradientCard>

        <GradientCard padded>
          <Text style={styles.title}>Sign-up link</Text>
          <Text style={styles.link} selectable>{link}</Text>
          <View style={styles.linkBtns}>
            <Pressable
              style={styles.smallBtn}
              onPress={async () => {
                await Clipboard.setStringAsync(link);
                Alert.alert("Copied", "Paste it on your website, Instagram or in a message.");
              }}
            >
              <Ionicons name="copy-outline" size={16} color={colors.ocean} />
              <Text style={styles.smallBtnText}>Copy</Text>
            </Pressable>
            <Pressable style={styles.smallBtn} onPress={() => void Share.share({ message: `Drop in for a practice with ${club.name}: ${link}` })}>
              <Ionicons name="share-outline" size={16} color={colors.ocean} />
              <Text style={styles.smallBtnText}>Share</Text>
            </Pressable>
          </View>
        </GradientCard>

        <GradientCard padded>
          <Text style={styles.title}>Put it on your club website</Text>
          <Text style={styles.help}>
            Paste this into your website builder's “Embed” or “HTML” block (Wix, Squarespace, WordPress, Google Sites…).
            The form appears inside your page, without ImuaTrak's header, and resizes itself to fit.
          </Text>
          <View style={styles.linkBtns}>
            <Pressable
              style={styles.smallBtn}
              onPress={async () => {
                await Clipboard.setStringAsync(dropInEmbedCode(club));
                Alert.alert("Embed code copied", "Paste it into an Embed/HTML block on your website. Or email it to whoever runs your site.");
              }}
            >
              <Ionicons name="code-slash-outline" size={16} color={colors.ocean} />
              <Text style={styles.smallBtnText}>Copy embed code</Text>
            </Pressable>
            <Pressable style={styles.smallBtn} onPress={() => void Share.share({ message: dropInEmbedCode(club) })}>
              <Ionicons name="share-outline" size={16} color={colors.ocean} />
              <Text style={styles.smallBtnText}>Send it</Text>
            </Pressable>
          </View>
          <Text style={styles.help}>Add ?theme=dark to the address in the code if your site has a dark background.</Text>
        </GradientCard>

        <GradientCard padded>
          <Text style={styles.label}>Drop-in fee ($)</Text>
          <TextInput style={styles.input} value={feeText} onChangeText={setFeeText} keyboardType="decimal-pad" editable={canEdit} placeholder="20" placeholderTextColor={colors.muted} />
          <Text style={styles.help}>Guests pay with your Ways to pay (Club Settings → Dues & Store). Use 0 for free.</Text>
          <Pressable onPress={() => router.push("/club/pay/manage" as never)}>
            <Text style={styles.inlineLink}>Set up Ways to pay →</Text>
          </Pressable>

          <Text style={styles.label}>Guests per practice (optional)</Text>
          <TextInput style={styles.input} value={capText} onChangeText={(t) => setCapText(t.replace(/\D/g, ""))} keyboardType="number-pad" editable={canEdit} placeholder="No limit" placeholderTextColor={colors.muted} />
        </GradientCard>

        <GradientCard padded>
          <View style={styles.rowBetween}>
            <Text style={styles.title}>Waiver</Text>
            {canEdit && !waiver.trim() && (
              <Pressable onPress={() => setWaiver(WAIVER_STARTER.replaceAll("[CLUB NAME]", club.name))}>
                <Text style={styles.inlineLink}>Start from a template</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.help}>Guests must tick “I agree” and type their full name. Their signed copy is saved with the sign-up.</Text>
          <TextInput
            style={[styles.input, styles.waiver]}
            value={waiver}
            onChangeText={(t) => setWaiver(t.slice(0, DROPIN_WAIVER_MAX))}
            multiline
            editable={canEdit}
            placeholder="Paste your club's liability waiver here."
            placeholderTextColor={colors.muted}
          />
        </GradientCard>

        <GradientCard padded>
          <Text style={styles.title}>Partner codes</Text>
          <Text style={styles.help}>A guest who enters one of these skips the fee. Only coaches and admins can see them.</Text>
          {codes.map((c, i) => {
            const state = codeState(c);
            return (
              <View key={`${c.code}-${i}`} style={styles.codeRow}>
                <View style={styles.flex}>
                  <Text style={[styles.code, state !== "active" && styles.codeOff]}>{c.code}</Text>
                  <Text style={styles.help}>
                    {c.label ? `${c.label} · ` : ""}
                    used {c.uses ?? 0}
                    {typeof c.maxUses === "number" ? ` of ${c.maxUses}` : ""}
                    {state === "used_up" ? " · used up" : state === "expired" ? " · expired" : ""}
                  </Text>
                </View>
                {canEdit && (
                  <Pressable hitSlop={8} onPress={() => setCodes((prev) => prev.filter((_, j) => j !== i))}>
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </Pressable>
                )}
              </View>
            );
          })}
          {canEdit && (
            <View style={styles.addCode}>
              <TextInput style={[styles.input, styles.flex]} value={newCode} onChangeText={setNewCode} placeholder="Code, e.g. KUI2026" placeholderTextColor={colors.muted} autoCapitalize="characters" autoCorrect={false} />
              <TextInput style={[styles.input, styles.flex]} value={newLabel} onChangeText={setNewLabel} placeholder="Who it's for (optional)" placeholderTextColor={colors.muted} />
              <View style={styles.addRow}>
                <TextInput style={[styles.input, styles.flex]} value={newMax} onChangeText={(t) => setNewMax(t.replace(/\D/g, ""))} placeholder="Max uses (optional)" placeholderTextColor={colors.muted} keyboardType="number-pad" />
                <Pressable style={styles.smallBtn} onPress={addCode}>
                  <Ionicons name="add" size={16} color={colors.ocean} />
                  <Text style={styles.smallBtnText}>Add code</Text>
                </Pressable>
              </View>
            </View>
          )}
        </GradientCard>

        {canEdit ? (
          <Button title={saving ? "Saving…" : "Save drop-in settings"} gradient="ocean" onPress={save} disabled={saving || !loaded} />
        ) : (
          <Text style={styles.help}>Only the club owner and admins can change these.</Text>
        )}
      </KeyboardAwareScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 100 },
  intro: { fontSize: type.size.sm, color: colors.inkSoft, lineHeight: 20 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md },
  title: { fontSize: type.size.md, fontWeight: type.weight.heavy, color: colors.ink },
  help: { fontSize: type.size.xs, color: colors.muted, marginTop: 4, lineHeight: 16 },
  label: { fontSize: type.size.sm, fontWeight: type.weight.bold, color: colors.ink, marginTop: spacing.md, marginBottom: spacing.xs },
  input: {
    backgroundColor: colors.white,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: type.size.md,
    color: colors.ink,
  },
  waiver: { minHeight: 180, textAlignVertical: "top", marginTop: spacing.sm, fontSize: type.size.sm },
  link: { fontSize: type.size.sm, color: colors.ocean, fontWeight: type.weight.bold, marginTop: spacing.xs },
  linkBtns: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  smallBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1.5,
    borderColor: colors.ocean,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    backgroundColor: colors.white,
  },
  smallBtnText: { fontSize: type.size.sm, fontWeight: type.weight.bold, color: colors.ocean },
  inlineLink: { fontSize: type.size.sm, fontWeight: type.weight.bold, color: colors.ocean, marginTop: spacing.xs },
  codeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  code: { fontSize: type.size.md, fontWeight: type.weight.heavy, color: colors.ink, letterSpacing: 1 },
  codeOff: { color: colors.muted, textDecorationLine: "line-through" },
  addCode: { gap: spacing.sm, marginTop: spacing.md },
  addRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
});

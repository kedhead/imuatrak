import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { dropInFeeLabel, type DropIn } from "@/models/dropIns";
import { removeDropIn, setDropInFee, subscribeEventDropIns } from "@/services/dropInService";
import { GradientCard } from "./GradientCard";
import { ProofViewer } from "./payments/ProofViewer";
import { colors, radii, spacing, type } from "./theme";

/**
 * Drop-in guests signed up for a practice on the public page, for coaches,
 * admins and the treasurer: contact, experience, signed waiver, and the fee
 * (mark it paid when it arrives). Coaches/admins can remove a sign-up.
 */
export function DropInGuests({
  clubId,
  eventId,
  myUid,
  canRemove,
  sectionLabelStyle,
}: {
  clubId: string;
  eventId: string;
  myUid: string;
  canRemove: boolean;
  sectionLabelStyle: object;
}) {
  const [guests, setGuests] = useState<DropIn[]>([]);
  const [waiverOf, setWaiverOf] = useState<DropIn | null>(null);
  const [proofOf, setProofOf] = useState<DropIn | null>(null);
  useEffect(() => subscribeEventDropIns(clubId, eventId, setGuests), [clubId, eventId]);

  if (guests.length === 0) return null;
  const fail = () => Alert.alert("Couldn't update", "Please try again.");

  const actions = (g: DropIn) => {
    const buttons: { text: string; style?: "cancel" | "destructive"; onPress?: () => void }[] = [];
    if (g.phone) buttons.push({ text: `Call ${g.phone}`, onPress: () => void Linking.openURL(`tel:${g.phone!.replace(/[^\d+]/g, "")}`) });
    if (g.email) buttons.push({ text: `Email ${g.email}`, onPress: () => void Linking.openURL(`mailto:${g.email}`) });
    if (g.proofUrl) buttons.push({ text: "📎 View payment screenshot", onPress: () => setProofOf(g) });
    if (g.feeStatus === "pending") buttons.push({ text: "✅ Mark fee received", onPress: () => void setDropInFee(clubId, g.id, "paid", myUid).catch(fail) });
    if (g.feeStatus === "paid") buttons.push({ text: "Mark fee not received", onPress: () => void setDropInFee(clubId, g.id, "pending", myUid).catch(fail) });
    buttons.push({ text: "View signed waiver", onPress: () => setWaiverOf(g) });
    if (canRemove) {
      buttons.push({
        text: "Remove sign-up",
        style: "destructive",
        onPress: () =>
          Alert.alert(`Remove ${g.name}?`, "They won't be told. Contact them if they need to know.", [
            { text: "Keep", style: "cancel" },
            { text: "Remove", style: "destructive", onPress: () => void removeDropIn(clubId, g.id).catch(fail) },
          ]),
      });
    }
    buttons.push({ text: "Close", style: "cancel" });
    const lines = [
      g.experience ? `Experience: ${g.experience}` : "",
      dropInFeeLabel(g),
      g.proofUrl ? "📎 Payment screenshot attached" : "",
      g.codeLabel ? `Code from: ${g.codeLabel}` : "",
    ];
    Alert.alert(g.name, lines.filter(Boolean).join("\n"), buttons);
  };

  return (
    <>
      <Text style={sectionLabelStyle}>DROP-IN GUESTS · {guests.length}</Text>
      <GradientCard padded={false}>
        {guests.map((g) => (
          <Pressable key={g.id} style={styles.row} onPress={() => actions(g)}>
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>{g.name}</Text>
              <Text style={styles.meta} numberOfLines={1}>{[g.phone, g.email].filter(Boolean).join(" · ")}</Text>
              {!!g.experience && <Text style={styles.meta} numberOfLines={2}>{g.experience}</Text>}
            </View>
            {!!g.proofUrl && (
              <Pressable hitSlop={6} onPress={() => setProofOf(g)} accessibilityLabel={`View ${g.name}'s payment screenshot`}>
                <Image source={{ uri: g.proofUrl }} style={styles.proofThumb} contentFit="cover" />
              </Pressable>
            )}
            <View
              style={[
                styles.chip,
                { backgroundColor: (g.feeStatus === "pending" ? colors.mango : colors.success) + "22" },
              ]}
            >
              <Text style={[styles.chipText, { color: g.feeStatus === "pending" ? colors.sunset : colors.success }]} numberOfLines={1}>
                {g.feeStatus === "pending" ? "Fee to confirm" : g.feeStatus === "paid" ? "Paid" : g.code ? "Waived" : "No fee"}
              </Text>
            </View>
          </Pressable>
        ))}
      </GradientCard>

      <ProofViewer
        proof={
          proofOf?.proofUrl
            ? {
                url: proofOf.proofUrl,
                title: `${proofOf.name} · drop-in fee`,
                meta: dropInFeeLabel(proofOf),
                pending: proofOf.feeStatus === "pending",
              }
            : null
        }
        confirmLabel="✅ Mark fee received"
        onClose={() => setProofOf(null)}
        onConfirm={() => {
          if (proofOf) void setDropInFee(clubId, proofOf.id, "paid", myUid).catch(fail);
          setProofOf(null);
        }}
      />

      <Modal visible={!!waiverOf} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setWaiverOf(null)}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>Signed waiver</Text>
            <Pressable onPress={() => setWaiverOf(null)} hitSlop={10}>
              <Ionicons name="close" size={24} color={colors.muted} />
            </Pressable>
          </View>
          {waiverOf && (
            <ScrollView contentContainerStyle={styles.sheetBody}>
              <Text style={styles.signed}>
                Signed by “{waiverOf.waiverName}” on {new Date(waiverOf.waiverAgreedAt).toLocaleString()}
              </Text>
              <Text style={styles.waiverText}>{waiverOf.waiverText || "(No waiver text was set.)"}</Text>
            </ScrollView>
          )}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  name: { fontSize: type.size.md, fontWeight: type.weight.bold, color: colors.ink },
  meta: { fontSize: type.size.xs, color: colors.muted, marginTop: 2 },
  proofThumb: { width: 30, height: 44, borderRadius: 4, backgroundColor: colors.bgSoft, borderWidth: 1, borderColor: colors.line },
  chip: { borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: 3, maxWidth: 120 },
  chipText: { fontSize: type.size.xs, fontWeight: type.weight.bold },
  sheet: { flex: 1, backgroundColor: colors.bgSoft },
  sheetHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  sheetTitle: { fontSize: type.size.lg, fontWeight: type.weight.heavy, color: colors.ink },
  sheetBody: { padding: spacing.lg, gap: spacing.md },
  signed: { fontSize: type.size.sm, fontWeight: type.weight.bold, color: colors.ocean },
  waiverText: { fontSize: type.size.sm, color: colors.inkSoft, lineHeight: 21 },
});

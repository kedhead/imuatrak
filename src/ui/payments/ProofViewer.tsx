import { Image } from "expo-image";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/ui/Button";
import { colors, radii, spacing, type } from "@/ui/theme";

export interface ProofToView {
  url: string;
  /** "Kai K · $250" */
  title: string;
  /** "Dues · Zelle · 12/13/2026" */
  meta: string;
  /** Still to confirm: offer the confirm button. */
  pending: boolean;
}

/**
 * A payment screenshot, full screen, so the treasurer can check the name,
 * amount and date, and confirm without leaving it. Used for member payments
 * and drop-in fees.
 */
export function ProofViewer({
  proof,
  onClose,
  onConfirm,
  confirmLabel = "✅ Confirm received",
}: {
  proof: ProofToView | null;
  onClose: () => void;
  onConfirm?: () => void;
  confirmLabel?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!proof} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.overlay, { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.md }]}>
        {proof && (
          <>
            <View style={styles.head}>
              <Text style={styles.title} numberOfLines={1}>{proof.title}</Text>
              <Text style={styles.meta} numberOfLines={2}>{proof.meta}</Text>
            </View>
            <Pressable style={styles.imageWrap} onPress={onClose} accessibilityLabel="Close screenshot">
              <Image source={{ uri: proof.url }} style={styles.image} contentFit="contain" />
            </Pressable>
            <View style={styles.actions}>
              {proof.pending && onConfirm && <Button title={confirmLabel} gradient="aqua" onPress={onConfirm} />}
              <Button title="Close" variant="outline" light onPress={onClose} />
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(5,12,20,0.94)", paddingHorizontal: spacing.lg, gap: spacing.md },
  head: { gap: 2 },
  title: { color: colors.white, fontSize: type.size.lg, fontWeight: type.weight.heavy },
  meta: { color: "rgba(255,255,255,0.7)", fontSize: type.size.sm },
  imageWrap: { flex: 1, borderRadius: radii.md, overflow: "hidden" },
  image: { flex: 1 },
  actions: { gap: spacing.sm },
});

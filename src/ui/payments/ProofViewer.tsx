import { Image } from "expo-image";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatMoney, type PayOrder } from "@/models/payments";
import { Button } from "@/ui/Button";
import { colors, radii, spacing, type } from "@/ui/theme";

/**
 * A member's payment screenshot, full screen, so the treasurer can check the
 * name, amount and date, and confirm without leaving it.
 */
export function ProofViewer({
  order,
  methodLabel,
  onClose,
  onConfirm,
}: {
  order: PayOrder | null;
  methodLabel?: string;
  onClose: () => void;
  /** Shown while the order is pending. */
  onConfirm?: (o: PayOrder) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!order?.proofUrl} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.overlay, { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.md }]}>
        {order && (
          <>
            <View style={styles.head}>
              <Text style={styles.title} numberOfLines={1}>
                {order.name} · {formatMoney(order.totalCents)}
              </Text>
              <Text style={styles.meta} numberOfLines={2}>
                {order.itemTitle}
                {order.option ? ` (${order.option})` : ""}
                {methodLabel ? ` · ${methodLabel}` : ""} · {new Date(order.createdAt).toLocaleDateString()}
              </Text>
            </View>
            <Pressable style={styles.imageWrap} onPress={onClose} accessibilityLabel="Close screenshot">
              <Image source={{ uri: order.proofUrl }} style={styles.image} contentFit="contain" />
            </Pressable>
            <View style={styles.actions}>
              {order.status === "pending" && onConfirm && (
                <Button title="✅ Confirm received" gradient="aqua" onPress={() => onConfirm(order)} />
              )}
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

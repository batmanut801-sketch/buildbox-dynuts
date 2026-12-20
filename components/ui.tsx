import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from "react-native";
import { Colors, PAGE, Radius } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";

type IconName = keyof typeof Ionicons.glyphMap;

export function Button({ label, onPress, variant = "primary", icon, loading, disabled, testID }: {
  label: string; onPress: () => void; variant?: "primary" | "secondary" | "danger"; icon?: IconName;
  loading?: boolean; disabled?: boolean; testID?: string;
}) {
  const bg = variant === "primary" ? Colors.accent : variant === "danger" ? "transparent" : Colors.elevated;
  const color = variant === "danger" ? Colors.danger : Colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg, borderColor: variant === "danger" ? Colors.danger : variant === "secondary" ? Colors.border : bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}
    >
      {loading ? <ActivityIndicator size="small" color={color} /> : icon ? <Ionicons name={icon} size={16} color={color} /> : null}
      <Text style={[styles.btnText, { color }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string | null }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={Colors.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
        {...props}
        style={[styles.input, error ? { borderColor: Colors.danger } : null, props.style]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: string }) {
  return <Text style={styles.section}>{children}</Text>;
}

export function Badge({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: color }]}>
      <Text style={styles.badgeText} numberOfLines={1}>{label}</Text>
    </View>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Ionicons name={icon} size={28} color={Colors.textSecondary} /></View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      {action}
    </View>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.errBox}>
      <Ionicons name="alert-circle" size={18} color={Colors.danger} />
      <Text style={styles.errText} selectable>{message}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" onPress={onRetry} hitSlop={8} style={styles.retry}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Segmented<T extends string | number>({ options, value, onChange, testID }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; testID?: string;
}) {
  return (
    <View style={styles.seg}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={String(o.value)} testID={testID ? `${testID}-${o.value}` : undefined} accessibilityRole="button"
            accessibilityState={{ selected: active }} onPress={() => onChange(o.value)}
            style={[styles.segItem, active && { backgroundColor: Colors.accent }]}>
            <Text style={[styles.segText, active && { color: "#fff" }]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** In-app confirmation that works in the web preview as well as on phones. */
export function ConfirmSheet({ visible, title, message, confirmLabel, destructive, onConfirm, onCancel }: {
  visible: boolean; title: string; message: string; confirmLabel: string; destructive?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  if (!visible) return null;
  return (
    <View style={styles.overlay} testID="confirm-sheet">
      <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Dismiss" />
      <View style={styles.dialog}>
        <Text style={styles.dialogTitle}>{title}</Text>
        <Text style={styles.dialogMsg}>{message}</Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><Button label="Cancel" variant="secondary" onPress={onCancel} testID="confirm-cancel" /></View>
          <View style={{ flex: 1 }}><Button label={confirmLabel} variant={destructive ? "danger" : "primary"} onPress={onConfirm} testID="confirm-ok" /></View>
        </View>
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  btn: { minHeight: 44, borderRadius: Radius.input, borderWidth: 1, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  btnText: { fontFamily: Fonts.semiBold, fontSize: 14, flexShrink: 1 },
  label: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },
  input: { minHeight: 44, backgroundColor: Colors.elevated, borderColor: Colors.border, borderWidth: 1, borderRadius: Radius.input, paddingHorizontal: 12, color: Colors.text, fontFamily: Fonts.regular, fontSize: 15 },
  error: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.danger },
  card: { backgroundColor: Colors.surface, borderColor: Colors.border, borderWidth: 1, borderRadius: Radius.card, padding: 14, gap: 12 },
  section: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.8 },
  badge: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, maxWidth: "100%" },
  badgeText: { fontFamily: Fonts.medium, fontSize: 12, color: "#fff" },
  empty: { alignItems: "center", gap: 10, paddingVertical: 48, paddingHorizontal: 24 },
  emptyIcon: { width: 60, height: 60, borderRadius: 16, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Colors.border },
  emptyTitle: { fontFamily: Fonts.semiBold, fontSize: 17, color: Colors.text, textAlign: "center" },
  emptyBody: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textSecondary, textAlign: "center", marginBottom: 6 },
  errBox: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(248,81,73,0.12)", borderColor: Colors.danger, borderWidth: 1, borderRadius: Radius.input, padding: 10 },
  errText: { flex: 1, fontFamily: Fonts.regular, fontSize: 13, color: Colors.text },
  retry: { minHeight: 32, justifyContent: "center", paddingHorizontal: 6 },
  retryText: { fontFamily: Fonts.semiBold, color: Colors.accent, fontSize: 13 },
  seg: { flexDirection: "row", backgroundColor: Colors.elevated, borderRadius: Radius.input, padding: 3, gap: 3, borderWidth: 1, borderColor: Colors.border },
  segItem: { flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center", borderRadius: 6, paddingHorizontal: 4 },
  segText: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(1,4,9,0.7)", alignItems: "center", justifyContent: "center", padding: PAGE, zIndex: 50 },
  dialog: { width: "100%", maxWidth: 380, backgroundColor: Colors.surface, borderRadius: Radius.card, borderWidth: 1, borderColor: Colors.border, padding: 18, gap: 12 },
  dialogTitle: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.text },
  dialogMsg: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
});

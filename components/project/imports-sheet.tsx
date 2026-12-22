import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Colors, Radius } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";
import { hasImport, IMPORT_GROUPS } from "@/lib/imports";

interface Props {
  visible: boolean;
  source: string;
  onInsert: (line: string) => void;
  onRemove: (line: string) => void;
  onClose: () => void;
}

function ImportsSheetBase({ visible, source, onInsert, onRemove, onClose }: Props) {
  if (!visible) return null;
  return (
    <View style={s.overlay} testID="imports-sheet">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss imports" testID="imports-backdrop" />
      <View style={s.panel}>
        <View style={s.header}>
          <Text style={s.title}>Imports</Text>
          <Pressable testID="imports-close" accessibilityRole="button" accessibilityLabel="Close imports" onPress={onClose} style={s.close}>
            <Ionicons name="close" size={22} color={Colors.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={s.body}>
          {IMPORT_GROUPS.map((g) => (
            <View key={g.id} style={s.group}>
              <Text style={s.groupTitle}>{g.title}</Text>
              {g.hint ? <Text style={s.hint}>{g.hint}</Text> : null}
              {g.items.map((it) => {
                const added = hasImport(source, it.line);
                return (
                  <Pressable
                    key={`${g.id}-${it.line}`}
                    testID={`import-${g.id}-${it.label}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${added ? "Remove" : "Insert"} ${it.line}`}
                    onPress={() => (added ? onRemove(it.line) : onInsert(it.line))}
                    style={s.row}
                  >
                    <View style={s.rowText}>
                      <Text style={s.code}>{it.line}</Text>
                      {it.note ? <Text style={s.hint}>{it.note}</Text> : null}
                    </View>
                    <Ionicons name={added ? "checkmark-circle" : "add-circle-outline"} size={22} color={added ? Colors.success : Colors.accent} />
                  </Pressable>
                );
              })}
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

export const ImportsSheet = memo(ImportsSheetBase);

const s = StyleSheet.create({
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(1,4,9,0.7)", justifyContent: "flex-end", zIndex: 60 },
  panel: { maxHeight: "80%", backgroundColor: Colors.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1, borderColor: Colors.border },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 18, paddingRight: 6 },
  title: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.text, paddingVertical: 12 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { padding: 16, paddingBottom: 32, gap: 18 },
  group: { gap: 8 },
  groupTitle: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.8 },
  hint: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textSecondary },
  row: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: Colors.elevated, borderRadius: Radius.input },
  rowText: { flex: 1, gap: 2 },
  code: { fontFamily: Fonts.mono, fontSize: 13, color: Colors.text },
});

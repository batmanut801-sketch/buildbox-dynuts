import { Ionicons } from "@expo/vector-icons";
import { useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, PanResponder, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Colors } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";

const BUBBLE = 56;

type Props = {
  path: string;
  value: string;
  fontSize: number;
  showImports: boolean;
  showInsert: boolean;
  onChange: (t: string) => void;
  onSelection: (start: number, end: number) => void;
  onImports: () => void;
  onInsert: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClose: () => void;
};

export function FullscreenEditor({ path, value, fontSize, showImports, showInsert, onChange, onSelection, onImports, onInsert, canUndo, canRedo, onUndo, onRedo, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [bubbleOn, setBubbleOn] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pos, setPos] = useState({ x: width - BUBBLE - 16, y: height * 0.55 });
  const start = useRef(pos);
  const posRef = useRef(pos);
  posRef.current = pos;
  const bounds = useRef({ width, height });
  bounds.current = { width, height };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => { start.current = posRef.current; },
        onPanResponderMove: (_e, g) => {
          const b = bounds.current;
          setPos({
            x: Math.min(Math.max(0, start.current.x + g.dx), b.width - BUBBLE),
            y: Math.min(Math.max(0, start.current.y + g.dy), b.height - BUBBLE),
          });
        },
        onPanResponderRelease: (_e, g) => {
          if (Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) setMenuOpen((o) => !o);
        },
      }),
    [],
  );

  const menuLeft = pos.x > width / 2 ? pos.x - 150 : pos.x + BUBBLE + 8;
  const items = [
    showImports ? { key: "imports", label: "Imports", icon: "download-outline" as const, run: onImports } : null,
    showInsert ? { key: "insert", label: "Insert", icon: "construct-outline" as const, run: onInsert } : null,
    { key: "undo", label: "Undo", icon: "arrow-undo-outline" as const, run: onUndo, disabled: !canUndo },
    { key: "redo", label: "Redo", icon: "arrow-redo-outline" as const, run: onRedo, disabled: !canRedo },
  ].filter((i): i is NonNullable<typeof i> => i !== null);

  return (
    <View style={s.root} testID="fullscreen-editor">
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, paddingTop: insets.top }}>
        <View style={s.header}>
          <Text style={s.path} numberOfLines={1}>{path}</Text>
          <View style={s.toggle}>
            <Text style={s.toggleText}>Menu circle</Text>
            <Switch testID="fullscreen-bubble-toggle" accessibilityLabel="Show floating menu circle" value={bubbleOn} onValueChange={(v) => { setBubbleOn(v); if (!v) setMenuOpen(false); }} />
          </View>
          <Pressable testID="fullscreen-done" accessibilityRole="button" accessibilityLabel="Done" onPress={onClose} style={s.done}>
            <Text style={s.doneText}>Done</Text>
          </Pressable>
        </View>
        <TextInput
          testID="fullscreen-code-editor"
          accessibilityLabel={`Edit ${path} full screen`}
          multiline
          value={value}
          onChangeText={onChange}
          onSelectionChange={(e) => onSelection(e.nativeEvent.selection.start, e.nativeEvent.selection.end)}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          textAlignVertical="top"
          placeholder="Empty file"
          placeholderTextColor={Colors.textSecondary}
          style={[s.editor, { fontSize, lineHeight: fontSize * 1.5, paddingBottom: 12 }]}
        />
        <View style={[s.undoRow, { paddingBottom: insets.bottom + 8 }]}>
          <Pressable testID="fullscreen-undo" accessibilityRole="button" accessibilityLabel="Undo" accessibilityState={{ disabled: !canUndo }} disabled={!canUndo} onPress={onUndo} style={[s.undoBtn, !canUndo && s.off]}>
            <Ionicons name="arrow-undo-outline" size={18} color={Colors.accent} />
            <Text style={s.menuText}>Undo</Text>
          </Pressable>
          <Pressable testID="fullscreen-redo" accessibilityRole="button" accessibilityLabel="Redo" accessibilityState={{ disabled: !canRedo }} disabled={!canRedo} onPress={onRedo} style={[s.undoBtn, !canRedo && s.off]}>
            <Ionicons name="arrow-redo-outline" size={18} color={Colors.accent} />
            <Text style={s.menuText}>Redo</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      {bubbleOn ? (
        <>
          {menuOpen ? (
            <View style={[s.menu, { left: Math.max(8, menuLeft), top: Math.max(insets.top, Math.min(pos.y - (items.length - 1) * 24, height - items.length * 44 - 24)) }]} testID="fullscreen-bubble-menu">
              {items.map((i) => (
                <Pressable key={i.key} testID={`fullscreen-menu-${i.key}`} accessibilityRole="button" accessibilityState={{ disabled: !!i.disabled }} disabled={!!i.disabled} onPress={() => { setMenuOpen(false); i.run(); }} style={[s.menuItem, i.disabled && { opacity: 0.4 }]}>
                  <Ionicons name={i.icon} size={18} color={Colors.accent} />
                  <Text style={s.menuText}>{i.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View testID="fullscreen-bubble" accessibilityRole="button" accessibilityLabel="Floating menu" style={[s.bubble, { left: pos.x, top: pos.y }]} {...responder.panHandlers}>
            <Ionicons name={menuOpen ? "close" : "apps"} size={26} color="#fff" />
          </View>
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: Colors.bg, zIndex: 50 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, minHeight: 52, borderBottomWidth: 1, borderBottomColor: Colors.border },
  path: { flex: 1, fontFamily: Fonts.mono, fontSize: 12, color: Colors.textSecondary },
  toggle: { flexDirection: "row", alignItems: "center", gap: 6 },
  toggleText: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.textSecondary },
  done: { minHeight: 44, minWidth: 56, alignItems: "flex-end", justifyContent: "center" },
  doneText: { fontFamily: Fonts.semiBold, fontSize: 16, color: Colors.accent },
  undoRow: { flexDirection: "row", gap: 8, padding: 8, borderTopWidth: 1, borderTopColor: Colors.border },
  undoBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  off: { opacity: 0.4 },
  editor: { flex: 1, backgroundColor: "#010409", padding: 12, color: Colors.text, fontFamily: Fonts.mono },
  bubble: { position: "absolute", width: BUBBLE, height: BUBBLE, borderRadius: BUBBLE / 2, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px rgba(0,0,0,0.4)", elevation: 6 },
  menu: { position: "absolute", width: 142, backgroundColor: Colors.elevated, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 4, boxShadow: "0 4px 14px rgba(0,0,0,0.4)", elevation: 6 },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 10 },
  menuText: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.text },
});

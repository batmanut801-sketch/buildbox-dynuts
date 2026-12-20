import { Ionicons } from "@expo/vector-icons";
import { memo, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { Colors, Radius } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";
import { buildCtor, buildGroup, buildHook, validateHook, type SnippetKind } from "@/lib/tweakSnippets";

export type InsertWhere = "cursor" | "section" | "marker";

interface Props {
  visible: boolean;
  hasMarker: boolean;
  onInsert: (text: string, where: InsertWhere) => void;
  onClose: () => void;
}

const KINDS: { id: SnippetKind; label: string }[] = [
  { id: "custom", label: "Custom Code" },
  { id: "hook", label: "%hook" },
  { id: "ctor", label: "%ctor" },
  { id: "group", label: "%group" },
];

function TweakBuilderSheetBase({ visible, hasMarker, onInsert, onClose }: Props) {
  const [kind, setKind] = useState<SnippetKind>("custom");
  const [className, setClassName] = useState("");
  const [method, setMethod] = useState("-(void)viewDidLoad");
  const [callOrig, setCallOrig] = useState(true);
  const [logCall, setLogCall] = useState(false);
  const [body, setBody] = useState("");
  const [groupName, setGroupName] = useState("");
  const [picked, setWhere] = useState<InsertWhere | null>(null);
  const where: InsertWhere = picked === "marker" && !hasMarker ? "cursor" : picked ?? (hasMarker ? "marker" : "cursor");
  const [error, setError] = useState<string | null>(null);

  if (!visible) return null;

  const build = (): string | null => {
    if (kind === "hook") {
      const input = { className, method, callOrig, logCall };
      const msg = validateHook(input);
      if (msg) { setError(msg); return null; }
      return buildHook(input);
    }
    if (kind === "ctor") return buildCtor(body);
    if (kind === "group") {
      const g = buildGroup(groupName);
      if (!g) { setError("Enter a valid group name, like MyGroup."); return null; }
      return g;
    }
    if (body.trim() === "") { setError("Type the code you want to insert."); return null; }
    return `${body.replace(/\s+$/, "")}\n`;
  };

  const submit = () => {
    setError(null);
    const text = build();
    if (text === null) return;
    onInsert(text, where);
    onClose();
  };

  return (
    <View style={s.overlay} testID="tweak-builder-sheet">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss code builder" testID="tweak-builder-backdrop" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.kav}>
        <View style={s.panel}>
          <View style={s.header}>
            <Text style={s.title}>Insert code</Text>
            <Pressable testID="tweak-builder-close" accessibilityRole="button" accessibilityLabel="Close code builder" onPress={onClose} style={s.close}>
              <Ionicons name="close" size={22} color={Colors.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
            <View style={s.chips}>
              {KINDS.map((k) => (
                <Pressable key={k.id} testID={`tb-kind-${k.id}`} accessibilityRole="button" accessibilityState={{ selected: kind === k.id }}
                  onPress={() => { setKind(k.id); setError(null); }} style={[s.chip, kind === k.id && s.chipOn]}>
                  <Text style={[s.chipText, kind === k.id && { color: Colors.text }]}>{k.label}</Text>
                </Pressable>
              ))}
            </View>

            {kind === "hook" ? (
              <>
                <Text style={s.label}>Class</Text>
                <TextInput testID="tb-class" accessibilityLabel="Class name" value={className} onChangeText={setClassName} placeholder="SBHomeScreenViewController" placeholderTextColor={Colors.textSecondary} autoCapitalize="none" autoCorrect={false} style={s.input} />
                <Text style={s.label}>Method</Text>
                <TextInput testID="tb-method" accessibilityLabel="Method signature" value={method} onChangeText={setMethod} placeholder="-(void)viewDidLoad" placeholderTextColor={Colors.textSecondary} autoCapitalize="none" autoCorrect={false} style={s.input} />
                <View style={s.switchRow}>
                  <Text style={s.switchLabel}>Call original (%orig)</Text>
                  <Switch testID="tb-orig" value={callOrig} onValueChange={setCallOrig} />
                </View>
                <View style={s.switchRow}>
                  <Text style={s.switchLabel}>Add NSLog line</Text>
                  <Switch testID="tb-log" value={logCall} onValueChange={setLogCall} />
                </View>
              </>
            ) : null}

            {kind === "group" ? (
              <>
                <Text style={s.label}>Group name</Text>
                <TextInput testID="tb-group" accessibilityLabel="Group name" value={groupName} onChangeText={setGroupName} placeholder="MyGroup" placeholderTextColor={Colors.textSecondary} autoCapitalize="none" autoCorrect={false} style={s.input} />
              </>
            ) : null}

            {kind === "ctor" || kind === "custom" ? (
              <>
                <Text style={s.label}>{kind === "ctor" ? "Code inside %ctor (optional)" : "Your code"}</Text>
                <TextInput testID="tb-body" accessibilityLabel="Code" value={body} onChangeText={setBody} multiline placeholder={kind === "ctor" ? 'NSLog(@"[Tweak] loaded");' : "Type or paste code"} placeholderTextColor={Colors.textSecondary} autoCapitalize="none" autoCorrect={false} spellCheck={false} textAlignVertical="top" style={[s.input, s.multi]} />
              </>
            ) : null}

            <Text style={s.label}>Insert at</Text>
            <View style={s.chips}>
              {hasMarker ? (
                <Pressable testID="tb-where-marker" accessibilityRole="button" accessibilityState={{ selected: where === "marker" }} onPress={() => setWhere("marker")} style={[s.chip, where === "marker" && s.chipOn]}>
                  <Text style={[s.chipText, where === "marker" && { color: Colors.text }]}>At marker</Text>
                </Pressable>
              ) : null}
              <Pressable testID="tb-where-cursor" accessibilityRole="button" accessibilityState={{ selected: where === "cursor" }} onPress={() => setWhere("cursor")} style={[s.chip, where === "cursor" && s.chipOn]}>
                <Text style={[s.chipText, where === "cursor" && { color: Colors.text }]}>Cursor</Text>
              </Pressable>
              <Pressable testID="tb-where-section" accessibilityRole="button" accessibilityState={{ selected: where === "section" }} onPress={() => setWhere("section")} style={[s.chip, where === "section" && s.chipOn]}>
                <Text style={[s.chipText, where === "section" && { color: Colors.text }]}>Before %ctor / end</Text>
              </Pressable>
            </View>

            {error ? <Text selectable style={s.error} testID="tb-error">{error}</Text> : null}
            <Pressable testID="tb-insert" accessibilityRole="button" onPress={submit} style={s.cta}>
              <Ionicons name="add-circle-outline" size={20} color="#fff" />
              <Text style={s.ctaText}>Insert into Tweak</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

export const TweakBuilderSheet = memo(TweakBuilderSheetBase);

const s = StyleSheet.create({
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(1,4,9,0.7)", justifyContent: "flex-end", zIndex: 60 },
  kav: { maxHeight: "90%" },
  panel: { backgroundColor: Colors.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1, borderColor: Colors.border, flexShrink: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 18, paddingRight: 6 },
  title: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.text, paddingVertical: 12 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { padding: 16, paddingBottom: 32, gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", borderRadius: Radius.input, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.elevated },
  chipOn: { borderColor: Colors.accent, backgroundColor: "rgba(47,129,247,0.14)" },
  chipText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textSecondary },
  label: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.8, marginTop: 4 },
  input: { minHeight: 48, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.input, backgroundColor: Colors.elevated, color: Colors.text, paddingHorizontal: 12, fontFamily: Fonts.mono, fontSize: 14 },
  multi: { minHeight: 120, paddingVertical: 10 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  switchLabel: { flex: 1, fontFamily: Fonts.regular, fontSize: 14, color: Colors.text },
  error: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.danger },
  cta: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.accent, borderRadius: Radius.input, marginTop: 6 },
  ctaText: { fontFamily: Fonts.semiBold, fontSize: 15, color: "#fff" },
});

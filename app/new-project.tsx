import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card, ErrorBanner, Field, SectionTitle } from "@/components/ui";
import { Colors, PAGE, Radius } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";
import { BUNDLE_PREFIXES, bundleFor, IOS_VERSIONS, NAME_IDEAS, QuickFill } from "@/components/quick-fill";
import { validateIosVersion } from "@/lib/syncMeta";
import { fileOrderFor, makeFiles, presetBase, slug, validateBundle, validateName } from "@/lib/templates";
import { useAppStore } from "@/store/useAppStore";
import type { PresetId } from "@/store/types";

export default function NewProject() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const settings = useAppStore((st) => st.settings);
  const presets = useAppStore((st) => st.presets);
  const addProject = useAppStore((st) => st.addProject);
  const [name, setName] = useState("");
  const [bundleId, setBundleId] = useState(`${settings.bundlePrefix.trim().replace(/\.$/, "")}.`);
  const [bundleTouched, setBundleTouched] = useState(false);
  const [preset, setPreset] = useState<PresetId>("theos");
  const [note, setNote] = useState("");
  const prefixes = [...new Set([settings.bundlePrefix.trim().replace(/\.$/, ""), ...BUNDLE_PREFIXES].filter(Boolean))];
  const [ios, setIos] = useState(settings.sdk);
  const [submitted, setSubmitted] = useState(false);
  const [fail, setFail] = useState<string | null>(null);

  const onName = (v: string) => {
    setName(v);
    if (!bundleTouched) setBundleId(`${settings.bundlePrefix.trim().replace(/\.$/, "")}.${slug(v).toLowerCase()}`);
  };
  const nameErr = submitted ? validateName(name) : null;
  const bundleErr = submitted ? validateBundle(bundleId) : null;

  const create = () => {
    setSubmitted(true);
    if (validateName(name) || validateBundle(bundleId) || validateIosVersion(ios)) return;
    try {
      const files = makeFiles({ name: name.trim(), bundleId: bundleId.trim(), preset: presetBase(preset, presets), settings: { ...settings, sdk: ios.trim() } });
      addProject({ name: name.trim(), bundleId: bundleId.trim(), preset, files, branch: settings.branch, note: note.trim() });
      router.back();
    } catch (e) {
      console.error("Create project failed", e);
      setFail("The project could not be created. Try again.");
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: Colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[s.header, { paddingTop: Platform.OS === "web" ? 16 : Math.max(insets.top, 16) }]}>
        <Pressable testID="cancel-btn" accessibilityRole="button" onPress={() => router.back()} hitSlop={10} style={s.hbtn}><Text style={s.cancel}>Cancel</Text></Pressable>
        <Text style={s.htitle}>New Project</Text>
        <Pressable testID="create-btn" accessibilityRole="button" onPress={create} hitSlop={10} style={[s.hbtn, { alignItems: "flex-end" }]}><Text style={s.create}>Create</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: PAGE, gap: 18, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        {fail ? <ErrorBanner message={fail} /> : null}
        <Field testID="name-input" label="Project Name" value={name} onChangeText={onName} placeholder="MyFirstTweak" error={nameErr} />
        <QuickFill testID="qf-name" options={NAME_IDEAS} value={name} onPick={onName} />
        <Field testID="bundle-input" label="Bundle ID" value={bundleId} onChangeText={(v) => { setBundleTouched(true); setBundleId(v); }} placeholder="com.example.myfirsttweak" error={bundleErr} style={{ fontFamily: Fonts.mono }} />
        <QuickFill testID="qf-prefix" mono options={prefixes} onPick={(p) => { setBundleTouched(true); setBundleId(bundleFor(p, slug(name || "tweak"))); }} />
        <Field testID="ios-input" label="iOS Version" value={ios} onChangeText={setIos} placeholder="16.5" error={submitted ? validateIosVersion(ios) : null} keyboardType="numbers-and-punctuation" style={{ fontFamily: Fonts.mono }} />
        <QuickFill testID="qf-ios" mono options={IOS_VERSIONS} value={ios} onPick={setIos} />
        <Field testID="note-input" label="Note" value={note} onChangeText={setNote} placeholder="What does this project do?" multiline autoCapitalize="sentences" autoCorrect style={{ minHeight: 80, textAlignVertical: "top" }} />
        <View style={{ gap: 8 }}>
          <SectionTitle>Preset</SectionTitle>
          <View style={s.grid}>
            {presets.length === 0 ? <Text style={s.presetBlurb}>No presets yet. Add one in Settings.</Text> : null}
            {presets.map((p) => {
              const active = p.id === preset;
              return (
                <Pressable key={p.id} testID={`preset-${p.id}`} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setPreset(p.id)}
                  style={[s.preset, active && { borderColor: Colors.accent, backgroundColor: "rgba(47,129,247,0.12)" }]}>
                  <Text style={s.presetName}>{p.label}</Text>
                  <Text style={s.presetBlurb}>{p.blurb}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <SectionTitle>Files that will be generated</SectionTitle>
          <Card style={{ gap: 10 }}>
            {fileOrderFor(name).map((f) => (
              <View key={f} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Ionicons name="document-text-outline" size={18} color={Colors.accent} />
                <Text style={s.file} numberOfLines={1}>{f}</Text>
              </View>
            ))}
          </Card>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: PAGE, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  hbtn: { minWidth: 70, minHeight: 44, justifyContent: "center" },
  htitle: { flex: 1, textAlign: "center", fontFamily: Fonts.semiBold, fontSize: 17, color: Colors.text },
  cancel: { fontFamily: Fonts.regular, fontSize: 16, color: Colors.textSecondary },
  create: { fontFamily: Fonts.semiBold, fontSize: 16, color: Colors.accent },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  preset: { flexBasis: "47%", flexGrow: 1, minHeight: 72, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.card, padding: 12, gap: 4 },
  presetName: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.text },
  presetBlurb: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textSecondary },
  file: { flex: 1, fontFamily: Fonts.mono, fontSize: 13, color: Colors.text },
});

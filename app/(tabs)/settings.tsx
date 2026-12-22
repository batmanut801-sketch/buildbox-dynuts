import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Badge, Button, Card, ConfirmSheet, ErrorBanner, Field, SectionTitle, Segmented, styles } from "@/components/ui";
import { Colors, PAGE } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";
import { backupFileName, createBackup, parseBackup, type BackupData } from "@/lib/backup";
import { getViewer } from "@/lib/github";
import { pickBackupText, shareBytes } from "@/lib/transfer";
import { useKeyStore } from "@/store/keyStore";
import { useAppStore } from "@/store/useAppStore";
import { BASE_OPTIONS, validatePresetName } from "@/lib/templates";
import type { BuiltinPresetId, PresetDef, Settings } from "@/store/types";

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const token = useKeyStore((k) => k.token);
  const saveKey = useKeyStore((k) => k.save);
  const clearKey = useKeyStore((k) => k.clear);
  const settings = useAppStore((st) => st.settings);
  const setSettings = useAppStore((st) => st.setSettings);
  const [input, setInput] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const presets = useAppStore((st) => st.presets);
  const addPreset = useAppStore((st) => st.addPreset);
  const updatePreset = useAppStore((st) => st.updatePreset);
  const removePreset = useAppStore((st) => st.removePreset);
  const [editing, setEditing] = useState<PresetDef | "new" | null>(null);
  const [pLabel, setPLabel] = useState("");
  const [pBlurb, setPBlurb] = useState("");
  const [pBase, setPBase] = useState<BuiltinPresetId>("blank");
  const [pErr, setPErr] = useState<string | null>(null);
  const [delPreset, setDelPreset] = useState<PresetDef | null>(null);

  const openPreset = (p: PresetDef | "new") => {
    setEditing(p);
    setPErr(null);
    setPLabel(p === "new" ? "" : p.label);
    setPBlurb(p === "new" ? "" : p.blurb);
    setPBase(p === "new" ? "blank" : p.base);
  };
  const savePreset = () => {
    if (!editing) return;
    const err = validatePresetName(pLabel, presets, editing === "new" ? undefined : editing.id);
    if (err) { setPErr(err); return; }
    try {
      if (editing === "new") addPreset(pLabel, pBlurb, pBase);
      else updatePreset(editing.id, editing.custom ? { label: pLabel, blurb: pBlurb, base: pBase } : { label: pLabel, blurb: pBlurb });
      setEditing(null);
    } catch (e) {
      console.error("Save preset failed", e);
      setPErr("The preset could not be saved.");
    }
  };

  const projects = useAppStore((st) => st.projects);
  const replaceAll = useAppStore((st) => st.replaceAll);
  const [bkBusy, setBkBusy] = useState<"backup" | "restore" | null>(null);
  const [bkErr, setBkErr] = useState<string | null>(null);
  const [bkNote, setBkNote] = useState<string | null>(null);
  const [pending, setPending] = useState<BackupData | null>(null);

  const onBackup = async () => {
    setBkErr(null);
    setBkNote(null);
    setBkBusy("backup");
    try {
      const text = createBackup(projects, settings, token);
      await shareBytes(backupFileName(), new TextEncoder().encode(text), "application/json", "public.json");
      setBkNote(`Backup of ${projects.length} ${projects.length === 1 ? "project" : "projects"} exported.`);
    } catch (e) {
      console.error("Backup failed", e);
      setBkErr(e instanceof Error ? e.message : "The backup could not be exported.");
    } finally {
      setBkBusy(null);
    }
  };

  const onPickRestore = async () => {
    setBkErr(null);
    setBkNote(null);
    setBkBusy("restore");
    try {
      const text = await pickBackupText();
      if (text !== null) setPending(parseBackup(text));
    } catch (e) {
      console.error("Restore read failed", e);
      setBkErr(e instanceof Error ? e.message : "The backup could not be read.");
    } finally {
      setBkBusy(null);
    }
  };

  const onConfirmRestore = async () => {
    const data = pending;
    setPending(null);
    if (!data) return;
    try {
      replaceAll(data.projects, data.settings);
      if (data.githubKey) await saveKey(data.githubKey);
      else await clearKey();
      setBkNote(`Restored ${data.projects.length} ${data.projects.length === 1 ? "project" : "projects"}, settings and ${data.githubKey ? "the GitHub key" : "no GitHub key"}.`);
    } catch (e) {
      console.error("Restore failed", e);
      setBkErr("The backup was loaded, but the GitHub key could not be saved on this phone.");
    }
  };

  const configured = !!token;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings({ [k]: v } as Partial<Settings>);

  const onSave = async () => {
    const t = input.trim();
    setNote(null);
    if (!t) return setErr("Enter a GitHub personal access token first.");
    setErr(null);
    setBusy(true);
    try {
      await saveKey(t);
      setInput("");
      try {
        const login = await getViewer(t);
        setNote(`Key saved. Signed in to GitHub as ${login}.`);
      } catch (e) {
        console.error("Key check failed", e);
        setNote(`Key saved on this phone, but GitHub did not confirm it: ${e instanceof Error ? e.message : "unknown error"}`);
      }
    } catch (e) {
      console.error("Save key failed", e);
      setErr("The key could not be saved on this phone.");
    } finally {
      setBusy(false);
    }
  };

  const onClear = async () => {
    setErr(null);
    try {
      await clearKey();
      setInput("");
      setNote("Key cleared.");
    } catch (e) {
      console.error("Clear key failed", e);
      setErr("The key could not be cleared.");
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: Colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: PAGE, paddingTop: insets.top + 8, paddingBottom: 32, gap: 20 }} keyboardShouldPersistTaps="handled">
        <Text style={s.title}>Settings</Text>

        <Card>
          <View style={s.row}>
            <Text style={s.cardTitle} testID="key-status">Key Status: {configured ? "Configured" : "Not Set"}</Text>
            <Badge label={configured ? "Configured" : "Not Set"} color={configured ? "#238636" : "#57606A"} />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={s.label}>GitHub Personal Access Token</Text>
            <View style={s.inputRow}>
              <TextInput testID="token-input" value={input} onChangeText={setInput} secureTextEntry={!show} placeholder={configured ? "Enter a new token to replace" : "ghp_..."}
                placeholderTextColor={Colors.textSecondary} autoCapitalize="none" autoCorrect={false}
                style={[styles.input, { flex: 1, fontFamily: Fonts.mono }]} accessibilityLabel="GitHub Personal Access Token" />
              <Pressable testID="toggle-token" accessibilityRole="button" accessibilityLabel={show ? "Hide token" : "Show token"} onPress={() => setShow((v) => !v)} style={s.eye}>
                <Ionicons name={show ? "eye-off" : "eye"} size={20} color={Colors.textSecondary} />
              </Pressable>
            </View>
          </View>
          {err ? <ErrorBanner message={err} /> : null}
          {note ? <Text style={s.note} selectable testID="key-note">{note}</Text> : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}><Button label="Save Key" onPress={onSave} loading={busy} testID="save-key" /></View>
            <View style={{ flex: 1 }}><Button label="Clear Key" variant="danger" onPress={onClear} disabled={!configured} testID="clear-key" /></View>
          </View>
          <Text style={s.hint}>Needs the repo and workflow scopes. Stored in this phone's secure storage.</Text>
        </Card>

        <View style={{ gap: 10 }}>
          <SectionTitle>Project Defaults</SectionTitle>
          <Card>
            <Field label="Default Maintainer" testID="maintainer-input" value={settings.maintainer} onChangeText={(v) => set("maintainer", v)} placeholder="Your Name <you@example.com>" />
            <Field label="Default Bundle Prefix" testID="prefix-input" value={settings.bundlePrefix} onChangeText={(v) => set("bundlePrefix", v)} placeholder="com.example" style={{ fontFamily: Fonts.mono }} />
            <View style={{ gap: 6 }}>
              <Text style={s.label}>Target Architecture</Text>
              <Segmented testID="arch" value={settings.arch} onChange={(v) => set("arch", v)} options={[{ value: "arm64", label: "arm64" }, { value: "arm64e", label: "arm64e" }, { value: "arm64 arm64e", label: "Both" }]} />
            </View>
            <Field label="iOS SDK Target" testID="sdk-input" value={settings.sdk} onChangeText={(v) => set("sdk", v)} placeholder="16.5" keyboardType="numbers-and-punctuation" style={{ fontFamily: Fonts.mono }} />
          </Card>
        </View>

        <View style={{ gap: 10 }}>
          <SectionTitle>GitHub Sync</SectionTitle>
          <Card>
            <Field label="Default Git Branch" testID="branch-input" value={settings.branch} onChangeText={(v) => set("branch", v)} placeholder="main" style={{ fontFamily: Fonts.mono }} />
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.cardTitle}>Confirm Before Push</Text>
                <Text style={s.hint}>Ask before sending local changes to GitHub.</Text>
              </View>
              <Switch testID="confirm-push" value={settings.confirmBeforePush} onValueChange={(v) => set("confirmBeforePush", v)} trackColor={{ true: Colors.accent, false: Colors.elevated }} />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={s.label}>Build Refresh Interval</Text>
              <Segmented testID="poll" value={settings.pollSeconds} onChange={(v) => set("pollSeconds", v)} options={[{ value: 15, label: "15 s" }, { value: 30, label: "30 s" }, { value: 60, label: "60 s" }]} />
            </View>
          </Card>
        </View>

        <View style={{ gap: 10 }}>
          <SectionTitle>Editor</SectionTitle>
          <Card>
            <Text style={s.label}>Editor Font Size</Text>
            <Segmented testID="font" value={settings.fontSize} onChange={(v) => set("fontSize", v)} options={[{ value: 12, label: "12px" }, { value: 14, label: "14px" }, { value: 16, label: "16px" }]} />
            <Text style={[s.code, { fontSize: settings.fontSize }]}>%hook SpringBoard</Text>
          </Card>
        </View>
        <View style={{ gap: 10 }}>
          <SectionTitle>Presets</SectionTitle>
          <Card>
            {presets.map((p) => (
              <View key={p.id} style={s.row}>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle} testID={`preset-label-${p.id}`}>{p.label}</Text>
                  <Text style={s.hint}>{p.blurb || "No description"}</Text>
                </View>
                <Pressable testID={`edit-preset-${p.id}`} accessibilityRole="button" accessibilityLabel={`Edit ${p.label}`} onPress={() => openPreset(p)} hitSlop={6} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name="create-outline" size={20} color={Colors.accent} />
                </Pressable>
                {p.custom ? (
                  <Pressable testID={`delete-preset-${p.id}`} accessibilityRole="button" accessibilityLabel={`Delete ${p.label}`} onPress={() => setDelPreset(p)} hitSlop={6} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {editing ? (
              <View style={{ gap: 10 }}>
                <Field label="Preset Name" testID="preset-name-input" value={pLabel} onChangeText={setPLabel} placeholder="My Preset" autoCapitalize="words" error={pErr} />
                <Field label="Description" testID="preset-blurb-input" value={pBlurb} onChangeText={setPBlurb} placeholder="What is it for?" autoCapitalize="sentences" />
                {editing === "new" || editing.custom ? (
                  <View style={{ gap: 6 }}>
                    <Text style={s.label}>Starts From</Text>
                    <Segmented testID="preset-base" value={pBase} onChange={setPBase} options={BASE_OPTIONS.map((o) => ({ value: o.value, label: o.label.split(" ")[0] }))} />
                  </View>
                ) : null}
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}><Button label="Cancel" variant="secondary" onPress={() => setEditing(null)} testID="preset-cancel" /></View>
                  <View style={{ flex: 1 }}><Button label="Save" onPress={savePreset} testID="preset-save" /></View>
                </View>
              </View>
            ) : (
              <Button label="Add Preset" icon="add" variant="secondary" onPress={() => openPreset("new")} testID="add-preset" />
            )}
          </Card>
        </View>
        <View style={{ gap: 10 }}>
          <SectionTitle>Backup & Restore</SectionTitle>
          <Card>
            <Text style={s.hint}>A backup file holds all projects and their files, your settings and your GitHub key. Keep it somewhere private.</Text>
            {bkErr ? <ErrorBanner message={bkErr} /> : null}
            {bkNote ? <Text style={s.note} selectable testID="backup-note">{bkNote}</Text> : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}><Button label="Back Up" icon="cloud-upload-outline" onPress={onBackup} loading={bkBusy === "backup"} testID="backup-btn" /></View>
              <View style={{ flex: 1 }}><Button label="Restore" icon="cloud-download-outline" variant="secondary" onPress={onPickRestore} loading={bkBusy === "restore"} testID="restore-btn" /></View>
            </View>
          </Card>
        </View>
        <Text style={s.hint}>Changes to defaults save automatically.</Text>
      </ScrollView>
      <View style={[s.footer, { paddingBottom: 8 }]} pointerEvents="none">
        <Text style={s.footerText} testID="made-by-footer" selectable={false}>Made by Frankie U.S.A</Text>
      </View>
      <ConfirmSheet visible={pending !== null} title="Restore backup?"
          message={`This replaces all projects, settings and the GitHub key on this phone with the backup's ${pending?.projects.length ?? 0} ${pending?.projects.length === 1 ? "project" : "projects"}.`}
          confirmLabel="Restore" destructive onCancel={() => setPending(null)} onConfirm={onConfirmRestore} />
      <ConfirmSheet visible={delPreset !== null} title="Delete preset?"
          message={`"${delPreset?.label ?? ""}" will be removed from New Project. Existing projects keep their files.`}
          confirmLabel="Delete" destructive onCancel={() => setDelPreset(null)}
          onConfirm={() => { if (delPreset) removePreset(delPreset.id); setDelPreset(null); }} />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  footer: { alignItems: "center", paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border, backgroundColor: Colors.bg },
  footerText: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },
  title: { fontFamily: Fonts.bold, fontSize: 34, color: Colors.text },
  row: { flexDirection: "row", alignItems: "center", gap: 10, justifyContent: "space-between" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  eye: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.text, flexShrink: 1 },
  label: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },
  hint: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textSecondary },
  note: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.success },
  code: { fontFamily: Fonts.mono, color: Colors.text, backgroundColor: Colors.bg, padding: 10, borderRadius: 8 },
});

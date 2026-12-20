import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Badge, Button, ConfirmSheet, EmptyState, ErrorBanner } from "@/components/ui";
import { unpackProject } from "@/lib/archive";
import { pickArchive } from "@/lib/transfer";
import { Colors, PAGE, Radius } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";
import { formatDateTime, presetLabel } from "@/lib/templates";
import { retryLoading, retrySaving, useAppStore } from "@/store/useAppStore";
import { useStorageStatus } from "@/store/storage";
import type { Project } from "@/store/types";

const PRESET_STYLE: Record<string, { color: string }> = {
  theos: { color: "#3B82F6" },
  substrate: { color: "#3B82F6" },
  minimal: { color: "#3B82F6" },
  blank: { color: "#6B7280" },
};

function ProjectRow({ p, onOpen, onDelete }: { p: Project; onOpen: (id: string) => void; onDelete: (p: Project) => void }) {
  const st = PRESET_STYLE[p.preset] ?? { color: "#3B82F6" };
  const presets = useAppStore((x) => x.presets);
  const count = Object.keys(p.files).length;
  return (
    <View>
    <Pressable testID={`project-row-${p.name}`} accessibilityRole="button" accessibilityLabel={`Open ${p.name}`} onPress={() => onOpen(p.id)}>
      <View style={[s.card, { borderLeftColor: st.color, borderLeftWidth: 5 }]}>
        <View style={s.top}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.name} numberOfLines={1}>{p.name}</Text>
            {p.note ? <Text style={s.note} numberOfLines={2} testID={`project-note-${p.name}`}>{p.note}</Text> : null}
            <Text style={s.bundleLabel}>Bundle ID:</Text>
            <Text style={s.bundle} numberOfLines={1}>{p.bundleId}</Text>
            <Badge label={presetLabel(p.preset, presets)} color={st.color} />
          </View>
          <Ionicons name="chevron-forward" size={22} color={st.color} style={{ marginRight: 36 }} />
        </View>
        <View style={s.divider} />
        <View style={s.footer}>
          <Ionicons name="time-outline" size={18} color={Colors.textSecondary} />
          <Text style={s.footText} numberOfLines={1}>Edited {formatDateTime(p.updatedAt)} · {count} {count === 1 ? "file" : "files"}</Text>
        </View>
      </View>
    </Pressable>
    <Pressable testID={`delete-row-${p.name}`} accessibilityRole="button" accessibilityLabel={`Delete ${p.name}`} onPress={() => onDelete(p)} style={s.rowDelete}>
      <Ionicons name="trash-outline" size={20} color={Colors.danger} />
    </Pressable>
    </View>
  );
}

export default function ProjectsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const projects = useAppStore((st) => st.projects);
  const phase = useStorageStatus((st) => st.phase);
  const saveFailed = useStorageStatus((st) => st.saveFailed);
  const [query, setQuery] = useState("");
  const addProject = useAppStore((st) => st.addProject);
  const removeProject = useAppStore((st) => st.removeProject);
  const [toDelete, setToDelete] = useState<Project | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const settings = useAppStore((st) => st.settings);

  const importArchive = async () => {
    setImportErr(null);
    setImporting(true);
    try {
      const picked = await pickArchive();
      if (!picked) return;
      const imp = unpackProject(picked.bytes, picked.name);
      const id = addProject({ name: imp.name, bundleId: imp.bundleId, preset: imp.preset, files: imp.files, branch: imp.branch ?? settings.branch });
      router.push({ pathname: "/project/[id]", params: { id } });
    } catch (e) {
      console.error("Import failed", e);
      setImportErr(e instanceof Error ? e.message : "Could not import that archive.");
    } finally {
      setImporting(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [...projects].sort((a, b) => b.updatedAt - a.updatedAt);
    return q ? list.filter((p) => p.name.toLowerCase().includes(q) || p.bundleId.toLowerCase().includes(q)) : list;
  }, [projects, query]);

  const open = (id: string) => router.push({ pathname: "/project/[id]", params: { id } });
  const create = () => router.push("/new-project");

  return (
    <View style={[s.screen, { paddingTop: insets.top + 8 }]}>
      <View style={s.header}>
        <Text style={s.title}>Projects</Text>
        <Pressable testID="new-project-btn" accessibilityRole="button" accessibilityLabel="New Project" onPress={create} style={s.newBtn}>
          <Ionicons name="add" size={22} color="#fff" />
          <Text style={s.newText}>New Project</Text>
        </Pressable>
      </View>
      <View style={s.search}>
        <Ionicons name="search" size={20} color={Colors.textSecondary} />
        <TextInput testID="search-input" value={query} onChangeText={setQuery} placeholder="Search projects..." placeholderTextColor={Colors.textSecondary}
          style={s.searchInput} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Search projects" />
        {query ? (
          <Pressable onPress={() => setQuery("")} hitSlop={10} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={18} color={Colors.textSecondary} /></Pressable>
        ) : null}
      </View>
      <View style={s.actions}>
        <View style={{ flex: 1 }}><Button label="Import archive" icon="archive-outline" variant="secondary" onPress={importArchive} loading={importing} testID="import-archive-btn" /></View>
        <View style={{ flex: 1 }}><Button label="Sync GitHub" icon="logo-github" variant="secondary" onPress={() => router.push("/sync-repos")} testID="sync-github-btn" /></View>
      </View>
      {importErr ? <View style={{ marginTop: 12 }}><ErrorBanner message={importErr} /></View> : null}
      {saveFailed ? <View style={{ marginTop: 12 }}><ErrorBanner message="Your latest changes could not be saved on this phone." onRetry={retrySaving} /></View> : null}
      {phase === "loading" ? (
        <View style={s.center}><ActivityIndicator color={Colors.accent} /></View>
      ) : phase === "error" ? (
        <View style={{ marginTop: 16 }}><ErrorBanner message="Saved projects could not be loaded." onRetry={retryLoading} /></View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <ProjectRow p={item} onOpen={open} onDelete={setToDelete} />}
          contentContainerStyle={{ gap: 14, paddingTop: 16, paddingBottom: 24, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            projects.length === 0 ? (
              <EmptyState icon="folder-open-outline" title="No projects yet" body="Create a dylib project from a preset to get Tweak.x, control, filter plist, Makefile and a build workflow."
                action={<Button label="New Project" icon="add" onPress={create} testID="empty-new-project" />} />
            ) : (
              <EmptyState icon="search" title="No matches" body={`No project matches “${query.trim()}”.`} />
            )
          }
        />
      )}
      <ConfirmSheet
        visible={toDelete !== null}
        title="Delete project?"
        message={`“${toDelete?.name ?? ""}” and its local files will be removed from this phone. The GitHub repository is not touched.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) removeProject(toDelete.id);
          setToDelete(null);
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, paddingHorizontal: PAGE },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  title: { fontFamily: Fonts.bold, fontSize: 34, color: Colors.text },
  newBtn: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: Colors.accent, paddingHorizontal: 14, borderRadius: 12 },
  newText: { fontFamily: Fonts.semiBold, fontSize: 15, color: "#fff" },
  actions: { flexDirection: "row", gap: 10, marginBottom: 12 },
  rowDelete: { position: "absolute", right: 8, top: 8, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  search: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.card, paddingHorizontal: 12 },
  searchInput: { flex: 1, color: Colors.text, fontFamily: Fonts.regular, fontSize: 16, minHeight: 44 },
  card: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: 16, padding: 14 },
  top: { flexDirection: "row", alignItems: "center", gap: 14 },
  name: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.text },
  bundleLabel: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textSecondary },
  bundle: { fontFamily: Fonts.mono, fontSize: 13, color: Colors.text, marginTop: -4 },
  note: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.text },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 12 },
  footer: { flexDirection: "row", alignItems: "center", gap: 8 },
  footText: { flex: 1, fontFamily: Fonts.regular, fontSize: 14, color: Colors.textSecondary },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});

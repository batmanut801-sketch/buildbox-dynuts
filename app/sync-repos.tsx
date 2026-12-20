import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, EmptyState, ErrorBanner } from "@/components/ui";
import { Colors, PAGE, Radius } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";
import * as gh from "@/lib/github";
import { useKeyStore } from "@/store/keyStore";
import { useAppStore } from "@/store/useAppStore";

const bundleFrom = (files: Record<string, string>, fallback: string): string =>
  files.control?.match(/^Package:\s*(\S+)/m)?.[1] ??
  files["Info.plist"]?.match(/<key>CFBundleIdentifier<\/key>\s*<string>([^<]+)</)?.[1] ??
  fallback;

export default function SyncRepos() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const token = useKeyStore((k) => k.token);
  const keyLoaded = useKeyStore((k) => k.loaded);
  const projects = useAppStore((st) => st.projects);
  const settings = useAppStore((st) => st.settings);
  const addProject = useAppStore((st) => st.addProject);
  const updateProject = useAppStore((st) => st.updateProject);
  const [repos, setRepos] = useState<gh.RepoSummary[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const linked = useMemo(() => new Set(projects.map((p) => p.repo).filter(Boolean) as string[]), [projects]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErr(null);
    try {
      setRepos(await gh.listRepos(token));
    } catch (e) {
      console.error("List repos failed", e);
      setErr(e instanceof Error ? e.message : "Could not fetch your repositories.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (full: string) => setPicked((p) => (p.includes(full) ? p.filter((x) => x !== full) : [...p, full]));

  const importPicked = async () => {
    if (!token || picked.length === 0) return;
    setImporting(true);
    setErr(null);
    setResult(null);
    const failed: string[] = [];
    let done = 0;
    for (const full of picked) {
      const meta = repos?.find((r) => r.fullName === full);
      try {
        const branch = meta?.defaultBranch ?? settings.branch;
        const remote = await gh.fetchFiles(token, full, branch);
        const name = full.split("/")[1] ?? full;
        const id = addProject({
          name,
          bundleId: bundleFrom(remote.files, `${settings.bundlePrefix.trim().replace(/\.$/, "")}.${name.toLowerCase().replace(/[^a-z0-9]/g, "")}`),
          preset: "blank",
          files: remote.files,
          branch,
        });
        updateProject(id, { repo: full, base: remote.files, lastSyncedCommit: remote.sha, remoteHead: remote.sha, remoteCheckedAt: Date.now() }, false);
        done += 1;
      } catch (e) {
        console.error("Import repo failed", full, e);
        failed.push(`${full}: ${e instanceof Error ? e.message : "failed"}`);
      }
    }
    setImporting(false);
    setPicked((p) => p.filter((x) => failed.some((f) => f.startsWith(`${x}:`))));
    if (failed.length) setErr(failed.join("\n"));
    if (done > 0) {
      setResult(`Imported ${done} ${done === 1 ? "repository" : "repositories"} as projects.`);
      if (failed.length === 0) setTimeout(() => router.replace("/(tabs)"), 900);
    }
  };

  return (
    <View style={[s.screen, { paddingTop: 16 }]}>
      <View style={s.header}>
        <Text style={s.title}>Sync from GitHub</Text>
        <Pressable testID="sync-close" accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={s.close}>
          <Ionicons name="close" size={24} color={Colors.text} />
        </Pressable>
      </View>
      {!keyLoaded ? (
        <ActivityIndicator color={Colors.accent} />
      ) : !token ? (
        <EmptyState icon="key-outline" title="GitHub key needed" body="Add your GitHub key in Settings to fetch your repositories."
          action={<Button label="Open Settings" onPress={() => router.replace("/(tabs)/settings")} testID="sync-open-settings" />} />
      ) : (
        <>
          {err ? <ErrorBanner message={err} onRetry={repos ? undefined : load} /> : null}
          {result ? <Text style={s.ok} testID="sync-result">{result}</Text> : null}
          {loading && !repos ? (
            <View style={s.center}><ActivityIndicator color={Colors.accent} /></View>
          ) : (
            <FlatList
              data={repos ?? []}
              keyExtractor={(r) => r.fullName}
              contentContainerStyle={{ gap: 10, paddingVertical: 12, flexGrow: 1 }}
              refreshing={loading}
              onRefresh={load}
              ListEmptyComponent={repos ? <EmptyState icon="logo-github" title="No repositories" body="This GitHub key has no repositories to import." /> : null}
              renderItem={({ item }) => {
                const isLinked = linked.has(item.fullName);
                const on = picked.includes(item.fullName);
                return (
                  <Pressable testID={`repo-${item.fullName}`} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: isLinked }}
                    disabled={isLinked} onPress={() => toggle(item.fullName)} style={[s.row, on && { borderColor: Colors.accent }]}>
                    <Ionicons name={isLinked ? "checkmark-circle" : on ? "checkbox" : "square-outline"} size={24} color={isLinked ? Colors.success : on ? Colors.accent : Colors.textSecondary} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={s.name} numberOfLines={1}>{item.fullName}</Text>
                      <Text style={s.desc} numberOfLines={1}>{isLinked ? "Already in Projects" : item.description ?? (item.private ? "Private" : "Public")}</Text>
                    </View>
                  </Pressable>
                );
              }}
            />
          )}
          <View style={{ paddingBottom: insets.bottom + 12, paddingTop: 8 }}>
            <Button label={picked.length ? `Import ${picked.length} selected` : "Select repositories"} icon="download-outline" onPress={importPicked}
              loading={importing} disabled={picked.length === 0} testID="import-selected" />
          </View>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, paddingHorizontal: PAGE },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  title: { fontFamily: Fonts.bold, fontSize: 24, color: Colors.text },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  ok: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.success },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, padding: 12, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.card },
  name: { fontFamily: Fonts.monoMedium, fontSize: 14, color: Colors.text },
  desc: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textSecondary },
});

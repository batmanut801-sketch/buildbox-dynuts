import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BUNDLE_PREFIXES, bundleFor, IOS_VERSIONS, NAME_IDEAS, QuickFill } from "@/components/quick-fill";
import { BuildsPanel } from "@/components/project/builds-panel";
import { FullscreenEditor } from "@/components/project/fullscreen-editor";
import { useUndoHistory } from "@/components/project/use-undo-history";
import { ImportsSheet } from "@/components/project/imports-sheet";
import { TweakBuilderSheet, type InsertWhere } from "@/components/project/tweak-builder-sheet";
import { hasMarker, insertAt, insertAtMarker, insertAtSection, isTweakFile } from "@/lib/tweakSnippets";
import { importPickedFiles, importPickedFolder, type ImportResult } from "@/lib/importFiles";
import { insertImport, isSourceFile, removeImport } from "@/lib/imports";
import { Badge, Button, Card, ConfirmSheet, EmptyState, ErrorBanner, Field, Segmented } from "@/components/ui";
import { Colors, PAGE, Radius } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";
import { exportFileName, packProject } from "@/lib/archive";
import * as gh from "@/lib/github";
import { readIosVersion, syncFiles, validateIosVersion } from "@/lib/syncMeta";
import { shareBytes } from "@/lib/transfer";
import { FILE_ORDER, fileOrderFor, formatDateTime, shortName, slug, syncState, validateBundle, validateFilePath, validateName, type SyncState } from "@/lib/templates";
import { useKeyStore } from "@/store/keyStore";
import { useAppStore } from "@/store/useAppStore";

type Confirm = null | "delete" | "delete-repo" | "push" | "pull" | "overwrite-push" | { kind: "remove-file"; path: string };

const SYNC_LABEL: Record<SyncState, { text: string; color: string }> = {
  unlinked: { text: "Not linked", color: "#57606A" },
  clean: { text: "Clean", color: "#238636" },
  local: { text: "Locally modified", color: "#9A6700" },
  behind: { text: "Behind remote", color: "#1F5FBF" },
  diverged: { text: "Diverged", color: "#CF222E" },
};

export default function ProjectEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const project = useAppStore((st) => st.projects.find((p) => p.id === id));
  const settings = useAppStore((st) => st.settings);
  const updateProject = useAppStore((st) => st.updateProject);
  const removeProject = useAppStore((st) => st.removeProject);
  const token = useKeyStore((k) => k.token);

  const [tab, setTab] = useState<"files" | "builds">("files");
  const [importsOpen, setImportsOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const selection = useRef({ start: 0, end: 0 });
  const editorRef = useRef<TextInput>(null);
  const [resizing, setResizing] = useState(false);
  const [editorH, setEditorH] = useState(EDITOR_DEFAULT_H);
  const editorHRef = useRef(EDITOR_DEFAULT_H);
  const dragStartH = useRef(EDITOR_DEFAULT_H);
  const resizeResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          dragStartH.current = editorHRef.current;
          setResizing(true);
        },
        onPanResponderRelease: () => setResizing(false),
        onPanResponderTerminate: () => setResizing(false),
        onPanResponderMove: (_e, g) => {
          const h = Math.min(EDITOR_MAX_H, Math.max(EDITOR_MIN_H, dragStartH.current + g.dy));
          editorHRef.current = h;
          setEditorH(h);
        },
      }),
    [],
  );
  const [name, setName] = useState(project?.name ?? "");
  const [bundle, setBundle] = useState(project?.bundleId ?? "");
  const [note, setNote] = useState(project?.note ?? "");
  const [ios, setIos] = useState(readIosVersion(project?.files ?? {}, "16.5"));
  const [files, setFiles] = useState<Record<string, string>>(project?.files ?? {});
  const [active, setActive] = useState<string>(Object.keys(project?.files ?? {})[0] ?? "");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newFile, setNewFile] = useState<string | null>(null);
  const [repoPanel, setRepoPanel] = useState(false);
  const [repos, setRepos] = useState<gh.RepoSummary[] | null>(null);
  const [repoManual, setRepoManual] = useState("");
  const [newRepoName, setNewRepoName] = useState("");
  const [newRepoPrivate, setNewRepoPrivate] = useState(true);
  const [deleted, setDeleted] = useState(false);
  const [watchSince, setWatchSince] = useState<number | null>(null);

  const draft = useRef({ name, bundle, files, note });
  draft.current = { name, bundle, files, note };
  const prefixes = [...new Set([settings.bundlePrefix.trim().replace(/\.$/, ""), ...BUNDLE_PREFIXES].filter(Boolean))];
  const applied = useRef({ name: project?.name ?? "", bundleId: project?.bundleId ?? "", iosVersion: readIosVersion(project?.files ?? {}, "16.5") });

  /** Fills the app name, bundle ID and iOS version into the project files as they are typed. */
  const changeMeta = useCallback((patch: { name?: string; bundleId?: string; iosVersion?: string }) => {
    const n = patch.name ?? draft.current.name;
    const b = patch.bundleId ?? draft.current.bundle;
    const v = patch.iosVersion ?? ios;
    if (patch.name !== undefined) setName(n);
    if (patch.bundleId !== undefined) setBundle(b);
    if (patch.iosVersion !== undefined) setIos(v);
    const prev = applied.current;
    const next = {
      name: validateName(n) ? prev.name : n.trim(),
      bundleId: validateBundle(b) ? prev.bundleId : b.trim(),
      iosVersion: validateIosVersion(v) ? prev.iosVersion : v.trim(),
    };
    if (next.name === prev.name && next.bundleId === prev.bundleId && next.iosVersion === prev.iosVersion) return;
    applied.current = next;
    const cur = draft.current.files;
    const out = syncFiles(cur, prev, next);
    const oldKeys = Object.keys(cur);
    const renamed = oldKeys.find((k) => !(k in out));
    const added = Object.keys(out).find((k) => !(k in cur));
    setFiles(out);
    if (renamed && added) setActive((a) => (a === renamed ? added : a));
  }, [ios]);

  const order = useMemo(() => {
    const keys = Object.keys(files);
    const ordered = fileOrderFor(project?.name ?? name);
    return [...ordered.filter((f) => keys.includes(f)), ...keys.filter((k) => !ordered.includes(k) && !FILE_ORDER.includes(k)).sort()];
  }, [files, project?.name, name]);

  const dirty = !!project && (name !== project.name || bundle !== project.bundleId || note !== (project.note ?? "") || JSON.stringify(files) !== JSON.stringify(project.files));
  const nameErr = validateName(name);
  const bundleErr = validateBundle(bundle);

  const persist = useCallback((): boolean => {
    const d = draft.current;
    if (validateName(d.name) || validateBundle(d.bundle)) return false;
    updateProject(id, { name: d.name.trim(), bundleId: d.bundle.trim(), files: d.files, note: d.note.trim() });
    return true;
  }, [id, updateProject]);

  // Keep edits when leaving the screen.
  useEffect(
    () => () => {
      if (!deletedRef.current) persistRef.current();
    },
    []
  );
  const deletedRef = useRef(false);
  deletedRef.current = deleted;
  const persistRef = useRef(persist);
  persistRef.current = persist;

  const checkRemote = useCallback(async () => {
    if (!token || !project?.repo) return;
    try {
      const res = await gh.getBranchHead(token, project.repo, project.branch, project.remoteEtag);
      if (!res.notModified && res.data) updateProject(id, { remoteHead: res.data, remoteEtag: res.etag, remoteCheckedAt: Date.now() }, false);
      else updateProject(id, { remoteCheckedAt: Date.now() }, false);
    } catch (e) {
      console.error("Remote check failed", e);
      setErr(e instanceof Error ? `${e.message} Showing the last known sync status.` : "Could not check GitHub.");
    }
  }, [token, project?.repo, project?.branch, project?.remoteEtag, id, updateProject]);

  const repo = project?.repo;
  const checkRef = useRef(checkRemote);
  checkRef.current = checkRemote;
  useEffect(() => {
    if (repo && token) void checkRef.current();
  }, [repo, token]);

  const insertSnippet = useCallback((text: string, where: InsertWhere) => {
    setFiles((f) => {
      const src = f[active] ?? "";
      const r = where === "marker" ? insertAtMarker(src, text) : where === "section" ? insertAtSection(src, text) : insertAt(src, text, selection.current.start, selection.current.end);
      selection.current = { start: r.cursor, end: r.cursor };
      return { ...f, [active]: r.value };
    });
  }, [active]);

  const setActiveContent = useCallback((next: string) => setFiles((f) => ({ ...f, [active]: next })), [active]);
  const history = useUndoHistory(active, files[active], setActiveContent);

  if (!project) {
    return (
      <View style={[s.screen, { paddingTop: insets.top }]}>
        <EmptyState icon="alert-circle-outline" title="Project not found" body="It may have been deleted." action={<Button label="Back to Projects" onPress={() => router.replace("/(tabs)")} />} />
      </View>
    );
  }

  const state = syncState({ ...project, files: deleted ? project.files : { ...project.files } });
  const syncNow = syncState({ repo: project.repo, files, base: project.base, lastSyncedCommit: project.lastSyncedCommit, remoteHead: project.remoteHead });

  const save = () => {
    setErr(null);
    if (nameErr || bundleErr) return setErr(nameErr ?? bundleErr);
    if (persist()) setInfo("Saved on this phone.");
    else setErr("Could not save.");
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setErr(null);
    setInfo(null);
    try {
      await fn();
    } catch (e) {
      console.error(`${key} failed`, e);
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  const openRepoPanel = () => {
    setRepoPanel((v) => !v);
    if (!repos && token) {
      void run("repos", async () => setRepos(await gh.listRepos(token)));
    }
  };

  const linkRepo = (full: string, branch?: string) =>
    run("link", async () => {
      if (!token) throw new Error("Add your GitHub key in Settings first.");
      if (!/^[\w.-]+\/[\w.-]+$/.test(full.trim())) throw new Error("Enter the repository as owner/repo.");
      const b = branch ?? project.branch;
      const head = await gh.getBranchHead(token, full.trim(), b);
      updateProject(id, { repo: full.trim(), branch: b, remoteHead: head.data, remoteEtag: head.etag, lastSyncedCommit: null, base: {} });
      setRepoPanel(false);
      setInfo(`Linked to ${full.trim()}. Pull to bring its files in, or push to publish yours.`);
    });

  const createRepo = () =>
    run("create-repo", async () => {
      if (!token) throw new Error("Add your GitHub key in Settings first.");
      const n = newRepoName.trim() || slug(project.name);
      if (!/^[\w.-]+$/.test(n)) throw new Error("Repository names use letters, numbers, . _ - only.");
      const r = await gh.createRepo(token, n, newRepoPrivate);
      const head = await gh.getBranchHead(token, r.fullName, r.defaultBranch);
      updateProject(id, { repo: r.fullName, branch: r.defaultBranch, remoteHead: head.data, remoteEtag: head.etag, lastSyncedCommit: null, base: {} });
      setRepoPanel(false);
      setInfo(`Created ${r.fullName} and linked it.`);
    });

  const unlink = () => {
    updateProject(id, { repo: null, remoteHead: null, remoteEtag: null, lastSyncedCommit: null, base: {} });
    setInfo("Repository unlinked.");
  };

  const doPush = () =>
    run("push", async () => {
      if (!token || !project.repo) throw new Error("Link a repository and add your GitHub key first.");
      if (!persist()) throw new Error(nameErr ?? bundleErr ?? "Fix the project details first.");
      const cur = draft.current.files;
      const sha = await gh.pushFiles(token, project.repo, project.branch, cur, project.base, `Update ${project.name} from Dynuts`);
      updateProject(id, { base: { ...cur }, lastSyncedCommit: sha, remoteHead: sha, remoteEtag: null }, false);
      setInfo(`Pushed to ${project.repo}@${project.branch} (${sha.slice(0, 7)}). Showing the build.`);
      setWatchSince(Date.now());
      setTab("builds");
    });

  const doPull = () =>
    run("pull", async () => {
      if (!token || !project.repo) throw new Error("Link a repository and add your GitHub key first.");
      const remote = await gh.fetchFiles(token, project.repo, project.branch);
      const local = draft.current.files;
      const merged: Record<string, string> = { ...remote.files };
      for (const [p, c] of Object.entries(local)) {
        // Keep local-only files that were never on the remote base.
        if (!(p in remote.files) && (!(p in project.base) || project.base[p] !== c)) merged[p] = c;
      }
      if (Object.keys(merged).length === 0) throw new Error("The repository has no text files to pull.");
      setFiles(merged);
      if (!merged[active]) setActive(Object.keys(merged)[0]);
      updateProject(id, { files: merged, base: remote.files, lastSyncedCommit: remote.sha, remoteHead: remote.sha, remoteEtag: null });
      setInfo(`Pulled ${Object.keys(remote.files).length} files from ${project.repo}.`);
    });

  const onPush = async () => {
    setErr(null);
    if (nameErr || bundleErr) return setErr(nameErr ?? bundleErr);
    if (syncNow === "diverged" || (project.remoteHead && project.remoteHead !== project.lastSyncedCommit && project.lastSyncedCommit)) return setConfirm("overwrite-push");
    if (settings.confirmBeforePush) return setConfirm("push");
    await doPush();
  };
  const onPull = async () => {
    setErr(null);
    if (syncNow === "local" || syncNow === "diverged") return setConfirm("pull");
    await doPull();
  };

  const addFile = () => {
    const path = (newFile ?? "").trim();
    const e = validateFilePath(path, Object.keys(files));
    if (e) return setErr(e);
    setErr(null);
    setFiles((f) => ({ ...f, [path]: "" }));
    setActive(path);
    setNewFile(null);
  };
  const doImport = async (kind: "files" | "folder") => {
    setErr(null);
    setInfo(null);
    setBusy("import");
    try {
      const keys = Object.keys(draft.current.files);
      const r: ImportResult | null = kind === "files" ? await importPickedFiles(keys) : await importPickedFolder(keys);
      if (!r) return;
      const names = Object.keys(r.files);
      if (!names.length) {
        setErr(r.skipped.length ? `Nothing imported. Skipped: ${r.skipped.slice(0, 3).join(", ")}` : "No files found to import.");
        return;
      }
      const replaced = names.filter((n) => keys.includes(n)).length;
      setFiles((f) => ({ ...f, ...r.files }));
      setActive(names[0]);
      setInfo(`Imported ${names.length} ${names.length === 1 ? "file" : "files"}${replaced ? ` (${replaced} replaced)` : ""}${r.skipped.length ? `, skipped ${r.skipped.length}` : ""}. Tap Save to keep them.`);
    } catch (e) {
      console.error(e);
      setErr(e instanceof Error ? e.message : "Could not import from the device.");
    } finally {
      setBusy(null);
    }
  };
  const removeFile = (path: string) => {
    const next = { ...files };
    delete next[path];
    setFiles(next);
    setActive(Object.keys(next)[0] ?? "");
  };

  const doExport = () =>
    run("export", async () => {
      const d = draft.current;
      await shareBytes(exportFileName(d.name), packProject({ name: d.name.trim(), bundleId: d.bundle.trim(), preset: project.preset, branch: project.branch, files: d.files }));
      setInfo("Project archive ready.");
    });

  const doDeleteRepo = () =>
    run("delete-repo", async () => {
      if (!token || !project.repo) throw new Error("Link a repository and add your GitHub key first.");
      const full = project.repo;
      await gh.deleteRepo(token, full);
      updateProject(id, { repo: null, remoteHead: null, remoteEtag: null, lastSyncedCommit: null, base: {}, remoteCheckedAt: null });
      setInfo(`Deleted ${full} on GitHub. Your local files are kept.`);
    });

  const sync = SYNC_LABEL[syncNow];
  void state;

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[s.topBar, { paddingTop: insets.top + 4 }]}>
        <Pressable testID="back-btn" accessibilityRole="button" accessibilityLabel="Back to Projects" onPress={() => router.replace("/(tabs)")} style={s.back} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={Colors.accent} />
          <Text style={s.backText}>Projects</Text>
        </Pressable>
        <Pressable testID="save-btn" accessibilityRole="button" onPress={save} style={s.saveBtn}>
          <Text style={[s.saveText, !dirty && { color: Colors.textSecondary }]}>{dirty ? "Save" : "Saved"}</Text>
        </Pressable>
      </View>
      <ScrollView scrollEnabled={!resizing} contentContainerStyle={{ padding: PAGE, gap: 14, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Field label="Project Name" testID="project-name" value={name} onChangeText={(v) => changeMeta({ name: v })} error={nameErr} autoCapitalize="none" />
          <QuickFill testID="qf-name" options={NAME_IDEAS} value={name} onPick={(v) => changeMeta({ name: v })} />
          <Field label="Bundle ID" testID="project-bundle" value={bundle} onChangeText={(v) => changeMeta({ bundleId: v })} error={bundleErr} style={{ fontFamily: Fonts.mono }} />
          <QuickFill testID="qf-prefix" mono options={prefixes} onPick={(p) => changeMeta({ bundleId: bundleFor(p, slug(draft.current.name || "tweak")) })} />
          <Field label="iOS Version" testID="project-ios" value={ios} onChangeText={(v) => changeMeta({ iosVersion: v })} error={validateIosVersion(ios)} placeholder="16.5" keyboardType="numbers-and-punctuation" style={{ fontFamily: Fonts.mono }} />
          <QuickFill testID="qf-ios" mono options={IOS_VERSIONS} value={ios} onPick={(v) => changeMeta({ iosVersion: v })} />
          <Text style={s.muted}>Name, bundle ID and iOS version are filled into control, Makefile, the filter plist, source and Build.yml.</Text>
          <Field label="Note" testID="project-note" value={note} onChangeText={setNote} placeholder="What does this project do?" multiline autoCapitalize="sentences" autoCorrect style={{ minHeight: 80, textAlignVertical: "top" }} />
          <Text style={s.muted}>Last edited {formatDateTime(project.updatedAt)}</Text>
        </Card>

        <Segmented value={tab} onChange={setTab} testID="tab" options={[{ value: "files", label: "Files" }, { value: "builds", label: "Builds" }]} />

        {err ? <ErrorBanner message={err} /> : null}
        {info ? <Text style={s.ok} testID="info-text" selectable>{info}</Text> : null}

        {tab === "builds" ? (
          <BuildsPanel project={project} watchSince={watchSince} />
        ) : (
          <>
            <Card>
              <View style={s.rowBetween}>
                <Text style={s.cardTitle}>GitHub Repo</Text>
                <Badge label={sync.text} color={sync.color} />
              </View>
              {project.repo ? (
                <>
                  <Text style={s.repo} selectable testID="repo-name">{project.repo}@{project.branch}</Text>
                  {project.remoteCheckedAt ? <Text style={s.muted}>Checked {formatDateTime(project.remoteCheckedAt)}</Text> : null}
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <View style={{ flex: 1 }}><Button label="Push to GitHub" icon="cloud-upload-outline" onPress={onPush} loading={busy === "push"} testID="push-btn" /></View>
                    <View style={{ flex: 1 }}><Button label="Pull from GitHub" icon="cloud-download-outline" variant="secondary" onPress={onPull} loading={busy === "pull"} testID="pull-btn" /></View>
                  </View>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <View style={{ flex: 1 }}><Button label="Check status" variant="secondary" icon="refresh" onPress={() => run("check", checkRemote)} loading={busy === "check"} testID="check-btn" /></View>
                    <View style={{ flex: 1 }}><Button label="Unlink" variant="secondary" onPress={unlink} testID="unlink-btn" /></View>
                  </View>
                  <Button label="Delete repo on GitHub" icon="trash-outline" variant="danger" onPress={() => setConfirm("delete-repo")} loading={busy === "delete-repo"} testID="delete-repo-btn" />
                </>
              ) : !token ? (
                <Text style={s.muted}>Add your GitHub key in Settings to link or create a repository.</Text>
              ) : (
                <Button label={repoPanel ? "Close" : "Link or Create Repo"} icon="logo-github" variant="secondary" onPress={openRepoPanel} testID="link-repo-btn" />
              )}
              {repoPanel && !project.repo ? (
                <View style={{ gap: 12 }}>
                  <Field label="Repository (owner/repo)" testID="repo-input" value={repoManual} onChangeText={setRepoManual} placeholder="owner/repo" style={{ fontFamily: Fonts.mono }} />
                  <Button label="Link Repository" onPress={() => linkRepo(repoManual)} loading={busy === "link"} testID="link-manual" />
                  {busy === "repos" ? <ActivityIndicator color={Colors.accent} /> : null}
                  {repos?.length ? (
                    <View style={{ gap: 6 }}>
                      <Text style={s.label}>Your repositories</Text>
                      <ScrollView style={s.repoList} nestedScrollEnabled>
                        {repos.map((r) => (
                          <Pressable key={r.fullName} accessibilityRole="button" onPress={() => linkRepo(r.fullName, r.defaultBranch)} style={s.repoRow}>
                            <Ionicons name={r.private ? "lock-closed" : "globe-outline"} size={16} color={Colors.textSecondary} />
                            <Text style={s.repoName} numberOfLines={1}>{r.fullName}</Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  ) : repos ? <Text style={s.muted}>No repositories found for this key.</Text> : null}
                  <View style={s.divider} />
                  <Field label="New repository name" testID="new-repo-name" value={newRepoName} onChangeText={setNewRepoName} placeholder={slug(project.name)} style={{ fontFamily: Fonts.mono }} />
                  <View style={s.rowBetween}>
                    <Text style={s.cardTitle}>{newRepoPrivate ? "Private" : "Public"}</Text>
                    <Switch testID="repo-private" value={newRepoPrivate} onValueChange={setNewRepoPrivate} trackColor={{ true: Colors.accent, false: Colors.elevated }} />
                  </View>
                  <Button label="Create New Repo" icon="add-circle-outline" onPress={createRepo} loading={busy === "create-repo"} testID="create-repo-btn" />
                  {err ? <ErrorBanner message={err} /> : null}
                </View>
              ) : null}
            </Card>

            <View style={s.rowBetween}>
              <Text style={s.cardTitle}>{order.length} {order.length === 1 ? "file" : "files"}</Text>
              <Pressable testID="add-file-btn" accessibilityRole="button" onPress={() => setNewFile(newFile === null ? "" : null)} style={s.addFile}>
                <Ionicons name="add" size={18} color={Colors.accent} />
                <Text style={s.addFileText}>Add file</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}><Button label="Import files" icon="document-attach-outline" variant="secondary" onPress={() => doImport("files")} loading={busy === "import"} testID="import-files-btn" /></View>
              <View style={{ flex: 1 }}><Button label="Import folder" icon="folder-open-outline" variant="secondary" onPress={() => doImport("folder")} loading={busy === "import"} testID="import-folder-btn" /></View>
            </View>
            {newFile !== null ? (
              <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
                <View style={{ flex: 1 }}><Field label="New file path" testID="new-file-input" value={newFile} onChangeText={setNewFile} placeholder="Sources/Extra.m" style={{ fontFamily: Fonts.mono }} /></View>
                <View><Button label="Add" onPress={addFile} testID="confirm-add-file" /></View>
              </View>
            ) : null}

            {order.length === 0 ? (
              <EmptyState icon="document-outline" title="No files" body="Add a file to start editing." />
            ) : (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8 }}>
                  {order.map((f) => (
                    <Pressable key={f} testID={`file-tab-${shortName(f)}`} accessibilityRole="button" accessibilityState={{ selected: f === active }} onPress={() => setActive(f)}
                      style={[s.fileTab, f === active && { borderColor: Colors.accent, backgroundColor: "rgba(47,129,247,0.14)" }]}>
                      <Text style={[s.fileTabText, f === active && { color: Colors.text }]}>{shortName(f)}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                {files[active] !== undefined ? (
                  <>
                    <View style={s.rowBetween}>
                      <Text style={s.path} numberOfLines={1}>{active}</Text>
                      {isSourceFile(active) ? (
                        <Pressable testID="imports-btn" accessibilityRole="button" accessibilityLabel="Open imports" onPress={() => setImportsOpen(true)} hitSlop={8} style={s.importsBtn}>
                          <Ionicons name="download-outline" size={18} color={Colors.accent} />
                          <Text style={s.addFileText}>Imports</Text>
                        </Pressable>
                      ) : null}
                      {isTweakFile(active) ? (
                        <Pressable testID="builder-btn" accessibilityRole="button" accessibilityLabel="Open code builder" onPress={() => setBuilderOpen(true)} hitSlop={8} style={s.importsBtn}>
                          <Ionicons name="construct-outline" size={18} color={Colors.accent} />
                          <Text style={s.addFileText}>Insert</Text>
                        </Pressable>
                      ) : null}
                      {isTweakFile(active) ? (
                        <Pressable testID="fullscreen-btn" accessibilityRole="button" accessibilityLabel="Open full-screen editor" onPress={() => setFullscreen(true)} hitSlop={8} style={s.importsBtn}>
                          <Ionicons name="expand-outline" size={18} color={Colors.accent} />
                        </Pressable>
                      ) : null}
                      <Pressable testID="delete-file-btn" accessibilityRole="button" accessibilityLabel={`Delete ${active}`} onPress={() => setConfirm({ kind: "remove-file", path: active })} hitSlop={8} style={s.iconBtn}>
                        <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                      </Pressable>
                    </View>
                    <TextInput
                      testID="code-editor"
                      ref={editorRef}
                      onSelectionChange={(e) => { selection.current = e.nativeEvent.selection; }}
                      accessibilityLabel={`Edit ${active}`}
                      multiline
                      value={files[active]}
                      onChangeText={(t) => setFiles((f) => ({ ...f, [active]: t }))}
                      autoCapitalize="none"
                      autoCorrect={false}
                      spellCheck={false}
                      scrollEnabled
                      textAlignVertical="top"
                      placeholder="Empty file"
                      placeholderTextColor={Colors.textSecondary}
                      style={[s.editor, { height: editorH, fontSize: settings.fontSize, lineHeight: settings.fontSize * 1.5 }]}
                    />
                    {isTweakFile(active) ? (
                      <View style={s.undoRow}>
                        <Pressable testID="undo-btn" accessibilityRole="button" accessibilityLabel="Undo" accessibilityState={{ disabled: !history.canUndo }} disabled={!history.canUndo} onPress={history.undo} style={[s.undoBtn, !history.canUndo && s.undoOff]}>
                          <Ionicons name="arrow-undo-outline" size={18} color={Colors.accent} />
                          <Text style={s.addFileText}>Undo</Text>
                        </Pressable>
                        <Pressable testID="redo-btn" accessibilityRole="button" accessibilityLabel="Redo" accessibilityState={{ disabled: !history.canRedo }} disabled={!history.canRedo} onPress={history.redo} style={[s.undoBtn, !history.canRedo && s.undoOff]}>
                          <Ionicons name="arrow-redo-outline" size={18} color={Colors.accent} />
                          <Text style={s.addFileText}>Redo</Text>
                        </Pressable>
                      </View>
                    ) : null}
                    <View testID="editor-resize-handle" accessibilityRole="adjustable" accessibilityLabel="Drag to resize editor" style={s.resizeHandle} {...resizeResponder.panHandlers}>
                      <View style={s.resizeGrip} />
                    </View>
                  </>
                ) : null}
              </>
            )}

            <Button label="Export project (.zip)" icon="share-outline" variant="secondary" onPress={doExport} loading={busy === "export"} testID="export-project-btn" />
            <Button label="Delete Project" variant="danger" icon="trash-outline" onPress={() => setConfirm("delete")} testID="delete-project-btn" />
          </>
        )}
      </ScrollView>

      {fullscreen && files[active] !== undefined && isTweakFile(active) ? (
        <FullscreenEditor
          path={active}
          value={files[active]}
          fontSize={settings.fontSize}
          showImports={isSourceFile(active)}
          showInsert
          onChange={(tx) => setFiles((f) => ({ ...f, [active]: tx }))}
          onSelection={(a, b) => { selection.current = { start: a, end: b }; }}
          onImports={() => setImportsOpen(true)}
          onInsert={() => setBuilderOpen(true)}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onUndo={history.undo}
          onRedo={history.redo}
          onClose={() => setFullscreen(false)}
        />
      ) : null}

      <ImportsSheet
        visible={importsOpen && files[active] !== undefined}
        source={files[active] ?? ""}
        onInsert={(line) => setFiles((f) => ({ ...f, [active]: insertImport(f[active] ?? "", line) }))}
        onRemove={(line) => setFiles((f) => ({ ...f, [active]: removeImport(f[active] ?? "", line) }))}
        onClose={() => setImportsOpen(false)}
      />

      <TweakBuilderSheet
        visible={builderOpen && files[active] !== undefined && isTweakFile(active)}
        hasMarker={hasMarker(files[active] ?? "")}
        onInsert={insertSnippet}
        onClose={() => setBuilderOpen(false)}
      />

      <ConfirmSheet
        visible={confirm === "delete"}
        title="Delete project?"
        message={`“${project.name}” and its local files will be removed from this phone. The GitHub repository is not touched.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          setDeleted(true);
          deletedRef.current = true;
          removeProject(id);
          router.replace("/(tabs)");
        }}
      />
      <ConfirmSheet
        visible={confirm === "delete-repo"}
        title="Delete repository on GitHub?"
        message={`This permanently deletes ${project.repo} on GitHub, including its history and builds. Your local copy stays in the app. This cannot be undone.`}
        confirmLabel="Delete repository"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => { setConfirm(null); void doDeleteRepo(); }}
      />
      <ConfirmSheet
        visible={confirm === "push"}
        title="Push to GitHub?"
        message={`Local changes will be committed to ${project.repo}@${project.branch}.`}
        confirmLabel="Push"
        onCancel={() => setConfirm(null)}
        onConfirm={() => { setConfirm(null); void doPush(); }}
      />
      <ConfirmSheet
        visible={confirm === "overwrite-push"}
        title="Remote has newer commits"
        message="GitHub has commits you have not pulled. Pushing will overwrite remote versions of the files you changed. Continue?"
        confirmLabel="Overwrite & Push"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => { setConfirm(null); void doPush(); }}
      />
      <ConfirmSheet
        visible={confirm === "pull"}
        title="Overwrite local changes?"
        message="You have unsynced local changes. Pulling replaces files that also exist on GitHub with the remote version."
        confirmLabel="Pull & Overwrite"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => { setConfirm(null); void doPull(); }}
      />
      <ConfirmSheet
        visible={typeof confirm === "object" && confirm !== null}
        title="Delete file?"
        message={`Remove ${typeof confirm === "object" && confirm ? confirm.path : ""} from this project?`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (typeof confirm === "object" && confirm) removeFile(confirm.path);
          setConfirm(null);
        }}
      />
    </KeyboardAvoidingView>
  );
}

const EDITOR_MIN_H = 120;
const EDITOR_MAX_H = 640;
const EDITOR_DEFAULT_H = 260;

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, paddingBottom: 6 },
  back: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  backText: { fontFamily: Fonts.regular, fontSize: 17, color: Colors.accent },
  saveBtn: { minHeight: 44, minWidth: 64, alignItems: "flex-end", justifyContent: "center", paddingHorizontal: 8 },
  saveText: { fontFamily: Fonts.semiBold, fontSize: 16, color: Colors.accent },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.text },
  label: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },
  muted: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textSecondary },
  ok: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.success },
  repo: { fontFamily: Fonts.mono, fontSize: 14, color: Colors.text },
  divider: { height: 1, backgroundColor: Colors.border },
  repoList: { maxHeight: 180, backgroundColor: Colors.elevated, borderRadius: Radius.input },
  repoRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 12 },
  repoName: { flex: 1, fontFamily: Fonts.mono, fontSize: 13, color: Colors.text },
  importsBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 8 },
  undoRow: { flexDirection: "row", gap: 8 },
  undoBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, paddingHorizontal: 16, borderRadius: Radius.input, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  undoOff: { opacity: 0.4 },
  addFile: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 44, paddingHorizontal: 8 },
  addFileText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.accent },
  fileTab: { minHeight: 40, paddingHorizontal: 14, justifyContent: "center", borderRadius: Radius.input, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  fileTabText: { fontFamily: Fonts.monoMedium, fontSize: 13, color: Colors.textSecondary },
  path: { flex: 1, fontFamily: Fonts.mono, fontSize: 12, color: Colors.textSecondary },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  resizeHandle: { height: 44, marginTop: -6, alignItems: "center", justifyContent: "center" },
  resizeGrip: { width: 56, height: 5, borderRadius: 3, backgroundColor: Colors.border },
  editor: { backgroundColor: "#010409", borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.card, padding: 12, color: Colors.text, fontFamily: Fonts.mono },
});

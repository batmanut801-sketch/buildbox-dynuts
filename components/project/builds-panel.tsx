import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Button, Card, EmptyState, ErrorBanner, SectionTitle } from "@/components/ui";
import { Colors, Radius } from "@/constants/theme";
import { Fonts } from "@/constants/Typography";
import * as gh from "@/lib/github";
import { formatDateTime } from "@/lib/templates";
import { useKeyStore } from "@/store/keyStore";
import { useAppStore } from "@/store/useAppStore";
import type { Project, WorkflowRun } from "@/store/types";

const statusOf = (r: WorkflowRun): { label: string; color: string; icon: keyof typeof Ionicons.glyphMap } => {
  if (r.status !== "completed") return { label: r.status === "queued" ? "Queued" : "Running", color: Colors.warning, icon: "time" };
  if (r.conclusion === "success") return { label: "Success", color: Colors.success, icon: "checkmark-circle" };
  if (r.conclusion === "cancelled") return { label: "Cancelled", color: Colors.textSecondary, icon: "remove-circle" };
  return { label: "Failed", color: Colors.danger, icon: "close-circle" };
};

type StepState = { label: string; color: string; icon: keyof typeof Ionicons.glyphMap };
const stateOf = (status: string, conclusion: string | null): StepState => {
  if (status === "completed") {
    if (conclusion === "success") return { label: "Success", color: Colors.success, icon: "checkmark-circle" };
    if (conclusion === "skipped") return { label: "Skipped", color: Colors.textSecondary, icon: "play-skip-forward-circle" };
    if (conclusion === "cancelled") return { label: "Cancelled", color: Colors.textSecondary, icon: "remove-circle" };
    return { label: "Failed", color: Colors.danger, icon: "close-circle" };
  }
  if (status === "in_progress") return { label: "Running", color: Colors.warning, icon: "sync-circle" };
  return { label: "Queued", color: Colors.textSecondary, icon: "time-outline" };
};

const cleanLog = (text: string) => text.split("\n").slice(-600).join("\n");

function StepRow({ step, jobId, logText, logLoading, logError, open, onToggle }: {
  step: gh.JobStep; jobId: number; logText: string | null; logLoading: boolean; logError: string | null; open: boolean; onToggle: () => void;
}) {
  const st = stateOf(step.status, step.conclusion);
  const dur = gh.spanSeconds(step.startedAt, step.completedAt);
  const text = useMemo(() => (logText === null ? null : cleanLog(gh.sliceStepLog(logText, step))), [logText, step]);
  return (
    <View style={s.stepBox}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${step.name}, ${st.label}`}
        testID={`step-${jobId}-${step.number}`} onPress={onToggle} style={s.stepHead}>
        <Ionicons name={st.icon} size={20} color={st.color} />
        <View style={{ flex: 1 }}>
          <Text style={s.stepName} numberOfLines={2}>{step.name}</Text>
          <Text style={s.muted}>{dur === null ? st.label : gh.formatDuration(dur)}</Text>
        </View>
        <Ionicons name={open ? "chevron-down" : "chevron-forward"} size={18} color={Colors.textSecondary} />
      </Pressable>
      {open ? (
        <View style={s.logBox} testID={`step-log-${jobId}-${step.number}`}>
          {logLoading && text === null ? <ActivityIndicator color={Colors.accent} /> : null}
          {logError ? <Text style={[s.muted, { color: Colors.danger }]}>{logError}</Text> : null}
          {text !== null ? <Text selectable style={s.logText}>{text || (step.status === "queued" || step.status === "pending" ? "This step has not started yet." : "No log output for this step.")}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

function RunDetail({ project, run, token }: { project: Project; run: WorkflowRun; token: string }) {
  const repo = project.repo as string;
  const addArtifact = useAppStore((st) => st.addArtifact);
  const poll = useAppStore((st) => st.settings.pollSeconds);
  const [jobs, setJobs] = useState<gh.RunJob[] | null>(null);
  const [arts, setArts] = useState<gh.Artifact[]>([]);
  const [logs, setLogs] = useState<Record<number, string>>({});
  const [logErr, setLogErr] = useState<Record<number, string>>({});
  const [logBusy, setLogBusy] = useState<Record<number, boolean>>({});
  const [openSteps, setOpenSteps] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const finished = run.status === "completed";
  const openRef = useRef(openSteps);
  openRef.current = openSteps;

  const loadLog = useCallback(async (jobId: number) => {
    setLogBusy((b) => ({ ...b, [jobId]: true }));
    try {
      const text = await gh.getJobLog(token, repo, jobId);
      setLogs((l) => ({ ...l, [jobId]: text }));
      setLogErr((e) => {
        const { [jobId]: _gone, ...rest } = e;
        return rest;
      });
    } catch (e) {
      console.error("Log failed", e);
      const m = e instanceof Error ? e.message : "Could not load the log.";
      setLogErr((x) => ({ ...x, [jobId]: m }));
    } finally {
      setLogBusy((b) => ({ ...b, [jobId]: false }));
    }
  }, [token, repo]);

  const load = useCallback(async () => {
    try {
      const list = await gh.listJobs(token, repo, run.id);
      setJobs(list);
      if (finished) setArts(await gh.listArtifacts(token, repo, run.id));
      setErr(null);
      if (!finished) {
        for (const j of list) {
          if (Object.keys(openRef.current).some((k) => openRef.current[k] && k.startsWith(`${j.id}-`))) void loadLog(j.id);
        }
      }
    } catch (e) {
      console.error("Run detail failed", e);
      setErr(e instanceof Error ? e.message : "Could not load the run.");
    }
  }, [token, repo, run.id, finished, loadLog]);

  const loadRef = useRef(load);
  loadRef.current = load;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload when the run or its state changes
  useEffect(() => {
    void loadRef.current();
  }, [run.id, run.status]);

  useEffect(() => {
    if (finished) return;
    const t = setInterval(() => void loadRef.current(), Math.max(5, Math.min(poll, 15)) * 1000);
    return () => clearInterval(t);
  }, [finished, poll]);

  const toggle = (jobId: number, n: number) => {
    const key = `${jobId}-${n}`;
    const next = !openSteps[key];
    setOpenSteps((o) => ({ ...o, [key]: next }));
    if (next && logs[jobId] === undefined && !logBusy[jobId]) void loadLog(jobId);
  };

  const download = async (a: gh.Artifact) => {
    setBusy(`art-${a.id}`);
    setErr(null);
    setMsg(null);
    try {
      if (Platform.OS === "web") throw new Error("Saving .dylib files to the phone works in the installed app.");
      const dylibs = await gh.downloadArtifact(token, repo, a.id);
      if (dylibs.length === 0) throw new Error("This artifact contains no .dylib file.");
      for (const d of dylibs) {
        const file = new FileSystem.File(FileSystem.Paths.document, `${project.id}-${run.id}-${d.name}`);
        if (file.exists) file.delete();
        file.create();
        file.write(d.bytes);
        addArtifact({ projectId: project.id, fileName: d.name, runId: run.id, size: d.bytes.length, uri: file.uri });
      }
      setMsg(`Downloaded ${dylibs.map((d) => d.name).join(", ")}.`);
    } catch (e) {
      console.error("Download failed", e);
      setErr(e instanceof Error ? e.message : "Download failed.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: 10, paddingTop: 10 }}>
      {err ? <ErrorBanner message={err} onRetry={load} /> : null}
      {msg ? <Text style={s.ok}>{msg}</Text> : null}
      {!jobs && !err ? <ActivityIndicator color={Colors.accent} /> : null}
      {jobs?.length === 0 ? <Text style={s.muted}>No jobs have started for this run yet.</Text> : null}
      {jobs?.map((j) => {
        const js = stateOf(j.status, j.conclusion);
        const jd = gh.spanSeconds(j.startedAt, j.completedAt);
        return (
          <View key={j.id} style={s.job} testID={`job-${j.id}`}>
            <View style={s.jobHead}>
              <Ionicons name={js.icon} size={22} color={js.color} />
              <View style={{ flex: 1 }}>
                <Text style={s.jobName} numberOfLines={2}>{j.name}</Text>
                <Text style={[s.muted, { color: js.color }]}>{js.label}{jd !== null ? ` in ${gh.formatDuration(jd)}` : ""}</Text>
              </View>
            </View>
            {j.steps.length === 0 ? <Text style={s.muted}>Steps appear once the runner picks up this job.</Text> : null}
            {j.steps.map((st) => (
              <StepRow key={st.number} step={st} jobId={j.id} logText={logs[j.id] ?? null} logLoading={!!logBusy[j.id]} logError={logErr[j.id] ?? null}
                open={!!openSteps[`${j.id}-${st.number}`]} onToggle={() => toggle(j.id, st.number)} />
            ))}
          </View>
        );
      })}
      {arts.map((a) => (
        <View key={a.id} style={s.rowBetween}>
          <Text style={s.jobName} numberOfLines={1}>{a.name}{a.expired ? " (expired)" : ""}</Text>
          {!a.expired ? <Button label="Download .dylib" icon="download" onPress={() => download(a)} loading={busy === `art-${a.id}`} testID={`download-${a.id}`} /> : null}
        </View>
      ))}
      {finished && arts.length === 0 && jobs ? <Text style={s.muted}>This run produced no artifacts.</Text> : null}
    </View>
  );
}

export function BuildsPanel({ project, watchSince = null }: { project: Project; watchSince?: number | null }) {
  const token = useKeyStore((k) => k.token);
  const cache = useAppStore((st) => st.runs[project.id]);
  const setRuns = useAppStore((st) => st.setRuns);
  const poll = useAppStore((st) => st.settings.pollSeconds);
  const artifacts = useAppStore((st) => st.artifacts);
  const removeArtifact = useAppStore((st) => st.removeArtifact);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const etagRef = useRef<string | null>(cache?.etag ?? null);
  const repo = project.repo;

  const refresh = useCallback(async () => {
    if (!token || !repo) return;
    setLoading(true);
    try {
      const res = await gh.listRuns(token, repo, etagRef.current);
      if (res.notModified) {
        if (cache) setRuns(project.id, { ...cache, fetchedAt: Date.now() });
      } else if (res.data) {
        etagRef.current = res.etag;
        setRuns(project.id, { runs: res.data, fetchedAt: Date.now(), etag: res.etag });
      }
      setErr(null);
    } catch (e) {
      console.error("Runs refresh failed", e);
      setErr(e instanceof Error ? e.message : "Could not load builds.");
    } finally {
      setLoading(false);
    }
  }, [token, repo, project.id, cache, setRuns]);

  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch only when the key or repository changes
  useEffect(() => {
    void refreshRef.current();
  }, [token, repo]);

  // After a push, GitHub queues a run a few seconds later: poll briskly for a minute.
  useEffect(() => {
    if (!watchSince) return;
    const t = setInterval(() => {
      if (Date.now() - watchSince > 60000) return clearInterval(t);
      etagRef.current = null;
      void refreshRef.current();
    }, 5000);
    return () => clearInterval(t);
  }, [watchSince]);

  const active = useMemo(() => cache?.runs.some((r) => r.status !== "completed") ?? false, [cache]);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void refreshRef.current(), Math.max(15, poll) * 1000);
    return () => clearInterval(t);
  }, [active, poll]);

  const build = async () => {
    if (!token || !repo) return;
    setBusy("build");
    setInfo(null);
    try {
      await gh.dispatchBuild(token, repo, project.branch);
      setInfo(`Build dispatched on ${project.branch}. It appears below once GitHub queues it.`);
      etagRef.current = null;
      setTimeout(() => void refreshRef.current(), 4000);
    } catch (e) {
      console.error("Dispatch failed", e);
      setErr(e instanceof Error ? e.message : "Could not start the build. Push Build.yml first.");
    } finally {
      setBusy(null);
    }
  };

  const cancel = async (r: WorkflowRun) => {
    if (!token || !repo) return;
    setBusy(`cancel-${r.id}`);
    try {
      await gh.cancelRun(token, repo, r.id);
      etagRef.current = null;
      setTimeout(() => void refreshRef.current(), 2000);
    } catch (e) {
      console.error("Cancel failed", e);
      setErr(e instanceof Error ? e.message : "Could not cancel.");
    } finally {
      setBusy(null);
    }
  };

  const mine = useMemo(() => artifacts.filter((a) => a.projectId === project.id), [artifacts, project.id]);
  const runs = cache?.runs ?? [];
  const stats = useMemo(() => {
    const done = runs.filter((r) => r.status === "completed");
    return { total: runs.length, ok: done.filter((r) => r.conclusion === "success").length, bad: done.filter((r) => r.conclusion === "failure").length };
  }, [runs]);

  const share = async (uri: string) => {
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(uri, { dialogTitle: "Share .dylib" });
    } catch (e) {
      console.error("Share failed", e);
      setErr(e instanceof Error ? e.message : "Could not share the file.");
    }
  };
  const removeFile = (id: string, uri: string) => {
    try {
      const f = new FileSystem.File(uri);
      if (f.exists) f.delete();
      removeArtifact(id);
    } catch (e) {
      console.error("Remove artifact failed", e);
      setErr("The file could not be deleted from the phone.");
    }
  };

  if (!repo) return <EmptyState icon="logo-github" title="Link a repository" body="Builds run on GitHub Actions. Link or create a repository in Files first, then push your files." />;
  if (!token) return <EmptyState icon="key-outline" title="GitHub key needed" body="Add your GitHub personal access token in Settings to see and start builds." />;

  return (
    <View style={{ gap: 14 }}>
      <Card>
        <View style={s.rowBetween}>
          <Text style={s.stat} testID="build-stats">{stats.total} {stats.total === 1 ? "run" : "runs"} · {stats.total ? Math.round((stats.ok / stats.total) * 100) : 0}% succeeded · {mine.length} downloaded</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><Button label="Build" icon="hammer" onPress={build} loading={busy === "build"} testID="build-btn" /></View>
          <View style={{ flex: 1 }}><Button label="Refresh" icon="refresh" variant="secondary" onPress={refresh} loading={loading} testID="refresh-runs" /></View>
        </View>
        {cache ? <Text style={s.muted}>Updated {formatDateTime(cache.fetchedAt)} · {repo}@{project.branch}</Text> : null}
        {info ? <Text style={s.ok}>{info}</Text> : null}
      </Card>
      {err ? <ErrorBanner message={err + (cache ? " Showing the last runs fetched." : "")} onRetry={refresh} /> : null}
      <SectionTitle>Build runs</SectionTitle>
      {loading && !cache ? <ActivityIndicator color={Colors.accent} /> : null}
      {cache && runs.length === 0 ? <EmptyState icon="construct-outline" title="No builds yet" body="This repository has no workflow runs. Push your files, then tap Build." /> : null}
      {runs.map((r) => {
        const st = statusOf(r);
        const isOpen = open === r.id;
        return (
          <View key={r.id} style={s.run}>
            <Pressable accessibilityRole="button" testID={`run-${r.id}`} onPress={() => setOpen(isOpen ? null : r.id)} style={{ gap: 6 }}>
              <View style={s.rowBetween}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                  <Ionicons name={st.icon} size={18} color={st.color} />
                  <Text style={[s.jobName, { color: st.color }]}>{st.label}</Text>
                  <Text style={s.muted}>#{r.runNumber}</Text>
                </View>
                <Text style={s.muted}>{gh.formatDuration(gh.runDurationSeconds(r))}</Text>
              </View>
              <Text style={s.jobName} numberOfLines={1}>{r.title}</Text>
              <Text style={s.muted} numberOfLines={1}>{r.branch} · {r.sha.slice(0, 7)} · {formatDateTime(r.createdAt)}</Text>
            </Pressable>
            {r.status !== "completed" ? <Button label="Cancel build" variant="danger" onPress={() => cancel(r)} loading={busy === `cancel-${r.id}`} testID={`cancel-${r.id}`} /> : null}
            {isOpen ? <RunDetail project={project} run={r} token={token} /> : null}
          </View>
        );
      })}
      <SectionTitle>Downloaded on this phone</SectionTitle>
      {mine.length === 0 ? <Text style={s.muted}>No .dylib files downloaded yet.</Text> : null}
      {mine.map((a) => (
        <View key={a.id} style={s.run}>
          <Text style={s.jobName} numberOfLines={1}>{a.fileName}</Text>
          <Text style={s.muted}>Run #{a.runId} · {(a.size / 1024).toFixed(1)} KB · {formatDateTime(a.savedAt)}</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}><Button label="Share" icon="share-outline" variant="secondary" onPress={() => share(a.uri)} testID={`share-${a.id}`} /></View>
            <View style={{ flex: 1 }}><Button label="Delete" icon="trash-outline" variant="danger" onPress={() => removeFile(a.id, a.uri)} testID={`remove-artifact-${a.id}`} /></View>
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  stat: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.text, flexShrink: 1 },
  muted: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textSecondary },
  ok: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.success },
  run: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.card, padding: 12, gap: 8 },
  job: { backgroundColor: Colors.elevated, borderRadius: Radius.input, padding: 10, gap: 6 },
  jobName: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.text, flexShrink: 1 },
  jobHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 4 },
  stepBox: { borderTopWidth: 1, borderTopColor: Colors.border },
  stepHead: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingVertical: 8 },
  stepName: { fontFamily: Fonts.mono, fontSize: 13, color: Colors.text },
  logBox: { backgroundColor: "#010409", borderRadius: Radius.input, padding: 10, gap: 6, marginBottom: 8 },
  logText: { fontFamily: Fonts.mono, fontSize: 11, color: Colors.text },
});

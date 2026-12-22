import { randomUUID } from "expo-crypto";
import { persist } from "zustand/middleware";
import { createWithEqualityFn } from "zustand/traditional";
import { PRESETS } from "@/lib/templates";
import { startFreshForEachAccount } from "./account";
import { appStorage, trackLoading, useStorageStatus } from "./storage";
import {
  DEFAULT_SETTINGS,
  type BuiltinPresetId,
  type DownloadedArtifact,
  type PresetDef,
  type Project,
  type RunsCache,
  type Settings,
} from "./types";

interface AppStore {
  projects: Project[];
  settings: Settings;
  presets: PresetDef[];
  addPreset: (label: string, blurb: string, base: BuiltinPresetId) => void;
  updatePreset: (id: string, patch: Partial<Pick<PresetDef, "label" | "blurb" | "base">>) => void;
  removePreset: (id: string) => void;
  runs: Record<string, RunsCache>;
  artifacts: DownloadedArtifact[];
  addProject: (p: Omit<Project, "id" | "createdAt" | "updatedAt" | "base" | "repo" | "lastSyncedCommit" | "remoteHead" | "remoteEtag" | "remoteCheckedAt">) => string;
  updateProject: (id: string, patch: Partial<Project>, touch?: boolean) => void;
  removeProject: (id: string) => void;
  replaceAll: (projects: Project[], settings: Settings) => void;
  setSettings: (patch: Partial<Settings>) => void;
  setRuns: (projectId: string, cache: RunsCache) => void;
  addArtifact: (a: Omit<DownloadedArtifact, "id" | "savedAt">) => void;
  removeArtifact: (id: string) => void;
}

export const useAppStore = createWithEqualityFn<AppStore>()(
  persist(
    (set) => ({
      projects: [],
      settings: DEFAULT_SETTINGS,
      presets: PRESETS,
      addPreset: (label, blurb, base) =>
        set((s) => ({ presets: [...s.presets, { id: `custom-${randomUUID()}`, label: label.trim(), blurb: blurb.trim(), base, custom: true }] })),
      updatePreset: (id, patch) =>
        set((s) => ({ presets: s.presets.map((x) => (x.id === id ? { ...x, ...patch, label: (patch.label ?? x.label).trim() } : x)) })),
      removePreset: (id) => set((s) => ({ presets: s.presets.filter((x) => !(x.id === id && x.custom)) })),
      runs: {},
      artifacts: [],
      addProject: (p) => {
        const id = randomUUID();
        const now = Date.now();
        const project: Project = {
          ...p,
          id,
          base: {},
          repo: null,
          lastSyncedCommit: null,
          remoteHead: null,
          remoteEtag: null,
          remoteCheckedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        set((s) => ({ projects: [project, ...s.projects] }));
        return id;
      },
      updateProject: (id, patch, touch = true) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === id ? { ...p, ...patch, updatedAt: touch ? Date.now() : p.updatedAt } : p
          ),
        })),
      replaceAll: (projects, settings) => set({ projects, settings: { ...DEFAULT_SETTINGS, ...settings }, runs: {}, artifacts: [] }),
      removeProject: (id) =>
        set((s) => {
          const { [id]: _removed, ...runs } = s.runs;
          return {
            projects: s.projects.filter((p) => p.id !== id),
            runs,
            artifacts: s.artifacts.filter((a) => a.projectId !== id),
          };
        }),
      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      setRuns: (projectId, cache) => set((s) => ({ runs: { ...s.runs, [projectId]: cache } })),
      addArtifact: (a) =>
        set((s) => ({
          artifacts: [
            { ...a, id: randomUUID(), savedAt: Date.now() },
            ...s.artifacts.filter((x) => !(x.projectId === a.projectId && x.uri === a.uri)),
          ],
        })),
      removeArtifact: (id) => set((s) => ({ artifacts: s.artifacts.filter((a) => a.id !== id) })),
    }),
    {
      name: "app-storage",
      storage: appStorage(),
      onRehydrateStorage: trackLoading,
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<AppStore>;
        const savedPresets = Array.isArray(s.presets) ? s.presets : [];
        const builtins = PRESETS.map((b) => savedPresets.find((x) => x.id === b.id) ?? b);
        const customs = savedPresets.filter((x) => x.custom);
        return { ...current, ...s, presets: [...builtins, ...customs], settings: { ...DEFAULT_SETTINGS, ...(s.settings ?? {}) } };
      },
    }
  )
);

startFreshForEachAccount(useAppStore);

export const retryLoading = () => {
  if (useStorageStatus.getState().phase === "error") void useAppStore.persist.rehydrate();
};
export const retrySaving = () => useAppStore.setState({});

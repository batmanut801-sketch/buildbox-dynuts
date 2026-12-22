export type BuiltinPresetId = "theos" | "substrate" | "minimal" | "blank";
export type PresetId = string;
export interface PresetDef {
  id: PresetId;
  label: string;
  blurb: string;
  /** Built-in template whose files this preset generates. */
  base: BuiltinPresetId;
  custom: boolean;
}

export interface Project {
  id: string;
  name: string;
  bundleId: string;
  preset: PresetId;
  /** What the project does. */
  note?: string;
  files: Record<string, string>;
  /** File contents as of the last sync with GitHub. */
  base: Record<string, string>;
  repo: string | null;
  branch: string;
  lastSyncedCommit: string | null;
  remoteHead: string | null;
  remoteEtag: string | null;
  remoteCheckedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface WorkflowRun {
  id: number;
  runNumber: number;
  title: string;
  status: string;
  conclusion: string | null;
  branch: string;
  sha: string;
  event: string;
  createdAt: string;
  startedAt: string | null;
  updatedAt: string;
  htmlUrl: string;
}

export interface RunsCache {
  runs: WorkflowRun[];
  fetchedAt: number;
  etag: string | null;
}

export interface DownloadedArtifact {
  id: string;
  projectId: string;
  fileName: string;
  runId: number;
  size: number;
  uri: string;
  savedAt: number;
}

export interface Settings {
  maintainer: string;
  bundlePrefix: string;
  branch: string;
  confirmBeforePush: boolean;
  fontSize: 12 | 14 | 16;
  arch: "arm64" | "arm64e" | "arm64 arm64e";
  sdk: string;
  pollSeconds: 15 | 30 | 60;
}

export const DEFAULT_SETTINGS: Settings = {
  maintainer: "",
  bundlePrefix: "com.example",
  branch: "main",
  confirmBeforePush: true,
  fontSize: 14,
  arch: "arm64",
  sdk: "16.5",
  pollSeconds: 30,
};

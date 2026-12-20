import { DEFAULT_SETTINGS, type Project, type Settings } from "@/store/types";

export const BACKUP_KIND = "dylix-backup";
export const BACKUP_VERSION = 1;

export interface BackupData {
  kind: typeof BACKUP_KIND;
  version: number;
  createdAt: string;
  projects: Project[];
  settings: Settings;
  githubKey: string | null;
}

export function createBackup(projects: Project[], settings: Settings, githubKey: string | null, now = new Date()): string {
  const data: BackupData = { kind: BACKUP_KIND, version: BACKUP_VERSION, createdAt: now.toISOString(), projects, settings, githubKey };
  return JSON.stringify(data, null, 2);
}

export function backupFileName(now = new Date()): string {
  return `dynuts-backup-${now.toISOString().slice(0, 10)}.json`;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrMap = (v: unknown): v is Record<string, string> => isRecord(v) && Object.values(v).every((x) => typeof x === "string");

function parseProject(v: unknown, i: number): Project {
  if (!isRecord(v) || typeof v.id !== "string" || typeof v.name !== "string" || typeof v.bundleId !== "string" || !isStrMap(v.files)) {
    throw new Error(`Project ${i + 1} in the backup is damaged.`);
  }
  const now = Date.now();
  return {
    id: v.id,
    name: v.name,
    bundleId: v.bundleId,
    preset: (typeof v.preset === "string" && v.preset ? v.preset : "blank") as Project["preset"],
    note: typeof v.note === "string" ? v.note : undefined,
    files: v.files,
    base: isStrMap(v.base) ? v.base : {},
    repo: typeof v.repo === "string" ? v.repo : null,
    branch: typeof v.branch === "string" ? v.branch : DEFAULT_SETTINGS.branch,
    lastSyncedCommit: typeof v.lastSyncedCommit === "string" ? v.lastSyncedCommit : null,
    remoteHead: typeof v.remoteHead === "string" ? v.remoteHead : null,
    remoteEtag: null,
    remoteCheckedAt: null,
    createdAt: typeof v.createdAt === "number" ? v.createdAt : now,
    updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : now,
  };
}

/** Validates backup text; throws a readable Error when it is not a Dynuts backup. */
export function parseBackup(text: string): BackupData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file is not a Dynuts backup.");
  }
  if (!isRecord(raw) || raw.kind !== BACKUP_KIND || !Array.isArray(raw.projects)) throw new Error("This file is not a Dynuts backup.");
  if (typeof raw.version !== "number" || raw.version > BACKUP_VERSION) throw new Error("This backup was made by a newer version of Dynuts.");
  const projects = raw.projects.map(parseProject);
  if (new Set(projects.map((p) => p.id)).size !== projects.length) throw new Error("The backup lists the same project twice.");
  const s = isRecord(raw.settings) ? raw.settings : {};
  const settings = { ...DEFAULT_SETTINGS, ...s } as Settings;
  return {
    kind: BACKUP_KIND,
    version: raw.version,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    projects,
    settings,
    githubKey: typeof raw.githubKey === "string" && raw.githubKey ? raw.githubKey : null,
  };
}

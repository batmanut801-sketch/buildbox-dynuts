import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { PresetId, Project } from "@/store/types";

export const META_PATH = ".dynuts/project.json";
const MAX_FILES = 400;
const MAX_FILE_BYTES = 2_000_000;

export interface ImportedProject {
  name: string;
  bundleId: string;
  preset: PresetId;
  branch: string | null;
  files: Record<string, string>;
}

const PRESETS: PresetId[] = ["theos", "substrate", "minimal", "blank"];

export function exportFileName(name: string): string {
  return `${name.replace(/[^A-Za-z0-9._-]/g, "_") || "project"}.dynuts.zip`;
}

export function packProject(p: Pick<Project, "name" | "bundleId" | "preset" | "branch" | "files">): Uint8Array {
  const entries: Record<string, Uint8Array> = {
    [META_PATH]: strToU8(JSON.stringify({ name: p.name, bundleId: p.bundleId, preset: p.preset, branch: p.branch }, null, 2)),
  };
  for (const [path, content] of Object.entries(p.files)) entries[path] = strToU8(content);
  return zipSync(entries);
}

const looksBinary = (b: Uint8Array) => b.subarray(0, 4096).includes(0);

/** Reads a project archive made by the app or a GitHub "Download ZIP" (single top folder is stripped). */
export function unpackProject(bytes: Uint8Array, fallbackName: string): ImportedProject {
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes);
  } catch {
    throw new Error("That file is not a valid zip archive.");
  }
  let paths = Object.keys(raw).filter((p) => !p.endsWith("/") && !p.startsWith("__MACOSX/"));
  if (paths.length === 0) throw new Error("The archive has no files.");
  const tops = new Set(paths.map((p) => p.split("/")[0]));
  const strip = tops.size === 1 && paths.every((p) => p.includes("/")) && !paths.includes(META_PATH) ? `${[...tops][0]}/` : "";
  const files: Record<string, string> = {};
  let meta: Partial<ImportedProject> = {};
  paths = paths.map((p) => p);
  for (const full of paths) {
    const path = strip ? full.slice(strip.length) : full;
    const data = raw[full];
    if (!path || path.split("/").includes("..") || path.startsWith("/")) continue;
    if (path === META_PATH) {
      try {
        meta = JSON.parse(strFromU8(data)) as Partial<ImportedProject>;
      } catch {
        /* ignore bad metadata */
      }
      continue;
    }
    if (path.startsWith(".git/") || data.length > MAX_FILE_BYTES || looksBinary(data)) continue;
    files[path] = strFromU8(data);
  }
  if (Object.keys(files).length === 0) throw new Error("The archive has no text files to import.");
  if (Object.keys(files).length > MAX_FILES) throw new Error(`The archive has more than ${MAX_FILES} files.`);
  const control = files.control?.match(/^Package:\s*(\S+)/m)?.[1];
  const base = fallbackName.replace(/\.dynuts\.zip$|\.zip$/i, "").replace(/[^A-Za-z0-9._-]/g, "") || "Imported";
  return {
    name: typeof meta.name === "string" && meta.name ? meta.name : base,
    bundleId: typeof meta.bundleId === "string" && meta.bundleId ? meta.bundleId : control ?? `com.example.${base.toLowerCase()}`,
    preset: typeof meta.preset === "string" && meta.preset ? meta.preset : "blank",
    branch: typeof meta.branch === "string" ? meta.branch : null,
    files,
  };
}

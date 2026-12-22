import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { Platform } from "react-native";
import { validateFilePath } from "@/lib/templates";

export interface ImportResult {
  files: Record<string, string>;
  skipped: string[];
}

const MAX_BYTES = 1024 * 1024;
const MAX_FILES = 500;
const SKIP_DIRS = new Set([".git", "node_modules", ".build", ".theos", "packages", ".DS_Store"]);

const decode = (bytes: Uint8Array): string | null => {
  if (bytes.length > MAX_BYTES) return null;
  const probe = bytes.subarray(0, 4096);
  if (probe.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
};

const cleanPath = (p: string) => p.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/{2,}/g, "/");

/** Adds one file to the result, or records why it was skipped. */
function accept(out: ImportResult, path: string, bytes: Uint8Array, existing: string[]) {
  const p = cleanPath(path);
  const text = decode(bytes);
  if (text === null) return void out.skipped.push(`${p} (binary or over 1 MB)`);
  const bad = validateFilePath(p, []);
  if (bad) return void out.skipped.push(`${p} (${bad})`);
  void existing;
  out.files[p] = text;
}

async function walk(dir: FileSystem.Directory, prefix: string, out: ImportResult, existing: string[]): Promise<void> {
  for (const entry of dir.list()) {
    if (Object.keys(out.files).length >= MAX_FILES) return void out.skipped.push("more files (limit 500)");
    const name = entry.name;
    if (SKIP_DIRS.has(name)) continue;
    if (entry instanceof FileSystem.Directory) await walk(entry, `${prefix}${name}/`, out, existing);
    else accept(out, `${prefix}${name}`, await (entry as FileSystem.File).bytes(), existing);
  }
}

/** Lets the person choose files; null when cancelled. */
export async function importPickedFiles(existing: string[]): Promise<ImportResult | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: "*/*", multiple: true, copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const out: ImportResult = { files: {}, skipped: [] };
  for (const a of res.assets) {
    const bytes = Platform.OS === "web" && a.file ? new Uint8Array(await a.file.arrayBuffer()) : await new FileSystem.File(a.uri).bytes();
    accept(out, a.name, bytes, existing);
  }
  return out;
}

/** Native folder picker; keeps relative paths below the chosen folder. */
export async function importPickedFolder(existing: string[]): Promise<ImportResult | null> {
  if (Platform.OS === "web") return importWebFolder(existing);
  let dir: FileSystem.Directory;
  try {
    dir = await FileSystem.Directory.pickDirectoryAsync();
  } catch (e) {
    if (/cancel/i.test(String((e as Error)?.message ?? e))) return null;
    throw e;
  }
  const out: ImportResult = { files: {}, skipped: [] };
  await walk(dir, "", out, existing);
  return out;
}

function importWebFolder(existing: string[]): Promise<ImportResult | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.setAttribute("webkitdirectory", "");
    input.onchange = async () => {
      try {
        const list = Array.from(input.files ?? []);
        if (!list.length) return resolve(null);
        const out: ImportResult = { files: {}, skipped: [] };
        for (const f of list) {
          const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
          const parts = rel.split("/");
          if (parts.slice(0, -1).some((d) => SKIP_DIRS.has(d))) continue;
          accept(out, parts.length > 1 ? parts.slice(1).join("/") : rel, new Uint8Array(await f.arrayBuffer()), existing);
        }
        resolve(out);
      } catch (e) {
        reject(e);
      }
    };
    input.click();
  });
}

import { filterPlistName, slug } from "@/lib/templates";

export interface MetaFields {
  name: string;
  bundleId: string;
  iosVersion: string;
}

const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function validateIosVersion(v: string): string | null {
  if (!v.trim()) return "iOS version is required.";
  if (!/^\d{1,2}(\.\d{1,2}){0,2}$/.test(v.trim())) return "Use a version like 16.5.";
  return null;
}

/** Reads the target iOS version from a Makefile's TARGET line. */
export function readIosVersion(files: Record<string, string>, fallback: string): string {
  const m = files.Makefile?.match(/^TARGET\s*[:?]?=\s*iphone:clang:[^:\s]+:([\d.]+)/m);
  return m?.[1] ?? fallback;
}

/**
 * Updates the app name, bundle ID and iOS version inside the project files.
 * Only the known fields are rewritten; every other edit is preserved.
 */
export function syncFiles(files: Record<string, string>, prev: MetaFields, next: MetaFields): Record<string, string> {
  const out: Record<string, string> = { ...files };
  const oldSlug = slug(prev.name);
  const newSlug = slug(next.name);
  const rep = (path: string, fn: (t: string) => string) => {
    if (typeof out[path] === "string") out[path] = fn(out[path]);
  };

  if (prev.name !== next.name || prev.bundleId !== next.bundleId) {
    rep("control", (t) =>
      t
        .replace(/^Package:.*$/m, `Package: ${next.bundleId}`)
        .replace(/^Name:.*$/m, `Name: ${next.name}`)
        .replace(new RegExp(`^Description: ${esc(prev.name)} dynamic library$`, "m"), `Description: ${next.name} dynamic library`),
    );
    for (const path of Object.keys(out)) {
      if (!/\.(x|xm|m|mm|c|cpp|h)$/.test(path)) continue;
      rep(path, (t) => {
        let r = t;
        if (prev.name !== next.name && prev.name) {
          r = r.split(`[${prev.name}]`).join(`[${next.name}]`);
          if (r.startsWith(`// ${prev.name}\n`)) r = `// ${next.name}${r.slice(prev.name.length + 3)}`;
        }
        if (prev.bundleId !== next.bundleId && prev.bundleId) r = r.split(` in ${prev.bundleId}"`).join(` in ${next.bundleId}"`);
        return r;
      });
    }
  }

  if (oldSlug !== newSlug) {
    rep("Makefile", (t) =>
      t
        .replace(/^TWEAK_NAME\s*=.*$/m, `TWEAK_NAME = ${newSlug}`)
        .replace(new RegExp(`\\b${esc(oldSlug)}_(?=[A-Z]+\\b)`, "g"), `${newSlug}_`),
    );
    const oldPlist = filterPlistName(prev.name);
    const newPlist = filterPlistName(next.name);
    if (oldPlist in out && !(newPlist in out)) {
      out[newPlist] = out[oldPlist];
      delete out[oldPlist];
    }
    if (/_init\(/.test(out["Tweak.x"] ?? "")) rep("Tweak.x", (t) => t.split(`${oldSlug}_init`).join(`${newSlug}_init`));
  }

  if (prev.iosVersion !== next.iosVersion) {
    const v = next.iosVersion.trim();
    rep("Makefile", (t) => t.replace(/^(TARGET\s*[:?]?=\s*iphone:clang:[^:\s]+:)[\d.]+/m, `$1${v}`));
    rep(".github/workflows/Build.yml", (t) => t.replace(/arm64-apple-ios[\d.]+/g, `arm64-apple-ios${v}`));
  }
  return out;
}

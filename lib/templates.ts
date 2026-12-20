import type { BuiltinPresetId, PresetDef, PresetId, Settings } from "@/store/types";

export const FILE_ORDER = ["Tweak.x", "control", "Info.plist", "Makefile", ".github/workflows/Build.yml"];
/** Theos requires the filter plist to be named after TWEAK_NAME. */
export const filterPlistName = (name: string) => `${slug(name)}.plist`;
export const fileOrderFor = (name: string) => FILE_ORDER.map((f) => (f === "Info.plist" ? filterPlistName(name) : f));
export const PRESETS: PresetDef[] = [
  { id: "theos", label: "Theos Tweak", blurb: "Logos hooks for SpringBoard", base: "theos", custom: false },
  { id: "substrate", label: "Substrate Hook", blurb: "MSHookMessageEx hooks", base: "substrate", custom: false },
  { id: "minimal", label: "Minimal Dylib", blurb: "Constructor only", base: "minimal", custom: false },
  { id: "blank", label: "Blank", blurb: "Empty source file", base: "blank", custom: false },
];
export const BASE_OPTIONS: { value: BuiltinPresetId; label: string }[] = PRESETS.map((p) => ({ value: p.base, label: p.label }));
export const presetLabel = (id: PresetId, list: PresetDef[] = PRESETS) => list.find((p) => p.id === id)?.label ?? "Removed preset";
export const presetBase = (id: PresetId, list: PresetDef[] = PRESETS): BuiltinPresetId => list.find((p) => p.id === id)?.base ?? "blank";
export function validatePresetName(name: string, list: PresetDef[], selfId?: string): string | null {
  const n = name.trim();
  if (!n) return "Enter a preset name.";
  if (n.length > 40) return "Use 40 characters or fewer.";
  if (list.some((p) => p.id !== selfId && p.label.toLowerCase() === n.toLowerCase())) return "A preset with this name already exists.";
  return null;
}
export const shortName = (path: string) => path.split("/").pop() ?? path;

export const slug = (name: string) => name.replace(/[^A-Za-z0-9_]/g, "") || "Tweak";

export const BUILD_WORKFLOW = String.raw`name: Build and Release Dylib

on:
  push:
    branches: [ main, master ]
    paths-ignore:
      - 'build/**'
  workflow_dispatch:

jobs:
  build:
    runs-on: macos-latest

    permissions:
      contents: write

    steps:
      - name: Checkout repository
        uses: actions/checkout@v7

      - name: Install Theos and iOS SDK
        run: |
          BASE="https://""github.com"
          git clone --depth 1 --recursive --shallow-submodules "$BASE/theos/theos.git" "$HOME/theos"
          mkdir -p "$HOME/theos/sdks"
          curl -L "$BASE/theos/sdks/archive/master.tar.gz" | tar -xz -C "$HOME/theos/sdks" --strip-components=1
          echo "THEOS=$HOME/theos" >> "$GITHUB_ENV"
      - name: Update Theos vendor headers
        run: |
          $THEOS/bin/update-theos
          mkdir -p "$THEOS/vendor/include/CydiaSubstrate"
          cp "$THEOS/vendor/lib/CydiaSubstrate.framework/Headers/CydiaSubstrate.h" "$THEOS/vendor/include/CydiaSubstrate/"
      - name: Install Dependencies
        run: brew install ldid

      - name: Static Analysis and Syntax Validation
        run: |
          fail=0
          # Required project files
          for f in Makefile control; do
            if [ ! -f "$f" ]; then echo "::error::Missing required file: $f"; fail=1; fi
          done
          # control file: required fields
          if [ -f control ]; then
            for k in Package Name Version Architecture; do
              grep -q "^$k:" control || { echo "::error file=control::Missing field '$k:'"; fail=1; }
            done
          fi
          # Makefile: Theos includes and dry run
          if [ -f Makefile ]; then
            grep -q "tweak.mk\|library.mk" Makefile || { echo "::error file=Makefile::No Theos tweak.mk/library.mk include"; fail=1; }
            make -n >/dev/null 2>/tmp/make_check.log || { echo "::error file=Makefile::Makefile check failed"; cat /tmp/make_check.log; fail=1; }
          fi
          # Property lists
          while IFS= read -r p; do
            plutil -lint "$p" || fail=1
          done < <(find . -name "*.plist" -not -path "./.theos/*" -not -path "./packages/*" -not -path "./.git/*")
          # Source syntax: preprocess Logos, then clang -fsyntax-only
          SDK=$(ls -d "$HOME"/theos/sdks/iPhoneOS*.sdk 2>/dev/null | sort | tail -n 1)
          [ -n "$SDK" ] || SDK=$(xcrun --sdk iphoneos --show-sdk-path 2>/dev/null || true)
          [ -n "$SDK" ] || { echo "::error::iOS SDK not found"; fail=1; }
          mkdir -p .lint_tmp
          while IFS= read -r src; do
            case "$src" in
              *.x|*.xm) case "$src" in *.xm) ext="mm" ;; *) ext="m" ;; esac
                out=".lint_tmp/$(echo "$src" | tr '/' '_').$ext"
                "$THEOS/bin/logos.pl" "$src" > "$out" || { echo "::error file=$src::Logos preprocessing failed"; fail=1; continue; }
                lang="objective-c"; [ "$ext" = "mm" ] && lang="objective-c++" ;;
              *.m) out="$src"; lang="objective-c" ;;
              *.mm) out="$src"; lang="objective-c++" ;;
              *.cpp|*.cc) out="$src"; lang="c++" ;;
              *.c) out="$src"; lang="c" ;;
              *) continue ;;
            esac
            echo "Checking $src"
            clang -fsyntax-only -x "$lang" -fobjc-arc -arch arm64 -target arm64-apple-ios13.0 -isysroot "$SDK" -I"$THEOS/include" -I"$THEOS/vendor/include" -F"$THEOS/vendor/lib" -I. -Wno-everything -Werror=implicit-function-declaration "$out" || { echo "::error file=$src::Syntax check failed"; fail=1; }
          done < <(find . \( -name "*.x" -o -name "*.xm" -o -name "*.m" -o -name "*.mm" -o -name "*.c" -o -name "*.cpp" -o -name "*.cc" \) -not -path "./.theos/*" -not -path "./.lint_tmp/*" -not -path "./packages/*" -not -path "./.git/*")
          rm -rf .lint_tmp
          if [ "$fail" -ne 0 ]; then echo "Validation failed; skipping build."; exit 1; fi
          echo "Validation passed."

      - name: Compile Dylib
        run: |
          make package FINALPACKAGE=1
          mkdir -p build
          find .theos -name "*.dylib" -not -path "*/obj/debug/*" -exec cp {} build/ \;
          cp packages/*.deb build/ || true
          ls -la build/

      - name: Publish to Releases
        uses: softprops/action-gh-release@v3
        with:
          tag_name: latest-build
          name: Latest Compiled Dylib
          files: |
            build/*.dylib
            build/*.deb
`;

interface Meta {
  name: string;
  bundleId: string;
  preset: PresetId;
  settings: Settings;
}

export const CUSTOM_CODE_MARKER = "// ======> PUT YOUR CUSTOM CODE HERE <======";
const MK = `${CUSTOM_CODE_MARKER}\n\n`;

function source({ name, bundleId, preset }: Meta): string {
  switch (preset) {
    case "theos":
      return `// ${name}\n#import <UIKit/UIKit.h>\n\n%hook SpringBoard\n- (void)applicationDidFinishLaunching:(id)application {\n    %orig;\n    NSLog(@"[${name}] loaded in ${bundleId}");\n}\n%end\n\n${MK}%ctor {\n    NSLog(@"[${name}] constructor");\n}\n`;
    case "substrate":
      return `// ${name}\n#import <Foundation/Foundation.h>\n#import <objc/runtime.h>\n#import <substrate.h>\n\nstatic void (*orig_viewDidLoad)(id, SEL);\nstatic void hooked_viewDidLoad(id self, SEL _cmd) {\n    orig_viewDidLoad(self, _cmd);\n    NSLog(@"[${name}] viewDidLoad hooked");\n}\n\n${MK}__attribute__((constructor)) static void init(void) {\n    MSHookMessageEx(objc_getClass("UIViewController"), @selector(viewDidLoad),\n        (IMP)hooked_viewDidLoad, (IMP *)&orig_viewDidLoad);\n}\n`;
    case "minimal":
      return `#import <Foundation/Foundation.h>\n\n${MK}__attribute__((constructor)) static void ${slug(name)}_init(void) {\n    NSLog(@"[${name}] dylib loaded");\n}\n`;
    default:
      return "";
  }
}

export function makeFiles(meta: Meta): Record<string, string> {
  const { name, bundleId, settings } = meta;
  const s = slug(name);
  const author = settings.maintainer.trim() || "Developer";
  const archs = settings.arch;
  return {
    "Tweak.x": source(meta),
    control: `Package: ${bundleId}\nName: ${name}\nVersion: 0.0.1\nArchitecture: iphoneos-arm\nDescription: ${name} dynamic library\nMaintainer: ${author}\nAuthor: ${author}\nSection: Tweaks\nDepends: mobilesubstrate\n`,
    [filterPlistName(name)]: `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n    <key>Filter</key>\n    <dict>\n        <key>Bundles</key>\n        <array>\n            <string>${meta.preset === "theos" ? "com.apple.springboard" : "com.apple.UIKit"}</string>\n        </array>\n    </dict>\n</dict>\n</plist>\n`,
    Makefile: [
      `TARGET := iphone:clang:latest:${settings.sdk}`,
      `ARCHS = ${archs}`,
      "INSTALL_TARGET_PROCESSES = SpringBoard",
      "",
      "include $(THEOS)/makefiles/common.mk",
      "",
      `TWEAK_NAME = ${s}`,
      "",
      "# Source files scanned for #import <Framework/Header.h> statements",
      `${s}_FILES = Tweak.x`,
      "",
      "# Tweak.x (the boss) -> Makefile (the translator): collect the frameworks it imports",
      "HASH := \\#",
      `AUTO_FRAMEWORKS := $(sort $(shell cat $(wildcard $(${s}_FILES)) 2>/dev/null | sed -nE 's,^[[:space:]]*$(HASH)[[:space:]]*(import|include)[[:space:]]*<([A-Z][A-Za-z0-9_]*)/.*,\\2,p'))`,
      "",
      `${s}_FRAMEWORKS = $(AUTO_FRAMEWORKS)`,
      `${s}_CFLAGS = -fobjc-arc -fmodules`,
      "",
      "include $(THEOS_MAKE_PATH)/tweak.mk",
      "",
    ].join("\n"),
    ".github/workflows/Build.yml": BUILD_WORKFLOW,
  };
}

export type SyncState = "unlinked" | "clean" | "local" | "behind" | "diverged";

export function isLocallyModified(files: Record<string, string>, base: Record<string, string>): boolean {
  const keys = new Set([...Object.keys(files), ...Object.keys(base)]);
  for (const k of keys) if (files[k] !== base[k]) return true;
  return false;
}

export function syncState(p: {
  repo: string | null;
  files: Record<string, string>;
  base: Record<string, string>;
  lastSyncedCommit: string | null;
  remoteHead: string | null;
}): SyncState {
  if (!p.repo) return "unlinked";
  const local = isLocallyModified(p.files, p.base);
  const behind = !!p.remoteHead && p.remoteHead !== p.lastSyncedCommit;
  if (local && behind) return "diverged";
  if (local) return "local";
  if (behind) return "behind";
  return "clean";
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
export function formatDateTime(ts: number | string): string {
  return new Date(ts).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
export function validateName(name: string): string | null {
  if (!name.trim()) return "Project name is required.";
  if (!/^[A-Za-z0-9_. -]+$/.test(name.trim())) return "Use letters, numbers, spaces, dots, dashes or underscores.";
  return null;
}
export function validateBundle(id: string): string | null {
  if (!id.trim()) return "Bundle ID is required.";
  if (!/^[A-Za-z][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+$/.test(id.trim())) return "Use reverse-DNS form, like com.example.app.";
  return null;
}
export function validateFilePath(path: string, existing: string[]): string | null {
  const p = path.trim();
  if (!p) return "File name is required.";
  if (p.startsWith("/") || p.includes("..") || p.endsWith("/")) return "Enter a relative file path.";
  if (!/^[A-Za-z0-9_.\-/ ]+$/.test(p)) return "Use letters, numbers and . _ - / only.";
  if (existing.includes(p)) return "A file with that name already exists.";
  return null;
}

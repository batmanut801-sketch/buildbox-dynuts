export interface ImportSnippet {
  label: string;
  line: string;
  note?: string;
}

export interface ImportGroup {
  id: string;
  title: string;
  hint?: string;
  items: ImportSnippet[];
}

export const IMPORT_GROUPS: ImportGroup[] = [
  {
    id: "core",
    title: "Core Apple Frameworks",
    items: [
      { label: "Foundation", line: "#import <Foundation/Foundation.h>" },
      { label: "UIKit", line: "#import <UIKit/UIKit.h>" },
      { label: "CoreGraphics", line: "#import <CoreGraphics/CoreGraphics.h>" },
      { label: "QuartzCore", line: "#import <QuartzCore/QuartzCore.h>" },
      { label: "objc/runtime.h", line: "#import <objc/runtime.h>" },
    ],
  },
  {
    id: "system",
    title: "Additional System Frameworks",
    items: [
      { label: "AudioToolbox", line: "#import <AudioToolbox/AudioToolbox.h>" },
      { label: "AVFoundation", line: "#import <AVFoundation/AVFoundation.h>" },
      { label: "SpringBoardServices", line: "#import <SpringBoardServices/SpringBoardServices.h>" },
      { label: "UserNotifications", line: "#import <UserNotifications/UserNotifications.h>" },
      { label: "WebKit", line: "#import <WebKit/WebKit.h>" },
    ],
  },
  {
    id: "hooking",
    title: "Substrate / ElleKit & C Hooking",
    items: [
      { label: "substrate.h", line: "#import <substrate.h>" },
      { label: "ellekit/ellekit.h", line: "#import <ellekit/ellekit.h>" },
      { label: "libhooker.h", line: "#import <libhooker.h>" },
      { label: "dlfcn.h", line: "#import <dlfcn.h>" },
    ],
  },
  {
    id: "sideload",
    title: "Sideloading / Non-Jailbreak",
    hint: "No Substrate needed: use the Objective-C runtime directly.",
    items: [
      { label: "objc/runtime.h", line: "#import <objc/runtime.h>" },
      { label: "@import ObjectiveC;", line: "@import ObjectiveC;", note: "Needs -fmodules (already in the Makefile)" },
    ],
  },
  {
    id: "cpp",
    title: "C++ Headers (.xm)",
    hint: "Use a .xm file instead of .x for C++.",
    items: [
      { label: "vector", line: "#import <vector>" },
      { label: "string", line: "#import <string>" },
      { label: "map", line: "#import <map>" },
      { label: "algorithm", line: "#import <algorithm>" },
    ],
  },
];

const IMPORT_RE = /^\s*(#\s*(import|include)\b|@import\b)/;

export function hasImport(source: string, line: string): boolean {
  const norm = (v: string) => v.replace(/\s+/g, " ").trim();
  return source.split("\n").some((l) => norm(l) === norm(line));
}

/** Inserts the import after the last existing import line (or at the top). Duplicates are left alone. */
export function insertImport(source: string, line: string): string {
  if (hasImport(source, line)) return source;
  const lines = source.split("\n");
  let last = -1;
  lines.forEach((l, i) => {
    if (IMPORT_RE.test(l)) last = i;
  });
  if (last >= 0) {
    lines.splice(last + 1, 0, line);
    return lines.join("\n");
  }
  return source.length === 0 ? `${line}\n` : `${line}\n${source}`;
}

export function isSourceFile(path: string): boolean {
  return /\.(x|xm|m|mm)$/i.test(path);
}

/** Removes every line matching the import (whitespace-insensitive). Other content is untouched. */
export function removeImport(source: string, line: string): string {
  const norm = (v: string) => v.replace(/\s+/g, " ").trim();
  const target = norm(line);
  return source
    .split("\n")
    .filter((l) => norm(l) !== target)
    .join("\n");
}

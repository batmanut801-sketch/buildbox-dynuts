export type SnippetKind = "hook" | "ctor" | "group" | "custom";

export interface HookInput {
  className: string;
  method: string;
  callOrig: boolean;
  logCall: boolean;
}

export const isTweakFile = (path: string): boolean => /\.xm?$/i.test(path);

export function validateHook(i: HookInput): string | null {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(i.className.trim())) return "Enter a valid class name, like SBHomeScreenViewController.";
  const m = i.method.trim();
  if (m === "") return "Enter the method, like -(void)viewDidLoad.";
  if (!/^[-+]\s*\(.+\)\s*\S/.test(m)) return "Method must look like -(void)viewDidLoad or +(id)sharedInstance.";
  return null;
}

export function buildHook(i: HookInput): string {
  const m = i.method.trim().replace(/\s*;$/, "");
  const returnsVoid = /^[-+]\s*\(\s*void\s*\)/.test(m);
  const lines: string[] = [];
  if (i.logCall) lines.push(`\tNSLog(@"[Tweak] ${i.className.trim()} ${m.replace(/"/g, "'")}");`);
  if (i.callOrig) lines.push(returnsVoid ? "\t%orig;" : "\treturn %orig;");
  else if (!returnsVoid) lines.push("\treturn nil;");
  if (lines.length === 0) lines.push("\t");
  return `%hook ${i.className.trim()}\n${m} {\n${lines.join("\n")}\n}\n%end\n`;
}

export const buildCtor = (body: string): string => {
  const inner = body.trim() === "" ? "\tNSLog(@\"[Tweak] loaded\");" : body.trim().split("\n").map((l) => `\t${l}`).join("\n");
  return `%ctor {\n${inner}\n}\n`;
};

export const buildGroup = (name: string): string | null =>
  /^[A-Za-z_][A-Za-z0-9_]*$/.test(name.trim()) ? `%group ${name.trim()}\n\n%end\n` : null;

/** Insert text at the cursor (or replacing a selection), on its own lines. */
export function insertAt(source: string, text: string, start: number, end: number): { value: string; cursor: number } {
  const s = Math.max(0, Math.min(start, source.length));
  const e = Math.max(s, Math.min(end, source.length));
  const before = source.slice(0, s);
  const after = source.slice(e);
  const lead = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = after === "" || after.startsWith("\n") ? "" : "\n";
  const block = `${lead}${text}${tail}`;
  return { value: before + block + after, cursor: before.length + block.length };
}

/** Insert before a trailing %ctor (so hooks stay above it) otherwise at the end. */
export function insertAtSection(source: string, text: string): { value: string; cursor: number } {
  const idx = source.search(/^%ctor\b/m);
  const pos = idx >= 0 ? idx : source.length;
  return insertAt(source, text, pos, pos);
}

export const CUSTOM_MARKER = "// ======> PUT YOUR CUSTOM CODE HERE <======";
export const hasMarker = (source: string): boolean => source.includes(CUSTOM_MARKER);

/** Insert new code right at the marker line, keeping the marker below it for the next addition. */
export function insertAtMarker(source: string, text: string): { value: string; cursor: number } {
  const idx = source.indexOf(CUSTOM_MARKER);
  if (idx < 0) return insertAtSection(source, text);
  const block = `${text.replace(/\s+$/, "")}\n\n`;
  return { value: source.slice(0, idx) + block + source.slice(idx), cursor: idx + block.length };
}

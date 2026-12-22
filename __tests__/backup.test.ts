import { createBackup, parseBackup } from "@/lib/backup";
import { DEFAULT_SETTINGS, type Project } from "@/store/types";

const p: Project = { id: "a", name: "T", bundleId: "com.x.t", preset: "theos", note: "n", files: { "Tweak.x": "%hook A" }, base: {}, repo: "o/r", branch: "main", lastSyncedCommit: "abc", remoteHead: "abc", remoteEtag: "e", remoteCheckedAt: 1, createdAt: 1, updatedAt: 2 };

test("round trip keeps projects, settings and key", () => {
  const s = { ...DEFAULT_SETTINGS, bundlePrefix: "org.me" };
  const out = parseBackup(createBackup([p], s, "ghp_x"));
  expect(out.projects[0]).toMatchObject({ id: "a", note: "n", files: p.files, repo: "o/r" });
  expect(out.settings.bundlePrefix).toBe("org.me");
  expect(out.githubKey).toBe("ghp_x");
});
test("no key stays null", () => expect(parseBackup(createBackup([], DEFAULT_SETTINGS, null)).githubKey).toBeNull());
test("rejects junk", () => {
  expect(() => parseBackup("nope")).toThrow();
  expect(() => parseBackup('{"kind":"x"}')).toThrow();
  expect(() => parseBackup('{"kind":"dylix-backup","version":1,"projects":[{"id":1}]}')).toThrow(/damaged/);
});

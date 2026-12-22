import { makeFiles, fileOrderFor, syncState, validateBundle } from "@/lib/templates";
import { DEFAULT_SETTINGS } from "@/store/types";

test("generates five files with metadata", () => {
  const f = makeFiles({ name: "MyTweak", bundleId: "com.x.my", preset: "theos", settings: { ...DEFAULT_SETTINGS, maintainer: "Ann" } });
  expect(Object.keys(f)).toEqual(fileOrderFor("MyTweak"));
  expect(f.control).toContain("Package: com.x.my");
  expect(f.control).toContain("Maintainer: Ann");
  expect(f[".github/workflows/Build.yml"]).toContain("workflow_dispatch");
});
test("sync states", () => {
  const p = { repo: "a/b", files: { a: "1" }, base: { a: "1" }, lastSyncedCommit: "x", remoteHead: "x" };
  expect(syncState(p)).toBe("clean");
  expect(syncState({ ...p, files: { a: "2" } })).toBe("local");
  expect(syncState({ ...p, remoteHead: "y" })).toBe("behind");
  expect(syncState({ ...p, files: { a: "2" }, remoteHead: "y" })).toBe("diverged");
});
test("bundle validation", () => {
  expect(validateBundle("com.example.app")).toBeNull();
  expect(validateBundle("nope")).not.toBeNull();
});

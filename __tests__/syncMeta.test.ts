import { syncFiles, readIosVersion } from "@/lib/syncMeta";
import { makeFiles } from "@/lib/templates";
import { DEFAULT_SETTINGS } from "@/store/types";

test("rename and iOS version flow through files, keeping custom edits", () => {
  const files = makeFiles({ name: "Old", bundleId: "com.a.old", preset: "theos", settings: DEFAULT_SETTINGS });
  files["Tweak.x"] += "// my custom code\n";
  const out = syncFiles(files, { name: "Old", bundleId: "com.a.old", iosVersion: "16.5" }, { name: "Newer", bundleId: "com.a.newer", iosVersion: "17.0" });
  expect(out.control).toContain("Package: com.a.newer");
  expect(out.control).toContain("Name: Newer");
  expect(out.Makefile).toContain("TWEAK_NAME = Newer");
  expect(out.Makefile).toContain("Newer_FILES = Tweak.x");
  expect(out.Makefile).toContain("iphone:clang:latest:17.0");
  expect(out["Newer.plist"]).toBeDefined();
  expect(out["Old.plist"]).toBeUndefined();
  expect(out["Tweak.x"]).toContain("[Newer]");
  expect(out["Tweak.x"]).toContain("// my custom code");
  expect(readIosVersion(out, "x")).toBe("17.0");
});

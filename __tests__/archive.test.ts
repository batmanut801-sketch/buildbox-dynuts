import { zipSync, strToU8 } from "fflate";
import { packProject, unpackProject } from "@/lib/archive";

test("export then import round-trips files and details", () => {
  const files = { "Tweak.x": "%hook A\n%end\n", ".github/workflows/Build.yml": "name: x\n" };
  const zip = packProject({ name: "Demo", bundleId: "com.example.demo", preset: "theos", branch: "main", files });
  const out = unpackProject(zip, "x.zip");
  expect(out.files).toEqual(files);
  expect(out.name).toBe("Demo");
  expect(out.bundleId).toBe("com.example.demo");
  expect(out.preset).toBe("theos");
});

test("strips a GitHub top folder and names from file name", () => {
  const zip = zipSync({ "repo-main/Tweak.x": strToU8("a"), "repo-main/control": strToU8("Package: com.a.b\n") });
  const out = unpackProject(zip, "repo-main.zip");
  expect(Object.keys(out.files).sort()).toEqual(["Tweak.x", "control"]);
  expect(out.bundleId).toBe("com.a.b");
  expect(out.name).toBe("repo-main");
});

test("rejects non-zip", () => {
  expect(() => unpackProject(new Uint8Array([1, 2, 3]), "a.zip")).toThrow();
});

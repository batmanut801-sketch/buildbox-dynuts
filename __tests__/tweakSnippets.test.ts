import { buildCtor, buildHook, insertAt, insertAtSection, validateHook } from "../lib/tweakSnippets";

test("hook builds with orig", () => {
  const h = { className: "UIView", method: "-(void)layoutSubviews", callOrig: true, logCall: false };
  expect(validateHook(h)).toBeNull();
  expect(buildHook(h)).toBe("%hook UIView\n-(void)layoutSubviews {\n\t%orig;\n}\n%end\n");
});
test("invalid", () => {
  expect(validateHook({ className: "1x", method: "-(void)a", callOrig: true, logCall: false })).not.toBeNull();
});
test("insert at cursor", () => {
  const r = insertAt("#import <UIKit/UIKit.h>\n", buildCtor(""), 24, 24);
  expect(r.value).toContain("%ctor {");
  expect(r.value.startsWith("#import")).toBe(true);
});
test("section goes before ctor", () => {
  const r = insertAtSection("%ctor {\n}\n", "%hook A\n-(void)b {\n}\n%end\n");
  expect(r.value.indexOf("%hook")).toBeLessThan(r.value.indexOf("%ctor"));
});
import { CUSTOM_MARKER, insertAtMarker } from "../lib/tweakSnippets";
test("marker insert", () => {
  const r = insertAtMarker(`a\n${CUSTOM_MARKER}\n\n%ctor {\n}\n`, "NSLog(@\"x\");");
  expect(r.value.indexOf("NSLog")).toBeLessThan(r.value.indexOf(CUSTOM_MARKER));
  expect(r.value).toContain("%ctor");
});

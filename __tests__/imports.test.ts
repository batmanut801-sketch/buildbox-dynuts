import { insertImport, isSourceFile } from "@/lib/imports";

describe("insertImport", () => {
  it("adds after last import", () => {
    expect(insertImport("// a\n#import <UIKit/UIKit.h>\n\n%hook X\n%end", "#import <WebKit/WebKit.h>")).toBe(
      "// a\n#import <UIKit/UIKit.h>\n#import <WebKit/WebKit.h>\n\n%hook X\n%end",
    );
  });
  it("skips duplicates", () => {
    const s = "#import <UIKit/UIKit.h>\n";
    expect(insertImport(s, "#import <UIKit/UIKit.h>")).toBe(s);
  });
  it("prepends when none, handles empty", () => {
    expect(insertImport("int a;", "@import ObjectiveC;")).toBe("@import ObjectiveC;\nint a;");
    expect(insertImport("", "#import <vector>")).toBe("#import <vector>\n");
  });
  it("detects source files", () => {
    expect(isSourceFile("Tweak.x")).toBe(true);
    expect(isSourceFile("control")).toBe(false);
  });
});

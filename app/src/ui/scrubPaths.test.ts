import { describe, expect, test } from "vitest";
import { scrubPaths } from "./scrubPaths";

describe("scrubbing paths", () => {
  test("a Windows path with spaces becomes <path> up to the end of the line", () => {
    expect(scrubPaths("There is no file at C:\\Users\\Ana Lima\\notes\\a b.txt")).toBe(
      "There is no file at <path>",
    );
    expect(scrubPaths("open C:/Users/Ana Lima/x.txt\nnext line")).toBe("open <path>\nnext line");
    expect(scrubPaths("open (c:\\users\\ana\\x.txt)")).toBe("open (<path>");
  });

  test("a path stops at a double quote", () => {
    expect(scrubPaths('cannot read "D:\\work\\my notes\\a.md" now')).toBe(
      'cannot read "<path>" now',
    );
  });

  test("an apostrophe in a folder's name does not cut the path short", () => {
    expect(scrubPaths("There is no file at C:\\Users\\Sean O'Brien\\notes\\a.txt")).toBe(
      "There is no file at <path>",
    );
    expect(scrubPaths("no file /Users/ana/Clients' files/Acme/x.txt")).toBe("no file <path>");
    expect(scrubPaths("lost /home/ana/it\u2019s mine/x")).toBe("lost <path>");
    expect(scrubPaths("cannot read 'C:\\a b\\c' now")).toBe("cannot read '<path>");
  });

  test("UNC shares and file addresses are scrubbed too", () => {
    expect(scrubPaths("lost \\\\server\\share\\Ana\\file.txt")).toBe("lost <path>");
    expect(scrubPaths("at x (file:///C:/Users/ana/app/x.js:1:2)")).toBe("at x (<path>");
    expect(scrubPaths("at x (file:///home/ana/app/x.js:1:2)")).toBe("at x (<path>");
  });

  test("any absolute Unix path is scrubbed, not only a home", () => {
    expect(scrubPaths("no file /Users/ana/Desktop/a b.txt")).toBe("no file <path>");
    expect(scrubPaths("at load (/home/ana/app/x.js:1:2)")).toBe("at load (<path>");
    expect(
      scrubPaths("/var/lib/botloft/workspaces/Clinica Acme/money is already there; move it first"),
    ).toBe("<path>");
    expect(scrubPaths("open /mnt/c/Users/ana/x failed")).toBe("open <path>");
    expect(scrubPaths("/Volumes/Ana Disk/x is outside the work folder")).toBe("<path>");
  });

  test("web addresses in stack lines stay whole", () => {
    for (const line of [
      "at render (http://tauri.localhost/assets/index-abc.js:1:2345)",
      "render@tauri://localhost/assets/x.js:3:4",
      "tauri://localhost/assets/x.js:3:4",
      "http://localhost:1504/src/ui/x.tsx:8:8",
      "at x (https://example.com/home/app.js:1:1)",
      "at y (http://localhost:1504/Users/list.tsx:2:2)",
      "Minified React error #310; visit https://react.dev/errors/310 for the full message",
    ]) {
      expect(scrubPaths(line)).toBe(line);
    }
  });

  test("text with no path is left as it is", () => {
    for (const line of [
      "Cannot read properties of undefined (reading 'name')",
      "ratio 3:4 and a/b",
      "and/or/else on 12/18/2026 at 12:30",
      "expected application/json, got text/html",
      "<div><span>x</span></div>",
      "Time: 2026-12-18T14:42:03.270Z",
    ]) {
      expect(scrubPaths(line)).toBe(line);
    }
  });

  test("a very long line with many slashes and colons is quick", () => {
    const line = "a:\\/".repeat(200_000);
    const start = performance.now();
    scrubPaths(line);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

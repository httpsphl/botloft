import { describe, expect, test } from "vitest";
import { closeOpen } from "./exportClose";
import { item, markdown, message } from "./exportTestItems";

const FENCE = "```";

describe("what a message leaves open in a saved conversation (spec 40.9)", () => {
  test("a code block left open is closed with its own mark", () => {
    expect(closeOpen(`Run:\n${FENCE}bash\nls`)).toBe(`Run:\n${FENCE}bash\nls\n${FENCE}`);
    expect(closeOpen("~~~~\ncode")).toBe("~~~~\ncode\n~~~~");
    // A shorter mark inside does not close a longer block.
    expect(closeOpen(`${FENCE}${FENCE}\n${FENCE}\ncode`)).toBe(
      `${FENCE}${FENCE}\n${FENCE}\ncode\n${FENCE}${FENCE}`,
    );
  });

  test("text with nothing open comes back as it is", () => {
    for (const text of [
      "Plain words.",
      `${FENCE}\ncode\n${FENCE}`,
      "<!-- a note -->\nAfter it.",
      "<!--\nseveral\nlines\n-->\nAfter it.",
      "To start a comment, write <!-- and go on.",
      "<pre>one line</pre>",
      "<!DOCTYPE html>",
      "<div>\nwords",
      // Inside a code block, a comment's start is code.
      `${FENCE}html\n<!--\n${FENCE}`,
    ]) {
      expect(closeOpen(text), text).toBe(text);
    }
  });

  test("a block of HTML left open gets its end mark", () => {
    expect(closeOpen("<!-- cut short")).toBe("<!-- cut short\n-->");
    expect(closeOpen("Look:\n<!--\nhidden")).toBe("Look:\n<!--\nhidden\n-->");
    expect(closeOpen("<pre>\ncode")).toBe("<pre>\ncode\n</pre>");
    expect(closeOpen("<SCRIPT src=x>")).toBe("<SCRIPT src=x>\n</script>");
    expect(closeOpen("<style>\np {}")).toBe("<style>\np {}\n</style>");
    expect(closeOpen("<textarea>")).toBe("<textarea>\n</textarea>");
    expect(closeOpen("<?php echo 1;")).toBe("<?php echo 1;\n?>");
    expect(closeOpen("<![CDATA[ raw")).toBe("<![CDATA[ raw\n]]>");
    expect(closeOpen("<!DOCTYPE html")).toBe("<!DOCTYPE html\n>");
    // A code mark inside an open comment is part of the comment.
    expect(closeOpen(`<!--\n${FENCE}`)).toBe(`<!--\n${FENCE}\n-->`);
  });

  test("a comment left open does not hide the messages after it", () => {
    const open = item({ kind: "inbound", message: message({ body: "See:\n<!-- todo" }) });
    const reply = item({ kind: "reply", text: "Done." });
    expect(markdown([open, reply])).toContain("See:\n<!-- todo\n-->\n\n### Scout ·");
  });
});

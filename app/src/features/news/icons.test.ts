import { Sparkles } from "lucide-react";
import { expect, test } from "vitest";
import { POST_ICON_DEFAULT, POST_ICONS, postIcon } from "./icons";

test("each of the 18 names the daemon accepts has its own picture", () => {
  expect(POST_ICONS).toHaveLength(18);
  expect(new Set(POST_ICONS.map(postIcon)).size).toBe(18);
  expect(postIcon(POST_ICON_DEFAULT)).toBe(Sparkles);
});

test("a name the app does not know, even one every object has, gets the default", () => {
  for (const name of ["rocket", "", "__proto__", "constructor", "toString"]) {
    expect(postIcon(name)).toBe(Sparkles);
  }
});

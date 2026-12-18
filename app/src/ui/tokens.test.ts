// The color tokens (spec 15.3): every color words are written in reads at
// 4.5:1 or more (WCAG AA) on every background, in every theme.

import { describe, expect, test } from "vitest";
import css from "../tokens.css?raw";

/** The `--name: #hex` tokens of the first block that opens with `selector {`. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]),
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** `bubble` is the bot's balloon in the chat, where its replies are written. */
const BACKGROUNDS = ["canvas", "panel", "sunken", "bubble"];
/** Colors text is written in. `accent` is a fill; words use `accent-text`. */
const TEXT = [
  "ink",
  "ink-soft",
  "muted",
  "accent-text",
  "ok",
  "work",
  "warn",
  "danger",
  "idle-state",
  "mention",
];

const DARK = '[data-theme="dark"]';
/** The black theme is the dark one with some of its colors changed. */
const BLACK = `${DARK}[data-shade="black"]`;

test("the black theme is darker than the dark one, and changes only its grays", () => {
  const [dark, black] = [tokens(DARK), tokens(BLACK)];
  for (const under of ["canvas", "panel", "sunken", "bubble", "plate", "hover"]) {
    expect(luminance(black[under] as string), under).toBeLessThan(luminance(dark[under] as string));
  }
  for (const name of Object.keys(black)) {
    expect(dark[name], name).toMatch(/^#([0-9a-f]{2})\1\1$/);
  }
});

describe.each([
  ["light", tokens(":root")],
  ["dark", tokens(DARK)],
  ["black", { ...tokens(DARK), ...tokens(BLACK) }],
])("the %s theme", (_name, theme) => {
  test.each(TEXT)("%s reads on every background", (text) => {
    for (const background of BACKGROUNDS) {
      const ratio = contrast(theme[text] as string, theme[background] as string);
      expect(ratio, `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  // The color on a screen is in the mascots (spec 15.3): a surface or a
  // plain word with a tint would compete with them.
  test("the grays have no tint", () => {
    const grays = ["canvas", "panel", "sunken", "bubble", "plate", "hover", "line", "line-strong"];
    for (const gray of [...grays, "field-line", "ink", "ink-soft", "muted", "idle-state"]) {
      expect(theme[gray], gray).toMatch(/^#([0-9a-f]{2})\1\1$/);
    }
  });

  test("the block a mascot stands on shows on its card", () => {
    expect(contrast(theme.plate as string, theme.bubble as string)).toBeGreaterThan(1.1);
  });

  test("the mouse shows on a chosen row and on a mascot's block", () => {
    for (const under of ["sunken", "plate"]) {
      const ratio = contrast(theme.hover as string, theme[under] as string);
      expect(ratio, `hover on ${under}`).toBeGreaterThan(1.1);
    }
  });

  test("the owner's balloon reads", () => {
    const ratio = contrast(theme["bubble-own-ink"] as string, theme["bubble-own"] as string);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  test("each part of a conversation shows on the overview's panel", () => {
    const parts = Object.keys(theme).filter((name) => name.startsWith("part-"));
    expect(parts).toHaveLength(7);
    for (const part of parts) {
      const ratio = contrast(theme[part] as string, theme.panel as string);
      expect(ratio, `${part} on panel`).toBeGreaterThanOrEqual(3);
    }
  });

  // WCAG 1.4.11: the edge that shows where a control is, and the accent
  // edge of a focused one, at 3:1 or more where controls sit.
  test.each(["field-line", "accent"])("%s marks a control on its backgrounds", (edge) => {
    for (const background of ["canvas", "panel", "bubble"]) {
      const ratio = contrast(theme[edge] as string, theme[background] as string);
      expect(ratio, `${edge} on ${background}`).toBeGreaterThanOrEqual(3);
    }
  });
});

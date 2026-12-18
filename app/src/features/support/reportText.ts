// The text that goes along with a report (spec 52.3): plain, in English
// (it is for whoever fixes the problem), always in the same shape. A pure
// function of plain values; `reportFacts.ts` gathers them in the app. No
// agent, crew, file or folder name belongs in it, only kinds of things.

import type { Problem } from "../../ui/problems";

/** The most characters the text has, the last line that says it was cut included. */
export const REPORT_MAX_CHARS = 12_000;

/** The last line of a text that did not fit. */
export const CUT_LINE = "[cut: the rest did not fit in 12000 characters]";

export interface ReportFacts {
  /** Botloft's version. */
  version: string;
  /** Windows, macOS or Linux. */
  system: string;
  /** The app's language, as `pt-BR`. */
  language: string;
  /** `light`, `dark` or `black`. */
  theme: string;
  /** Claude Code's version, when the app knows it. */
  claude?: string | null | undefined;
  /** The kind of page open (`home`, `chat`, `settings`), never a name or an id; absent when unknown. */
  page?: string | null | undefined;
  /** Newest first. */
  problems: readonly Problem[];
  /** Unix time in milliseconds. */
  at: number;
}

function indented(title: string, lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : [`   ${title}:`, ...lines.map((line) => `     ${line}`)];
}

function problemBlock(problem: Problem, number: number): string[] {
  return [
    `${number}. ${new Date(problem.at).toISOString()} [${problem.layer}] ${problem.name}: ${problem.message}`,
    ...indented("stack", problem.stack),
    ...indented("components", problem.componentStack),
  ];
}

/** The block of text, cut at `REPORT_MAX_CHARS` with a line that says so. */
export function buildReportText(facts: ReportFacts): string {
  const lines = [
    `Botloft ${facts.version}`,
    `System: ${facts.system}`,
    `Language: ${facts.language}`,
    `Theme: ${facts.theme}`,
    ...(facts.claude ? [`Claude Code: ${facts.claude}`] : []),
    ...(facts.page ? [`Page: ${facts.page}`] : []),
    `Time: ${new Date(facts.at).toISOString()}`,
    "",
    facts.problems.length === 0
      ? "Problems: none recorded"
      : `Problems (${facts.problems.length}, newest first):`,
    ...facts.problems.flatMap((problem, index) => problemBlock(problem, index + 1)),
  ];
  const text = lines.join("\n");
  if (text.length <= REPORT_MAX_CHARS) {
    return text;
  }
  let head = text.slice(0, REPORT_MAX_CHARS - CUT_LINE.length - 1);
  // Never end on half of a surrogate pair.
  if (/[\uD800-\uDBFF]$/.test(head)) {
    head = head.slice(0, -1);
  }
  return `${head}\n${CUT_LINE}`;
}

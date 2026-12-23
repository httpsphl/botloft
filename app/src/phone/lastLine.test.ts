import { describe, expect, test } from "vitest";
import type { Messages } from "../i18n";
import { en } from "../i18n/en";
import { es } from "../i18n/es";
import { ptBR } from "../i18n/pt-BR";
import type { Activity } from "../lib/protocol.gen";
import { lastLine, lastWords } from "./lastLine";

const last = (change: Partial<Activity>): Activity => ({
  kind: "reply",
  text: "npm test",
  tool: null,
  at: 1,
  ...change,
});

describe("the last thing in a chat, on the phone", () => {
  test.each<[string, Messages, string, string, string, string]>([
    ["en", en, "Asks to use", "Allowed", "Denied", "Ran out"],
    ["pt-BR", ptBR, "Pede para usar", "Permitido", "Negado", "Venceu"],
    ["es", es, "Pide usar", "Permitido", "Denegado", "Venció"],
  ])("%s: a request asks only while it waits", (_, t, asks, allowed, denied, expired) => {
    const request = (status?: Activity["status"]) =>
      lastLine(last({ kind: "approval", tool: "Bash", ...(status && { status }) }), t);
    expect(request("pending")).toBe(`${asks}: npm test`);
    expect(request("allowed")).toBe(`${allowed}: npm test`);
    expect(request("denied")).toBe(`${denied}: npm test`);
    expect(request("expired")).toBe(`${expired}: npm test`);
    // A computer from before this sends no status.
    expect(request()).toBe(`${asks}: npm test`);
  });

  test.each<[string, Messages, string]>([
    ["en", en, "Notice"],
    ["pt-BR", ptBR, "Aviso"],
    ["es", es, "Aviso"],
  ])("%s: a notice is in the owner's language", (_, t, kind) => {
    const raw = "Antigravity is not signed in.";
    const known = last({ kind: "notice", text: raw, code: "engine_signed_out" });
    expect(lastWords(known, t)).toBe(t.chat.notice.engineSignedOut);
    expect(lastLine(known, t)).toBe(`${kind}: ${t.chat.notice.engineSignedOut}`);
    // One without a code, or from an older computer, says what came.
    expect(lastLine(last({ kind: "notice", text: raw }), t)).toBe(`${kind}: ${raw}`);
  });

  test("the rest is as it was", () => {
    expect(lastLine(last({ text: "All done" }), en)).toBe(`${en.phone.chats.kind.reply}: All done`);
    const page = last({ kind: "card", tool: "show_document", text: "Store launch" });
    expect(lastLine(page, en)).toBe(`${en.documents.kinds.other}: Store launch`);
  });
});

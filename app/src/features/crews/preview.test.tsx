import { cleanup, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { Messages } from "../../i18n";
import { en } from "../../i18n/en";
import { es } from "../../i18n/es";
import { ptBR } from "../../i18n/pt-BR";
import { FakeBotloft } from "../../lib/fake";
import type { Activity, NoticeCode } from "../../lib/protocol.gen";
import { crewOpened, renderApp, sidebar } from "../../test/app";
import { activityText } from "./SidebarConversation";

afterEach(cleanup);

test("an agent's last reply shows in the list as plain words, a command as it is", async () => {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Bakery");
  const sales = fake.addBot(crew.id, "Sales");
  sales.lastActivity = {
    kind: "reply",
    text: "**Vendas do dia, 03/10:** 1 venda _nova_",
    tool: null,
    at: Date.now(),
  };
  const ops = fake.addBot(crew.id, "Ops");
  ops.lastActivity = { kind: "tool", text: "ls **/*.md", tool: "Bash", at: Date.now() };
  renderApp(fake);
  await crewOpened("Bakery");

  const list = within(sidebar());
  expect(list.getByText("Vendas do dia, 03/10: 1 venda nova")).toBeDefined();
  expect(list.getByText(/ls \*\*\/\*\.md/)).toBeDefined();
});

describe("a permission request in the list", () => {
  /** A crew with one agent that asks to run a command, and its row's text. */
  async function asking() {
    const fake = new FakeBotloft();
    const scout = fake.addBot(fake.addCrew("Bakery").id, "Scout");
    renderApp(fake);
    await crewOpened("Bakery");
    const answer = (item: ReturnType<typeof fake.chat.ask>, allow: boolean) => {
      const approvalId = item.body.kind === "approval" ? item.body.approvalId : "";
      return fake.call("approvals.answer", { approvalId, allow });
    };
    const ask = () => fake.chat.ask(scout.id, "Bash", "npm test");
    return { fake, scout, ask, answer, list: within(sidebar()) };
  }

  test("waits only while it is open, also when the turn then ends with no reply", async () => {
    const { fake, scout, ask, answer, list } = await asking();
    const first = ask();
    expect(await list.findByText("Waiting for approval: run a command")).toBeDefined();
    await answer(first, true);
    expect(await list.findByText("Allowed: run a command")).toBeDefined();
    fake.chat.stopped(scout.id);
    expect(list.getByText("Allowed: run a command")).toBeDefined();
    expect(list.queryByText(/Waiting for approval/)).toBeNull();

    await answer(ask(), false);
    expect(await list.findByText("Denied: run a command")).toBeDefined();
  });

  test("keeps the line of what came after it", async () => {
    const { fake, scout, ask, answer, list } = await asking();
    const first = ask();
    fake.chat.reply(scout.id, "Still thinking");
    expect(await list.findByText("Still thinking")).toBeDefined();
    await answer(first, true);
    expect(list.getByText("Still thinking")).toBeDefined();
    expect(list.queryByText(/Allowed/)).toBeNull();
  });
});

describe("the line in each language", () => {
  const request = (status: Activity["status"]): Activity => ({
    kind: "approval",
    text: "npm test",
    tool: "Bash",
    ...(status && { status }),
    at: 1,
  });
  const notice = (text: string, code?: NoticeCode): Activity => ({
    kind: "notice",
    text,
    tool: null,
    ...(code && { code }),
    at: 1,
  });

  test.each<[string, Messages, string, string, string, string]>([
    [
      "en",
      en,
      "Waiting for approval: run a command",
      "Allowed: run a command",
      "Denied: run a command",
      "Not answered in time: run a command",
    ],
    [
      "pt-BR",
      ptBR,
      "Aguardando aprovação: rodar um comando",
      "Permitido: rodar um comando",
      "Negado: rodar um comando",
      "Sem resposta a tempo: rodar um comando",
    ],
    [
      "es",
      es,
      "Esperando aprobación: ejecutar un comando",
      "Permitido: ejecutar un comando",
      "Denegado: ejecutar un comando",
      "Sin respuesta a tiempo: ejecutar un comando",
    ],
  ])("%s says how a request stands", (_, t, pending, allowed, denied, expired) => {
    expect(activityText(request("pending"), t)).toBe(pending);
    expect(activityText(request("allowed"), t)).toBe(allowed);
    expect(activityText(request("denied"), t)).toBe(denied);
    expect(activityText(request("expired"), t)).toBe(expired);
  });

  test.each<[string, Messages]>([
    ["en", en],
    ["pt-BR", ptBR],
    ["es", es],
  ])("%s words a notice as the chat does", (_, t) => {
    const raw = "Antigravity is not signed in. Sign in to it.";
    expect(activityText(notice(raw, "engine_signed_out"), t)).toBe(t.chat.notice.engineSignedOut);
    // Its detail stays, and a name keeps its own characters.
    expect(activityText(notice("rate_limit", "turn_failed"), t)).toBe(
      t.chat.notice.turnFailed("rate_limit"),
    );
    expect(activityText(notice("", "api_key_failed"), t)).toContain("ANTHROPIC_API_KEY");
    // One the app does not know says what the daemon said.
    expect(activityText(notice(raw), t)).toBe(raw);
  });
});

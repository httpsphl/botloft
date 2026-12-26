// A new Codex or Antigravity model (spec 53.8): the same notice as Claude's,
// with the names each engine gives, and an agent on the engine's default.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, renderApp } from "../../test/app";
import { codexModel } from "../../test/models";

afterEach(cleanup);

const SOL_62 = codexModel("gpt-6.2-sol", "GPT-6.2-Sol");
const SOL_60 = codexModel("gpt-6-sol", "GPT-6-Sol");
const LUNA = codexModel("gpt-6-luna", "GPT-6-Luna");

/** A crew "Ops" of Codex agents, each on a model it chose. */
async function ops(agents: Record<string, string | null>) {
  const fake = new FakeBotloft();
  fake.models.engines.set("codex", [SOL_60, LUNA]);
  const crew = fake.addCrew("Ops");
  const ids: Record<string, string> = {};
  for (const [name, model] of Object.entries(agents)) {
    const bot = fake.bot(fake.addBot(crew.id, name, "Works").id);
    bot.agent = "codex";
    bot.agentModel = model;
    ids[name] = bot.id;
  }
  renderApp(fake);
  await crewOpened("Ops");
  return { fake, ids };
}

describe("a new Codex model", () => {
  test("is told by the names Codex gives, and the owner picks who moves", async () => {
    const { fake, ids } = await ops({ Ana: "gpt-6-sol", Bia: "gpt-6-sol", Cid: "gpt-6-luna" });
    act(() => fake.models.engines.set("codex", [SOL_62, SOL_60, LUNA]));
    expect(await screen.findByText("GPT-6.2-Sol is here")).toBeDefined();
    expect(screen.getByText("2 agents stay on GPT-6-Sol until you decide.")).toBeDefined();
    expect(fake.bot(ids.Ana ?? "").agentModel).toBe("gpt-6-sol");

    fireEvent.click(screen.getByRole("button", { name: "Choose" }));
    const dialog = screen.getByRole("dialog", { name: "Who moves to GPT-6.2-Sol?" });
    expect(within(dialog).getAllByText("GPT-6-Sol")).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Bia" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Move 1 agent" }));
    await waitFor(() => expect(screen.queryByText("GPT-6.2-Sol is here")).toBeNull());
    expect(fake.calls.find((call) => call.method === "models.answer")?.params).toEqual({
      agent: "codex",
      id: "gpt-6.2-sol",
      botIds: [ids.Ana],
    });
    expect(fake.bot(ids.Ana ?? "").agentModel).toBe("gpt-6.2-sol");
    expect(fake.bot(ids.Bia ?? "").agentModel).toBe("gpt-6-sol");
  });

  test("is not told to who picked an earlier one from a list that had it", async () => {
    const { fake } = await ops({ Ana: "gpt-6-luna" });
    act(() => fake.models.engines.set("codex", [SOL_62, SOL_60, LUNA]));
    openBot("Ana");
    fireEvent.click(await screen.findByRole("button", { name: /^Model:/ }));
    const menu = await screen.findByRole("menu", { name: "Model" });
    fireEvent.click(await within(menu).findByRole("menuitem", { name: "Previous versions" }));
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: /GPT-6-Sol/ }));
    expect(await screen.findByRole("button", { name: "Model: GPT-6-Sol" })).toBeDefined();
    expect(screen.queryByText(/is here/)).toBeNull();
  });
});

describe("an agent on the engine's default", () => {
  test("stays on the one it started on, until its owner picks the default again", async () => {
    const { fake, ids } = await ops({ Ana: null });
    const ana = fake.bot(ids.Ana ?? "");
    ana.modelVersion = "gpt-6-luna";
    act(() => void fake.changedBot(ana));
    openBot("Ana");
    fireEvent.click(await screen.findByRole("button", { name: "Model: GPT-6-Luna" }));
    const menu = await screen.findByRole("menu", { name: "Model" });
    const same = await within(menu).findByRole("menuitemradio", {
      name: /Ana stays on GPT-6-Luna, the default when it started/,
    });
    expect(same.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(same);
    await waitFor(() => expect(ana.modelVersion).toBeNull());
    expect(await screen.findByRole("button", { name: "Model: Default" })).toBeDefined();
  });
});

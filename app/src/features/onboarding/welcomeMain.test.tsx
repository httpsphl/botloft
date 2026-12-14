import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { prefs } from "../../shell/prefs";
import { renderApp, sidebar } from "../../test/app";

afterEach(() => {
  cleanup();
  prefs.showMaker.reset();
});

const welcome = () => screen.findByRole("heading", { level: 1, name: "Welcome to Botloft" });
const invite = () => screen.queryByRole("region", { name: "Create your main assistant" });

describe("the welcome screen leads to the main assistant (spec 49.1)", () => {
  test("it invites the owner to create the main assistant, with no way to put it away", async () => {
    renderApp(new FakeBotloft());
    await welcome();
    const card = invite();
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).queryByRole("button", { name: "Not now" })).toBeNull();
    // The checks and the first crew stay below it.
    expect(screen.getByRole("button", { name: "Create your first crew" })).toBeDefined();
  });

  test("creating it makes the main assistant and opens its chat", async () => {
    const fake = new FakeBotloft();
    renderApp(fake);
    await welcome();
    fireEvent.click(
      within(invite() as HTMLElement).getByRole("button", { name: "Create my assistant" }),
    );
    await screen.findByRole("heading", { level: 1, name: "Juno" });
    expect(await screen.findByText("What would you like to call me?")).toBeDefined();
    const juno = [...fake.bots.values()].find((bot) => bot.name === "Juno");
    expect(fake.mainAssistantId).toBe(juno?.id);
    // The welcome screen left by itself.
    expect(screen.queryByRole("heading", { level: 1, name: "Welcome to Botloft" })).toBeNull();
  });

  test("an older Botloft that knows no main assistant is not offered one", async () => {
    const fake = new FakeBotloft();
    fake.failNext(
      "assistants.main",
      new RpcError(RpcErrorCode.methodNotFound, "unknown method assistants.main"),
    );
    renderApp(fake);
    await welcome();
    expect(invite()).toBeNull();
    expect(screen.getByRole("button", { name: "Create your first crew" })).toBeDefined();
  });

  test("the Maker is offered here exactly when the sidebar offers it", async () => {
    const fake = new FakeBotloft();
    fake.maker.ensure();
    renderApp(fake);
    await welcome();
    expect(screen.getByRole("button", { name: /Let the Maker build/ })).toBeDefined();
    expect(within(sidebar()).getByRole("button", { name: /^The Maker/ })).toBeDefined();

    act(() => prefs.showMaker.set(false));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Let the Maker build/ })).toBeNull(),
    );
    expect(within(sidebar()).queryByRole("button", { name: /^The Maker/ })).toBeNull();
  });

  test("without a Maker, neither place offers it", async () => {
    renderApp(new FakeBotloft());
    await welcome();
    expect(screen.queryByRole("button", { name: /Let the Maker build/ })).toBeNull();
    expect(within(sidebar()).queryByRole("button", { name: /^The Maker/ })).toBeNull();
  });
});

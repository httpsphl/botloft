import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { FakeHost } from "../../lib/fakeHost";
import { invalid } from "../../lib/fakeRules";
import { isoDay } from "../../lib/format";
import { resetPrefs } from "../../shell/prefs";
import { crewOpened, openBot, renderApp, sidebar } from "../../test/app";

afterEach(() => {
  cleanup();
  resetPrefs();
});
beforeEach(() => localStorage.clear());

/** Scout with its main conversation and "Trip plans", open on its chat. */
async function scoutOpen(agent: "claude" | "codex" = "claude") {
  const fake = new FakeBotloft();
  const host = new FakeHost();
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.bot(scout.id).agent = agent;
  fake.setBotState(scout.id, "idle");
  fake.chat.reply(scout.id, "Hello from the main one");
  const trip = agent === "claude" ? fake.conversations.add(scout.id, "Trip plans") : null;
  if (trip) {
    fake.chat.reply(scout.id, "Lisbon it is", trip.id);
  }
  renderApp(fake, host);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByText("Hello from the main one");
  return { fake, host, scout, trip };
}

const picker = () => screen.getByRole("button", { name: "Conversations with Scout" });
const saved = (host: FakeHost) =>
  new TextDecoder().decode(new Uint8Array(host.transfers.downloads[0]?.bytes ?? []));

function exportFromHeader() {
  fireEvent.click(picker());
  fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Export…" }));
}

describe("exporting a conversation", () => {
  test("saves the open one from the header, named after agent, title and day", async () => {
    const { host } = await scoutOpen();
    fireEvent.click(picker());
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Trip plans" }));
    await screen.findByText("Lisbon it is");
    exportFromHeader();
    await waitFor(() => expect(host.transfers.downloads[0]?.kept).toBe(true));
    const name = `Scout - Trip plans - ${isoDay(Date.now())}.md`;
    expect(host.transfers.downloads[0]?.name).toBe(name);
    expect(saved(host)).toContain("Lisbon it is");
    expect(saved(host)).not.toContain("Hello from the main one");
    expect(await screen.findByText("Conversation saved")).toBeDefined();
  });

  test("the main conversation can be saved too", async () => {
    const { fake, host, scout } = await scoutOpen();
    exportFromHeader();
    await waitFor(() => expect(host.transfers.downloads[0]?.kept).toBe(true));
    expect(host.transfers.downloads[0]?.name).toMatch(/^Scout - Main - /);
    expect(saved(host)).toContain("Hello from the main one");
    expect(fake.calls).toContainEqual({
      method: "chat.history",
      params: { botId: scout.id, conversationId: `cnv_${scout.id.slice(4)}`, limit: 200 },
    });
  });

  test("shows it is working until it ends, and says nothing when cancelled", async () => {
    const { host } = await scoutOpen();
    // Notices of the tests before this one are still up: they last 8 s.
    const before = screen.queryAllByText("Conversation saved").length;
    let choose: (id: string | null) => void = () => {};
    host.transfers.save = () =>
      new Promise((resolve) => {
        choose = resolve;
      });
    exportFromHeader();
    // Shown outside the menu, which closed when the owner picked Export.
    expect(await screen.findByText("Exporting…", { selector: "[role=status] p" })).toBeDefined();
    fireEvent.click(picker());
    const menu = screen.getByRole("menu");
    const working = within(menu).getByRole("menuitem", { name: "Exporting…" });
    expect((working as HTMLButtonElement).disabled).toBe(true);
    await act(async () => choose(null));
    expect(await within(menu).findByRole("menuitem", { name: "Export…" })).toBeDefined();
    expect(host.transfers.downloads).toHaveLength(0);
    expect(screen.queryAllByText("Conversation saved")).toHaveLength(before);
    expect(screen.queryByText(/Could not export/)).toBeNull();
  });

  test("a failure says what happened and touches no file", async () => {
    const { fake, host } = await scoutOpen();
    fake.failNext("chat.history", invalid("Botloft stopped"));
    exportFromHeader();
    const said = /Could not export the conversation: Botloft stopped/;
    expect(await screen.findByText(said)).toBeDefined();
    expect(host.transfers.downloads).toHaveLength(0);
  });

  test("an agent of another engine has only Export in its menu", async () => {
    const { host } = await scoutOpen("codex");
    fireEvent.click(picker());
    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Export…"]);
    expect(screen.queryByRole("button", { name: "New conversation" })).toBeNull();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Export…" }));
    await waitFor(() => expect(host.transfers.downloads[0]?.kept).toBe(true));
    expect(saved(host)).toContain("Hello from the main one");
  });

  test("the sidebar's menu offers it on every conversation, the main one too", async () => {
    await scoutOpen();
    fireEvent.click(within(sidebar()).getByRole("button", { name: "2 conversations" }));
    const list = within(sidebar()).getByRole("list", { name: "Conversations with Scout" });
    fireEvent.contextMenu(within(list).getByRole("button", { name: /^Main/ }));
    const mainMenu = await screen.findByRole("menu", { name: "Conversation Main" });
    expect(
      within(mainMenu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Export…"]);
    fireEvent.keyDown(mainMenu, { key: "Escape" });
    fireEvent.contextMenu(within(list).getByRole("button", { name: /^Trip plans/ }));
    const tripMenu = await screen.findByRole("menu", { name: "Conversation Trip plans" });
    expect(
      within(tripMenu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Rename", "Archive", "Export…"]);
  });

  test("an archived conversation is saved from the archived list", async () => {
    const { fake, host, scout, trip } = await scoutOpen();
    act(() => {
      if (trip) {
        fake.conversations.handlers()["conversations.archive"]({ conversationId: trip.id });
      }
    });
    fireEvent.click(picker());
    fireEvent.click(screen.getByRole("menuitem", { name: "Archived conversations" }));
    const dialog = screen.getByRole("dialog", { name: "Archived conversations with Scout" });
    fireEvent.click(await within(dialog).findByRole("button", { name: "Export Trip plans" }));
    await waitFor(() => expect(host.transfers.downloads[0]?.kept).toBe(true));
    expect(saved(host)).toContain("Lisbon it is");
    expect(fake.calls).toContainEqual({
      method: "chat.history",
      params: { botId: scout.id, conversationId: trip?.id, limit: 200 },
    });
  });

  test("an archived conversation cannot be deleted while it is being saved", async () => {
    const { fake, host, trip } = await scoutOpen();
    act(() => {
      if (trip) {
        fake.conversations.handlers()["conversations.archive"]({ conversationId: trip.id });
      }
    });
    let choose: (id: string | null) => void = () => {};
    host.transfers.save = () =>
      new Promise((resolve) => {
        choose = resolve;
      });
    fireEvent.click(picker());
    fireEvent.click(screen.getByRole("menuitem", { name: "Archived conversations" }));
    const dialog = screen.getByRole("dialog", { name: "Archived conversations with Scout" });
    const remove = await within(dialog).findByRole("button", { name: "Delete Trip plans" });
    expect((remove as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Export Trip plans" }));
    await waitFor(() => expect((remove as HTMLButtonElement).disabled).toBe(true));
    await act(async () => choose(null));
    await waitFor(() => expect((remove as HTMLButtonElement).disabled).toBe(false));
  });
});

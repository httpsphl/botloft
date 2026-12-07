import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { startOf } from "../features/ideas/ideas";
import { en } from "../i18n/en";
import type { ChatLine, FromPhone, Post, Tracker } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);

const line = (change: Partial<ChatLine>): ChatLine => ({
  botId: "bot_m",
  name: "Juno",
  color: "#FFFFFF",
  crew: "Juno",
  state: "idle",
  lastReplyAt: 100,
  last: { kind: "reply", text: "Hi", tool: null, at: 100 },
  ...change,
});

const post = (change: Partial<Post>): Post => ({
  id: "pst_1",
  botId: "bot_m",
  title: "Tea prices",
  text: "Green tea is **cheaper** this week.",
  icon: "money",
  action: null,
  cardId: null,
  trackerId: null,
  source: "agent",
  liked: false,
  readAt: null,
  dismissedAt: null,
  createdAt: Date.now() - 60_000,
  updatedAt: Date.now() - 60_000,
  ...change,
});

const tracker = (change: Partial<Tracker>): Tracker => ({
  id: "trk_1",
  botId: "bot_m",
  routineId: "rtn_1",
  title: "Parcel from Porto",
  kind: "watch",
  category: "Orders",
  status: "In Lisbon",
  attention: false,
  state: "active",
  nextCheckAt: null,
  checkedAt: null,
  changedAt: Date.now() - 3_600_000,
  createdAt: 1,
  updatedAt: 1,
  archivedAt: null,
  ...change,
});

/** A phone with Juno as the main assistant and Ana as another, its chat open. */
async function opened(botId = "bot_m") {
  const phone = new FakePhone();
  phone.receive({
    t: "chats",
    first: true,
    bots: [line({}), line({ botId: "bot_a", name: "Ana", crew: "Ana" })],
  });
  phone.receive({ t: "assistants.main", botId: "bot_m" });
  render(<PhoneApp api={phone} />);
  await act(() => phone.openChat(botId));
  return phone;
}

const buy = { label: "Buy it", prompt: "Buy the green tea for me." };

const sent = (phone: FakePhone, t: FromPhone["t"]) => phone.asked.filter((one) => one.t === t);

describe("the main assistant's screen on the phone (spec 49.6)", () => {
  test("only the main assistant's chat has the tabs, and opening it asks for its things", async () => {
    const phone = await opened();
    const tabs = screen.getByRole("tablist", { name: "Juno's pages" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Chat", "News", "Following", "Ideas"]);
    expect(sent(phone, "main.trackers")).toEqual([{ t: "main.trackers", botId: "bot_m" }]);
    expect(sent(phone, "main.posts")).toEqual([{ t: "main.posts", botId: "bot_m" }]);
    cleanup();

    await opened("bot_a");
    expect(screen.queryByRole("tablist", { name: /pages/ })).toBeNull();
  });

  test("news: the count, read on opening, like, talk about it and the item's button", async () => {
    const phone = await opened();
    act(() =>
      phone.receive({
        t: "main.posts",
        botId: "bot_m",
        more: false,
        posts: [
          post({ action: buy }),
          post({ id: "pst_2", title: "Old one", readAt: 5, createdAt: 10 }),
        ],
      }),
    );
    fireEvent.click(screen.getByRole("tab", { name: "News (1)" }));
    expect(sent(phone, "main.read")).toEqual([{ t: "main.read", botId: "bot_m" }]);
    const item = screen.getByRole("article", { name: "Tea prices" });
    expect(within(item).getByText("New")).toBeTruthy();
    expect(within(screen.getByRole("article", { name: "Old one" })).queryByText("New")).toBeNull();

    fireEvent.click(within(item).getByRole("button", { name: "Like" }));
    const like = sent(phone, "main.post")[0];
    expect(like).toMatchObject({ postId: "pst_1", action: "like" });
    // Read and liked, as the computer says: the mark stays while the tab is open.
    act(() => {
      phone.receive({
        t: "main.acted",
        clientId: (like as { clientId: string }).clientId,
        ok: true,
      });
      phone.receive({ t: "main.post", post: post({ readAt: 9, liked: true, action: buy }) });
    });
    const liked = screen.getByRole("article", { name: "Tea prices" });
    expect(within(liked).getByRole("button", { name: "Like" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(within(liked).getByText("New")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "News" })).toBeTruthy();

    fireEvent.click(within(liked).getByRole("button", { name: "Talk about it" }));
    expect(screen.getByRole("tab", { name: "Chat" }).getAttribute("aria-selected")).toBe("true");
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(box.value).toBe("About the news “Tea prices”: ");

    fireEvent.click(screen.getByRole("tab", { name: "News" }));
    fireEvent.click(screen.getByRole("button", { name: "Buy it" }));
    await waitFor(() => expect(sent(phone, "send")).toHaveLength(1));
    expect(sent(phone, "send")[0]).toMatchObject({
      botId: "bot_m",
      text: "Buy the green tea for me.",
    });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Chat" }).getAttribute("aria-selected")).toBe("true"),
    );
  });

  test("news: taken off the list, and older ones a tap away", async () => {
    const phone = await opened();
    act(() =>
      phone.receive({ t: "main.posts", botId: "bot_m", more: true, posts: [post({ readAt: 1 })] }),
    );
    fireEvent.click(screen.getByRole("tab", { name: "News" }));
    fireEvent.click(screen.getByRole("button", { name: "Show older" }));
    expect(sent(phone, "main.posts").at(-1)).toEqual({
      t: "main.posts",
      botId: "bot_m",
      before: "pst_1",
    });
    act(() =>
      phone.receive({
        t: "main.posts",
        botId: "bot_m",
        before: "pst_1",
        more: false,
        posts: [post({ id: "pst_0", title: "Older", readAt: 1, createdAt: 3 })],
      }),
    );
    expect(screen.getByRole("article", { name: "Older" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();

    fireEvent.click(
      within(screen.getByRole("article", { name: "Tea prices" })).getByRole("button", {
        name: "Take off the list",
      }),
    );
    expect(sent(phone, "main.post").at(-1)).toMatchObject({ postId: "pst_1", action: "dismiss" });
    act(() => phone.receive({ t: "main.post", post: post({ readAt: 1, dismissedAt: 9 }) }));
    expect(screen.queryByRole("article", { name: "Tea prices" })).toBeNull();
  });

  test("following: the count, opening one that needs the owner, the timeline and check now", async () => {
    const phone = await opened();
    act(() =>
      phone.receive({
        t: "main.trackers",
        botId: "bot_m",
        trackers: [
          tracker({ id: "trk_2", title: "Rent", kind: "goal", state: "done", status: "" }),
          tracker({ attention: true }),
        ],
      }),
    );
    fireEvent.click(screen.getByRole("tab", { name: "Following (1)" }));
    const rows = screen.getAllByRole("button", { expanded: false });
    expect(rows[0]?.textContent).toContain("Parcel from Porto");
    expect(
      within(rows[0] as HTMLElement).getByRole("img", { name: "Needs your attention" }),
    ).toBeTruthy();

    fireEvent.click(rows[0] as HTMLElement);
    expect(sent(phone, "main.tracker")[0]).toMatchObject({ trackerId: "trk_1", action: "seen" });
    expect(sent(phone, "main.updates")).toEqual([{ t: "main.updates", trackerId: "trk_1" }]);
    expect(screen.getByText("Loading what was found…")).toBeTruthy();
    act(() =>
      phone.receive({
        t: "main.updates",
        trackerId: "trk_1",
        updates: [
          {
            id: "tku_1",
            trackerId: "trk_1",
            at: Date.now() - 60_000,
            text: "In Lisbon",
            note: "Left Porto this morning.",
            level: "change",
            runId: null,
          },
        ],
      }),
    );
    expect(screen.getByText("Left Porto this morning.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Check now" }));
    const check = sent(phone, "main.tracker").at(-1) as { clientId: string; action: string };
    expect(check.action).toBe("check");
    act(() => phone.receive({ t: "main.acted", clientId: check.clientId, ok: true }));
    expect(screen.getByRole("status").textContent).toBe(en.trackers.actions.checkStarted("Juno"));
  });

  test("following: asking for something new starts in the chat", async () => {
    const phone = await opened();
    act(() => phone.receive({ t: "main.trackers", botId: "bot_m", trackers: [] }));
    fireEvent.click(screen.getByRole("tab", { name: "Following" }));
    fireEvent.click(screen.getByRole("button", { name: "Follow something new" }));
    const dialog = screen.getByRole("dialog", { name: "Follow something new" });
    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: "the coffee maker" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Talk to Juno" }));
    await waitFor(() => expect(sent(phone, "send")).toHaveLength(1));
    expect(sent(phone, "send")[0]).toMatchObject({
      text: en.trackers.start.watch.phrase("the coffee maker"),
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  test("ideas: one opens a sheet and goes to the chat in the owner's words", async () => {
    const phone = await opened();
    fireEvent.click(screen.getByRole("tab", { name: "Ideas" }));
    fireEvent.click(screen.getByRole("button", { name: /A summary every morning/ }));
    const dialog = screen.getByRole("dialog", { name: "A summary every morning" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Let's go" }));
    await waitFor(() => expect(sent(phone, "send")).toHaveLength(1));
    expect(sent(phone, "send")[0]).toMatchObject({ text: startOf(en.ideas, "morningBrief") });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Chat" }).getAttribute("aria-selected")).toBe("true"),
    );
  });
});

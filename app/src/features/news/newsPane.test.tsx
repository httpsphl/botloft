import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { draftOf, keepDraft } from "../chat/drafts";
import { called, cleanAfterEach, hold, item, newsOf } from "./newsScreens";
import { many } from "./newsSetup";

cleanAfterEach();

const list = () => screen.findByRole("list", { name: "News" });
/** The row of the item titled `title`, once it shows. */
const rowOf = async (title: string) =>
  within((await screen.findByRole("heading", { name: title })).closest("li") as HTMLElement);

describe("the News list", () => {
  test("shows the items newest first, with New on those unread when the tab opened", async () => {
    const { fake } = await newsOf("Ana", (made, ana) => {
      const now = Date.now();
      made.posts.add(item(ana, "Oldest", { read: true, at: now - 3 * 86_400_000 }));
      made.posts.add(item(ana, "Middle", { at: now - 2 * 3_600_000 }));
      made.posts.add(item(ana, "Newest", { at: now - 60_000 }));
    });
    const rows = within(await list()).getAllByRole("listitem");
    expect(rows.map((row) => within(row).getByRole("heading").textContent)).toEqual([
      "Newest",
      "Middle",
      "Oldest",
    ]);
    expect((await rowOf("Newest")).getByText("New")).toBeTruthy();
    expect((await rowOf("Middle")).getByText("New")).toBeTruthy();
    expect((await rowOf("Oldest")).queryByText("New")).toBeNull();
    // Read on the daemon's side at once, and the marks stay while it is open.
    await waitFor(() => expect(called(fake, "posts.read")).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("tab", { name: "News" })).toBeTruthy());
    expect((await rowOf("Newest")).getByText("New")).toBeTruthy();
  });

  test("an item that arrives while it is open is New and is read too", async () => {
    const { fake, ana } = await newsOf("Ana", (made, id) => {
      made.posts.add(item(id, "Before", { read: true }));
    });
    await screen.findByText("Before");
    act(() => {
      fake.posts.add(item(ana.id, "Later"));
    });
    expect((await rowOf("Later")).getByText("New")).toBeTruthy();
    await waitFor(() => expect(called(fake, "posts.read")).toHaveLength(1));
  });

  test("Like toggles: like, then unlike, under one name, waiting while its call runs", async () => {
    const { fake } = await newsOf("Ana", (made, ana) => {
      made.posts.add(item(ana, "Tip", { read: true }));
    });
    const like = () => screen.getByRole("button", { name: "Like" });
    await rowOf("Tip");
    expect(like().getAttribute("aria-pressed")).toBe("false");
    const release = hold(fake, "posts.act");
    fireEvent.click(like());
    // Pressed once: a second click waits for the answer.
    expect((like() as HTMLButtonElement).disabled).toBe(true);
    release();
    await waitFor(() => expect(like().getAttribute("aria-pressed")).toBe("true"));
    await waitFor(() => expect((like() as HTMLButtonElement).disabled).toBe(false));
    expect(called(fake, "posts.act").at(-1)?.params).toMatchObject({ action: "like" });
    fireEvent.click(like());
    await waitFor(() => expect(like().getAttribute("aria-pressed")).toBe("false"));
    expect(called(fake, "posts.act").at(-1)?.params).toMatchObject({ action: "unlike" });
    expect(called(fake, "posts.act")).toHaveLength(2);
  });

  test("Talk about it writes a start into the chat when nothing was written, and goes there", async () => {
    await newsOf("Ana", (made, ana) => {
      made.posts.add(item(ana, "Tip", { read: true }));
    });
    fireEvent.click((await rowOf("Tip")).getByRole("button", { name: "Talk about it" }));
    const box = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    expect(box.value).toBe("About the news “Tip”: ");
    expect(screen.getByRole("tab", { name: "Chat", selected: true })).toBeTruthy();
  });

  test("Talk about it leaves a draft the owner already had", async () => {
    const { ana } = await newsOf("Ana", (made, id) => {
      made.posts.add(item(id, "Tip", { read: true }));
    });
    keepDraft(ana.id, "My own words");
    fireEvent.click((await rowOf("Tip")).getByRole("button", { name: "Talk about it" }));
    const box = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    expect(box.value).toBe("My own words");
    expect(draftOf(ana.id)).toBe("My own words");
  });

  test("the item's own button sends its prompt and goes to the chat", async () => {
    const { fake, ana } = await newsOf("Ana", (made, id) => {
      made.posts.add(
        item(id, "Passport", {
          read: true,
          action: { label: "Book it", prompt: "Please book the passport visit" },
        }),
      );
    });
    fireEvent.click((await rowOf("Passport")).getByRole("button", { name: "Book it" }));
    await waitFor(() => expect(called(fake, "messages.send")).toHaveLength(1));
    expect(called(fake, "messages.send")[0]?.params).toEqual({
      botId: ana.id,
      body: "Please book the passport visit",
    });
    expect(await screen.findByRole("tab", { name: "Chat", selected: true })).toBeTruthy();
  });

  test("Take off the list drops the item without asking", async () => {
    const { fake } = await newsOf("Ana", (made, ana) => {
      made.posts.add(item(ana, "Keep", { read: true }));
      made.posts.add(item(ana, "Drop", { read: true }));
    });
    fireEvent.click((await rowOf("Drop")).getByRole("button", { name: "Take off the list" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Drop" })).toBeNull());
    expect(called(fake, "posts.act").at(-1)?.params).toMatchObject({ action: "dismiss" });
    expect(screen.getByRole("heading", { name: "Keep" })).toBeTruthy();
  });

  test("Show older reads the next page, with no hole and no repeat", async () => {
    const { fake } = await newsOf("Ana", (made, ana) => {
      many(made, (title) => item(ana, title, { read: true }), 35);
    });
    await screen.findByRole("heading", { name: "item 35" });
    expect(within(await list()).getAllByRole("listitem")).toHaveLength(30);
    expect(screen.queryByRole("heading", { name: "item 5" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show older" }));
    await screen.findByRole("heading", { name: "item 5" });
    expect(within(await list()).getAllByRole("listitem")).toHaveLength(35);
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
    expect(called(fake, "posts.list").at(-1)?.params).toMatchObject({ limit: 31 });
  });

  test("with no items it says what will come", async () => {
    await newsOf("Ana");
    expect(await screen.findByText("No news yet")).toBeTruthy();
    expect(screen.getByText("What changed")).toBeTruthy();
    expect(screen.getByText("What Ana finds")).toBeTruthy();
  });
});

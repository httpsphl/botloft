import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { called, cleanAfterEach, hold, item, newsOf } from "./newsScreens";
import { many } from "./newsSetup";

cleanAfterEach();

const failure = () => new RpcError(RpcErrorCode.internalError, "no way");
const rowOf = async (title: string) =>
  within((await screen.findByRole("heading", { name: title })).closest("li") as HTMLElement);
const dismissOf = async (title: string) =>
  (await rowOf(title)).getByRole("button", { name: "Take off the list" });

describe("names and keyboard", () => {
  test("each item is an article named by its title", async () => {
    await newsOf("Ana", (fake, ana) => {
      fake.posts.add(item(ana, "Tip", { read: true }));
    });
    expect(await screen.findByRole("article", { name: "Tip" })).toBeTruthy();
  });

  test("after Take off the list the keyboard goes to the next item, else the one before, else the list", async () => {
    await newsOf("Ana", (fake, ana) => {
      const now = Date.now();
      fake.posts.add(item(ana, "Third", { read: true, at: now - 3000 }));
      fake.posts.add(item(ana, "Second", { read: true, at: now - 2000 }));
      fake.posts.add(item(ana, "First", { read: true, at: now - 1000 }));
    });
    fireEvent.click(await dismissOf("Second"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Second" })).toBeNull());
    const third = await dismissOf("Third");
    await waitFor(() => expect(document.activeElement).toBe(third));

    // The last one: the one before it.
    fireEvent.click(third);
    const first = await dismissOf("First");
    await waitFor(() => expect(document.activeElement).toBe(first));

    fireEvent.click(await dismissOf("First"));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("region", { name: "News" })),
    );
  });

  test("Take off the list waits while its call runs", async () => {
    const { fake } = await newsOf("Ana", (made, ana) => {
      made.posts.add(item(ana, "Tip", { read: true }));
    });
    const release = hold(fake, "posts.act");
    const button = (await dismissOf("Tip")) as HTMLButtonElement;
    fireEvent.click(button);
    expect(button.disabled).toBe(true);
    release();
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Tip" })).toBeNull());
  });
});

describe("when every item shown is taken off", () => {
  test("the older ones show by themselves, and a former main assistant keeps the tab", async () => {
    const { fake, leo } = await newsOf("Ana", (made, ana) => {
      many(made, (title) => item(ana, title, { read: true }), 40);
    });
    await screen.findByRole("heading", { name: "item 40" });
    await act(() => fake.call("assistants.setMain", { botId: leo.id }));
    // Taken off elsewhere, one by one.
    for (let i = 40; i > 10; i--) {
      const id = fake.posts.posts.find((post) => post.title === `item ${i}`)?.id ?? "";
      await act(() => fake.call("posts.act", { postId: id, action: "dismiss" }));
    }
    expect(await screen.findByRole("heading", { name: "item 10" })).toBeTruthy();
    expect(
      within(screen.getByRole("list", { name: "News" })).getAllByRole("listitem"),
    ).toHaveLength(10);
    expect(screen.getByRole("tab", { name: "News", selected: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
    expect(screen.queryByText("No news yet")).toBeNull();
    // The first page again: there was no last item to read after.
    expect(called(fake, "posts.list").at(-1)?.params).not.toHaveProperty("before");
  });
});

describe("failures", () => {
  test("the item's own button failing: a notice, the button back, and the tab stays", async () => {
    const { fake } = await newsOf("Ana", (made, ana) => {
      made.posts.add(
        item(ana, "Passport", { read: true, action: { label: "Book it", prompt: "Book it now" } }),
      );
    });
    fake.failNext("messages.send", failure());
    fireEvent.click((await rowOf("Passport")).getByRole("button", { name: "Book it" }));
    expect(await screen.findByText(/Could not send this to Ana/)).toBeTruthy();
    const button = (await rowOf("Passport")).getByRole("button", { name: "Book it" });
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("tab", { name: "News", selected: true })).toBeTruthy();
  });

  test("a like that fails says so and stays as it was", async () => {
    const { fake } = await newsOf("Ana", (made, ana) => {
      made.posts.add(item(ana, "Tip", { read: true }));
    });
    fake.failNext("posts.act", failure());
    fireEvent.click((await rowOf("Tip")).getByRole("button", { name: "Like" }));
    expect(await screen.findByText(/Could not save your like/)).toBeTruthy();
    const like = (await rowOf("Tip")).getByRole("button", { name: "Like" });
    expect(like.getAttribute("aria-pressed")).toBe("false");
    expect((like as HTMLButtonElement).disabled).toBe(false);
  });

  test("a first page that fails is told, and Try again reads it", async () => {
    await newsOf("Ana", (made, ana) => {
      made.posts.add(item(ana, "Tip", { read: true }));
      made.failNext("posts.list", failure());
    });
    expect(await screen.findByText("Could not load the news")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Tip" })).toBeTruthy();
    expect(screen.queryByText("Could not load the news")).toBeNull();
  });
});

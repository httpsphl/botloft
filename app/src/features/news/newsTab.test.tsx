import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { cleanAfterEach, item, newsOf, openAgent, setupApp } from "./newsScreens";

cleanAfterEach();

describe("the News tab", () => {
  test("is on the main assistant's page right after the chat, with how many are unread", async () => {
    await setupApp((fake, ana) => {
      fake.posts.add(item(ana, "One"));
      fake.posts.add(item(ana, "Two"));
      fake.posts.add(item(ana, "Three", { read: true }));
    });
    await openAgent("Ana");
    const tabs = await screen.findAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent).slice(0, 2)).toEqual(["Chat", "News (2)"]);
  });

  test("the number follows what arrives and goes to zero while the list is open", async () => {
    const { fake, ana } = await setupApp();
    await openAgent("Ana");
    expect(await screen.findByRole("tab", { name: "News" })).toBeTruthy();
    act(() => {
      fake.posts.add(item(ana.id, "Fresh"));
    });
    expect(await screen.findByRole("tab", { name: "News (1)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "News (1)" }));
    expect(await screen.findByRole("tab", { name: "News" })).toBeTruthy();
  });

  test("an agent that was the main one keeps it while it has items, without the request card", async () => {
    await setupApp((fake, _ana, leo) => {
      fake.posts.add(item(leo, "Left behind", { read: true }));
    });
    await openAgent("Leo");
    fireEvent.click(await screen.findByRole("tab", { name: "News" }));
    expect(await screen.findByText("Left behind")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask for news" })).toBeNull();
  });

  test("an agent with no items and not the main one has no tab", async () => {
    await setupApp();
    await openAgent("Leo");
    await screen.findByRole("tab", { name: /^Routines/ });
    expect(screen.queryByRole("tab", { name: /^News/ })).toBeNull();
  });

  test("the pane falls back to the chat when the last item is gone from a former main", async () => {
    const { fake, leo } = await setupApp((made, _ana, other) => {
      made.posts.add(item(other, "Only one", { read: true }));
    });
    await openAgent("Leo");
    fireEvent.click(await screen.findByRole("tab", { name: "News" }));
    const only = await screen.findByText("Only one");
    expect(only).toBeTruthy();
    const post = [...fake.posts.posts].find((one) => one.botId === leo.id);
    await act(async () => {
      await fake.call("posts.act", { postId: post?.id ?? "", action: "dismiss" });
    });
    await waitFor(() => expect(screen.queryByRole("tab", { name: /^News/ })).toBeNull());
    expect(screen.getByRole("tab", { name: "Chat", selected: true })).toBeTruthy();
  });
});

describe("the News tab, from the daemon's side", () => {
  test("opening a page with nothing unread calls nothing", async () => {
    const { fake } = await newsOf("Ana", (made, ana) => {
      made.posts.add(item(ana, "Old", { read: true }));
    });
    await screen.findByText("Old");
    expect(fake.calls.filter((call) => call.method === "posts.read")).toHaveLength(0);
  });
});

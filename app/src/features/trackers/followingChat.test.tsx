import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { renderApp } from "../../test/app";
import { leaveSubjectOpen, mainShown, shownConversation } from "../../test/conversations";
import { base, called, open, rowBox } from "./followingSetup";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** Ana's Following tab, with Parcel followed and a second conversation of hers left open. */
async function withSubjectOpen() {
  const fake = new FakeBotloft();
  const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: ana.id });
  fake.trackers.add(base(ana.id, "Parcel", { status: "On the way" }));
  const subject = await leaveSubjectOpen(fake, ana.id);
  renderApp(fake);
  await open("Ana");
  expect(shownConversation(ana.id)).toBe(subject);
  fireEvent.click(screen.getByRole("tab", { name: /^Following/ }));
  return { fake, ana };
}

const chatShown = () =>
  waitFor(() =>
    expect(screen.getByRole("tab", { name: "Chat" }).getAttribute("aria-selected")).toBe("true"),
  );

describe("a chat started from Following goes to the main conversation (spec 49.4)", () => {
  test("the dialog's message goes there, and the chat shows it", async () => {
    const { fake, ana } = await withSubjectOpen();
    fireEvent.click(await screen.findByRole("button", { name: "Follow something new" }));
    const dialog = await screen.findByRole("dialog", { name: "Follow something new" });
    // The keyboard starts in the field.
    expect(document.activeElement).toBe(
      within(dialog).getByRole("textbox", { name: /What do you want to follow/ }),
    );
    fireEvent.change(within(dialog).getByRole("textbox", { name: /What do you want to follow/ }), {
      target: { value: "the bus pass price" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Talk to Ana" }));
    await waitFor(() => expect(called(fake, "messages.send")).toHaveLength(1));
    expect(called(fake, "messages.send")[0]?.params).not.toHaveProperty("conversationId");
    await chatShown();
    expect(mainShown(ana.id)).toBe(true);
    expect(
      await within(screen.getByRole("tabpanel")).findByText(
        /I want you to follow this for me: the bus pass price/,
      ),
    ).toBeTruthy();
  });

  test("Talk about it on a followed thing shows the main conversation", async () => {
    const { ana } = await withSubjectOpen();
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    fireEvent.click(within(rowBox(/^Parcel/)).getByRole("button", { name: "Talk about it" }));
    await chatShown();
    expect(mainShown(ana.id)).toBe(true);
  });
});

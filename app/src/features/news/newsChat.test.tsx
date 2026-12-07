import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { leaveSubjectOpen, mainShown, shownConversation } from "../../test/conversations";
import { draftOf } from "../chat/drafts";
import { called, cleanAfterEach, ids, item, newsOf } from "./newsScreens";

cleanAfterEach();

const rowOf = async (title: string) =>
  within((await screen.findByRole("heading", { name: title })).closest("li") as HTMLElement);

/** Ana's News with one item, while a conversation by subject is open in her chat. */
async function withSubjectOpen() {
  let subject = "";
  const made = await newsOf("Ana", async (fake, ana) => {
    subject = await leaveSubjectOpen(fake, ana);
    fake.posts.add(
      item(ana, "Passport", {
        read: true,
        action: { label: "Book it", prompt: "Please book the passport visit" },
      }),
    );
  });
  expect(shownConversation(made.ana.id)).toBe(subject);
  return { ...made, subject };
}

describe("a chat started from News goes to the main conversation (spec 49.5)", () => {
  test("Talk about it leaves its start in the main conversation and shows that one", async () => {
    const { subject } = await withSubjectOpen();
    fireEvent.click((await rowOf("Passport")).getByRole("button", { name: "Talk about it" }));
    expect(await screen.findByRole("tab", { name: "Chat", selected: true })).toBeTruthy();
    expect(mainShown(ids.ana)).toBe(true);
    const box = (await screen.findByRole("textbox", {
      name: "Message to Ana",
    })) as HTMLTextAreaElement;
    expect(box.value).toBe("About the news “Passport”: ");
    // The owner goes on writing where the start ends.
    expect(document.activeElement).toBe(box);
    expect(box.selectionStart).toBe(box.value.length);
    expect(draftOf(ids.ana)).toBe("About the news “Passport”: ");
    expect(draftOf(subject)).toBe("");
  });

  test("the item's own button sends to the main conversation and shows it there", async () => {
    const { fake } = await withSubjectOpen();
    fireEvent.click((await rowOf("Passport")).getByRole("button", { name: "Book it" }));
    await waitFor(() => expect(called(fake, "messages.send")).toHaveLength(1));
    expect(called(fake, "messages.send")[0]?.params).not.toHaveProperty("conversationId");
    expect(await screen.findByRole("tab", { name: "Chat", selected: true })).toBeTruthy();
    expect(mainShown(ids.ana)).toBe(true);
    expect(await screen.findByText("Please book the passport visit")).toBeTruthy();
  });
});

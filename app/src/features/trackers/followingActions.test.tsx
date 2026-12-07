import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { en } from "../../i18n/en";
import { es } from "../../i18n/es";
import { ptBR } from "../../i18n/pt-BR";
import type { FakeBotloft } from "../../lib/fake";
import { RpcError } from "../../lib/rpc";
import {
  base,
  called,
  cleanAfterEach,
  five,
  following,
  open,
  rowBox,
  setup,
  timelineOf,
  titled,
} from "./followingSetup";

cleanAfterEach();

/** Holds every call to `method` until `release()`, then lets it through. */
function hold(fake: FakeBotloft, method: string) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const real = fake.call.bind(fake);
  fake.call = ((name: string, ...params: unknown[]) =>
    name === method
      ? gate.then(() => (real as (...all: unknown[]) => unknown)(name, ...params))
      : (real as (...all: unknown[]) => unknown)(name, ...params)) as typeof fake.call;
  return release;
}

const buttonNamed = (box: HTMLElement, name: string) =>
  within(box).getByRole("button", { name }) as HTMLButtonElement;

describe("the Following tab: actions", () => {
  test("pause, resume, end and take up again call the right method and the row follows", async () => {
    const { fake } = await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    const box = within(rowBox(/^Parcel/));

    fireEvent.click(box.getByRole("button", { name: "Pause" }));
    await waitFor(() => expect(within(rowBox(/^Parcel/)).getByText(/Paused/)).toBeTruthy());
    expect(called(fake, "trackers.setState").at(-1)?.params).toMatchObject({ state: "paused" });

    fireEvent.click(within(rowBox(/^Parcel/)).getByRole("button", { name: "Resume" }));
    await waitFor(() => expect(within(rowBox(/^Parcel/)).queryByText(/Paused/)).toBeNull());
    expect(called(fake, "trackers.setState").at(-1)?.params).toMatchObject({ state: "active" });

    fireEvent.click(within(rowBox(/^Parcel/)).getByRole("button", { name: "End" }));
    await waitFor(() =>
      expect(within(rowBox(/^Parcel/)).getByRole("button", { name: "Resume" })).toBeTruthy(),
    );
    expect(called(fake, "trackers.setState").at(-1)?.params).toMatchObject({ state: "done" });
    // An ended one offers to be taken up again, not to be ended or checked.
    const ended = within(rowBox(/^Parcel/));
    expect(ended.queryByRole("button", { name: "End" })).toBeNull();
    expect(ended.queryByRole("button", { name: "Check now" })).toBeNull();
    // Its timeline says so, with the word alone when no reason was given.
    const entry = await within(timelineOf(/^Parcel/)).findByText("Ended");
    expect(entry.closest("li")?.querySelector(".sr-only")).toBeNull();
    fireEvent.click(ended.getByRole("button", { name: "Resume" }));
    await waitFor(() =>
      expect(within(rowBox(/^Parcel/)).getByRole("button", { name: "End" })).toBeTruthy(),
    );
    expect(called(fake, "trackers.setState").at(-1)?.params).toMatchObject({ state: "active" });
  });

  test("an ended one leaves the list after the confirm", async () => {
    const { fake } = await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Trip money/ }));
    fireEvent.click(
      within(rowBox(/^Trip money/)).getByRole("button", { name: "Take off the list" }),
    );
    const dialog = await screen.findByRole("dialog", { name: /Take .Trip money. off the list/ });
    expect(called(fake, "trackers.archive")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Take off the list" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Trip money/ })).toBeNull());
    expect(called(fake, "trackers.archive")).toHaveLength(1);
  });

  // Before the success notice below: toasts outlive a test, so this one must not see it.
  test("a failed Check now shows the toast and no started notice", async () => {
    const { fake, ana } = await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    fake.failNext("routines.runNow", new RpcError(-32603, "internal error"));
    fireEvent.click(await within(rowBox(/^Parcel/)).findByRole("button", { name: "Check now" }));
    expect(
      await screen.findByText(`${en.trackers.actions.failed.checkNow}: internal error`),
    ).toBeTruthy();
    expect(screen.queryByText(en.trackers.actions.checkStarted(ana.name))).toBeNull();
    expect(buttonNamed(rowBox(/^Parcel/), "Check now").disabled).toBe(false);
  });

  test("Check now runs its routine and says it started; Edit opens the routine's dialog", async () => {
    const { fake, ana } = await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    const box = within(rowBox(/^Parcel/));
    const parcel = titled(fake, "Parcel");
    fireEvent.click(box.getByRole("button", { name: "Check now" }));
    await waitFor(() => expect(called(fake, "routines.runNow")).toHaveLength(1));
    expect(called(fake, "routines.runNow")[0]?.params).toEqual({ routineId: parcel?.routineId });
    const toast = await screen.findByText(en.trackers.actions.checkStarted(ana.name));
    expect(toast.closest("[role=status]")).not.toBeNull();

    fireEvent.click(box.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    expect((within(dialog).getByLabelText("Name") as HTMLInputElement).value).toBe("Parcel");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  });

  test("Talk about it goes to the chat", async () => {
    await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    fireEvent.click(within(rowBox(/^Parcel/)).getByRole("button", { name: "Talk about it" }));
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Chat" }).getAttribute("aria-selected")).toBe("true"),
    );
  });

  test("the action buttons wait while a call runs, then come back", async () => {
    const { fake } = await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    await within(rowBox(/^Parcel/)).findByText("What it checks");
    const release = hold(fake, "trackers.setState");

    fireEvent.click(buttonNamed(rowBox(/^Parcel/), "Pause"));
    await waitFor(() => expect(buttonNamed(rowBox(/^Parcel/), "Pause").disabled).toBe(true));
    for (const name of ["Check now", "Edit", "End"]) {
      expect(buttonNamed(rowBox(/^Parcel/), name).disabled).toBe(true);
    }
    // Nothing went through yet.
    expect(called(fake, "trackers.setState")).toHaveLength(0);

    release();
    await waitFor(() => expect(buttonNamed(rowBox(/^Parcel/), "Resume").disabled).toBe(false));
    for (const name of ["Check now", "Edit", "End"]) {
      expect(buttonNamed(rowBox(/^Parcel/), name).disabled).toBe(false);
    }
    expect(called(fake, "trackers.setState")).toHaveLength(1);
  });

  test("a failed pause shows the toast and leaves the row as it was", async () => {
    const { fake } = await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    fake.failNext("trackers.setState", new RpcError(-32603, "internal error"));
    fireEvent.click(await within(rowBox(/^Parcel/)).findByRole("button", { name: "Pause" }));
    const toast = await screen.findByText(`${en.trackers.actions.failed.state}: internal error`);
    expect(toast.closest("[role=alert]")).not.toBeNull();
    const box = within(rowBox(/^Parcel/));
    expect(box.queryByText(/Paused/)).toBeNull();
    expect(box.getByRole("button", { name: "Pause" })).toBeTruthy();
    // The buttons are back for another try.
    expect(buttonNamed(rowBox(/^Parcel/), "Pause").disabled).toBe(false);
    expect(titled(fake, "Parcel")?.state).toBe("active");
  });
});

describe("the Following tab: starting something new", () => {
  test("a new thing to follow goes to the chat as a message with what was typed", async () => {
    const { fake } = await following();
    fireEvent.click(await screen.findByRole("button", { name: "Follow something new" }));
    const dialog = await screen.findByRole("dialog", { name: "Follow something new" });
    const send = within(dialog).getByRole("button", { name: "Talk to Ana" });
    // Nothing to send until something is typed.
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("What do you want to follow?"), {
      target: { value: "the price of the green kettle" },
    });
    fireEvent.click(send);
    await waitFor(() => expect(fake.conversation.messages).toHaveLength(1));
    const body = fake.conversation.messages[0]?.body ?? "";
    expect(body).toContain("the price of the green kettle");
    // It asks to settle the details first, then to be asked before following.
    expect(body).toMatch(/settle the details/i);
    expect(body).toMatch(/what to look at/i);
    expect(body).toMatch(/how often/i);
    expect(body).toMatch(/ask for my approval/i);
    // That is the watch wording, not the goal's check-in.
    expect(body).not.toMatch(/check in with me/i);
    expect(fake.conversation.messages[0]?.fromKind).toBe("owner");
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Chat" }).getAttribute("aria-selected")).toBe("true"),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("a goal starts from its own button and asks to check in", async () => {
    const { fake } = await following();
    fireEvent.click(await screen.findByRole("button", { name: "Set a goal" }));
    const dialog = await screen.findByRole("dialog", { name: "Set a goal" });
    fireEvent.change(within(dialog).getByLabelText("What is your goal?"), {
      target: { value: "save for July" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Talk to Ana" }));
    await waitFor(() => expect(fake.conversation.messages).toHaveLength(1));
    const body = fake.conversation.messages[0]?.body ?? "";
    expect(body).toContain("save for July");
    // The goal's own wording: how we will tell it is going, and check-ins.
    expect(body).toMatch(/how we will tell how it is going/i);
    expect(body).toContain("check in with me");
    expect(body).toMatch(/ask for my approval/i);
  });
});

describe("the Following tab: around it", () => {
  test("its routine is not in the agent's Routines tab", async () => {
    await setup((fake, botId) => {
      fake.trackers.add(base(botId, "Parcel"));
      fake.routines.handlers()["routines.create"]({
        botId,
        name: "Morning news",
        prompt: "Summarize",
        schedule: { kind: "weekly", days: [1], time: "09:00" },
        timezone: "UTC",
      });
    });
    await open("Ana");
    // One routine counts: the tracker's does not.
    fireEvent.click(await screen.findByRole("tab", { name: "Routines (1)" }));
    expect(await screen.findByText("Morning news")).toBeTruthy();
    expect(screen.queryByText("Parcel")).toBeNull();
  });
});

describe("the words", () => {
  test("every language has them, with no tool name or jargon", () => {
    for (const words of [en.trackers, ptBR.trackers, es.trackers]) {
      const text = JSON.stringify([
        words.page.examples,
        words.start.watch.phrase("x"),
        words.start.goal.phrase("x"),
        words.page.intro("Ana"),
      ]);
      expect(text).not.toMatch(/track_request|ask_owner|Claude|daemon|\bbot\b/i);
      expect(words.page.examples).toHaveLength(4);
    }
    expect(ptBR.trackers.tab).toBe("Acompanhar");
    expect(ptBR.trackers.row.noStatus).toBe("Ainda sem conferência");
  });
});

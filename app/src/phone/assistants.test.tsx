import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { ChatLine, PhoneCrew, PhoneItem } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);

const line = (change: Partial<ChatLine>): ChatLine => ({
  botId: "bot_1",
  name: "Scout",
  color: "#aabbcc",
  crew: "Ops",
  state: "idle",
  lastReplyAt: 100,
  last: { kind: "reply", text: "All done", tool: null, at: 100 },
  ...change,
});

const mark = (id: string, name: string, change: Partial<PhoneCrew> = {}): PhoneCrew => ({
  id,
  name,
  color: null,
  logo: null,
  tone: null,
  background: null,
  ...change,
});

describe("the assistants on the phone (spec 46.7)", () => {
  test("go together, after the Maker and before the crews, and have a chip", () => {
    const phone = new FakePhone();
    phone.receive({
      t: "chats",
      first: true,
      bots: [
        line({ botId: "bot_s", name: "Scout", crew: "Ops", crewId: "crw_o", createdAt: 5 }),
        line({ botId: "bot_a", name: "Ana", crew: "Ana", crewId: "crw_a", createdAt: 10 }),
        line({ botId: "bot_l", name: "Leo", crew: "Leo", crewId: "crw_l", createdAt: 20 }),
        line({ botId: "bot_m", name: "Maker", crew: "Maker", crewId: "crw_m", createdAt: 1 }),
      ],
    });
    render(<PhoneApp api={phone} />);
    fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
    act(() => {
      phone.receive({ t: "crew.mark", crew: mark("crw_m", "Maker", { maker: true }) });
      phone.receive({ t: "crew.mark", crew: mark("crw_a", "Ana", { assistant: true }) });
      phone.receive({ t: "crew.mark", crew: mark("crw_l", "Leo", { assistant: true }) });
      phone.receive({ t: "crews.order", crewIds: ["crw_o"] });
    });

    // One group for both, named as on the computer, before the crew.
    expect(screen.getAllByRole("region").map((one) => one.getAttribute("aria-label"))).toEqual([
      "Assistants",
      "Ops",
    ]);
    const group = screen.getByRole("region", { name: "Assistants" });
    const names = within(group)
      .getAllByRole("button")
      .map((button) => button.textContent?.match(/^(Ana|Leo)/)?.[1]);
    expect(names).toEqual(["Ana", "Leo"]);

    // A chip narrows the list to them.
    const chips = screen.getByRole("group", { name: "Crews" });
    fireEvent.click(within(chips).getByRole("button", { name: /^Assistants/ }));
    expect(screen.queryByRole("button", { name: /Scout/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Ana/ })).toBeTruthy();
  });

  test("the main assistant is the first of the assistants, with its star (spec 49.1)", () => {
    const phone = new FakePhone();
    phone.receive({
      t: "chats",
      first: true,
      bots: [
        line({ botId: "bot_s", name: "Scout", crew: "Ops", crewId: "crw_o", createdAt: 5 }),
        line({ botId: "bot_a", name: "Ana", crew: "Ana", crewId: "crw_a", createdAt: 10 }),
        line({ botId: "bot_l", name: "Leo", crew: "Leo", crewId: "crw_l", createdAt: 20 }),
        line({ botId: "bot_m", name: "Maker", crew: "Maker", crewId: "crw_m", createdAt: 1 }),
      ],
    });
    render(<PhoneApp api={phone} />);
    fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
    act(() => {
      phone.receive({ t: "crew.mark", crew: mark("crw_m", "Maker", { maker: true }) });
      phone.receive({ t: "crew.mark", crew: mark("crw_a", "Ana", { assistant: true }) });
      phone.receive({ t: "crew.mark", crew: mark("crw_l", "Leo", { assistant: true }) });
      phone.receive({ t: "assistants.main", botId: "bot_l" });
    });

    const names = () =>
      screen
        .getAllByRole("button")
        .map((button) => button.textContent?.match(/^(Ana|Leo|Scout)/)?.[1])
        .filter(Boolean);
    expect(names()).toEqual(["Leo", "Ana", "Scout"]);
    expect(within(screen.getByRole("button", { name: /^Leo/ })).getByText("Main")).toBeTruthy();
    // It builds the crews now, so the Maker is out of the list (spec 49.9).
    expect(screen.queryByRole("button", { name: /^Maker/ })).toBeNull();
    // It stays among the assistants, ahead of the others.
    const group = screen.getByRole("region", { name: "Assistants" });
    const inside = within(group)
      .getAllByRole("button")
      .map((button) => button.textContent?.match(/^(Ana|Leo)/)?.[1]);
    expect(inside).toEqual(["Leo", "Ana"]);

    // With none again, it goes back to its place among them.
    act(() => phone.receive({ t: "assistants.main", botId: null }));
    expect(names()).toEqual(["Ana", "Leo", "Scout"]);
    expect(screen.getByRole("button", { name: /^Maker/ })).toBeTruthy();
  });

  test("the main assistant's welcome asks its name, and what follows is one quiet line (spec 49.2)", async () => {
    const phone = new FakePhone();
    phone.receive({
      t: "chats",
      first: true,
      bots: [line({ botId: "bot_l", name: "Juno", crew: "Juno", crewId: "crw_l" })],
    });
    render(<PhoneApp api={phone} />);
    fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
    act(() => {
      phone.receive({ t: "crew.mark", crew: mark("crw_l", "Juno", { assistant: true }) });
      phone.receive({ t: "assistants.main", botId: "bot_l" });
    });
    fireEvent.click(screen.getByRole("button", { name: /^Juno/ }));
    await waitFor(() => expect(phone.asked.some((ask) => ask.t === "history")).toBe(true));
    const ask = phone.asked.find((one) => one.t === "history");
    const req = ask?.t === "history" ? ask.req : 0;
    const welcome: PhoneItem = {
      kind: "notice",
      id: "itm_w",
      at: 1,
      level: "info",
      code: "welcome",
      text: "Welcome",
    };
    const history = (items: PhoneItem[]) =>
      act(() =>
        phone.receive({ t: "history", req, botId: "bot_l", items, more: false, done: true }),
      );
    history([welcome]);

    // The card, not the notice's own words; its name first among the choices.
    const names = await screen.findByRole("group", { name: "What would you like to call me?" });
    expect(screen.queryByText("Welcome")).toBeNull();
    expect(
      within(names)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Juno", "Milo", "Skye", "Use this name"]);
    fireEvent.click(within(names).getByRole("button", { name: "Milo" }));
    await waitFor(() =>
      expect(phone.calls.at(-1)).toEqual({ method: "meet", args: ["bot_l", "Milo"] }),
    );

    // What Botloft asked the assistant next is not shown as a message.
    act(() =>
      phone.receive({
        t: "item",
        botId: "bot_l",
        item: {
          kind: "bot_message",
          id: "itm_s",
          at: 2,
          from: "Botloft",
          text: "They chose to call you Milo. Greet them.",
          cut: false,
        },
      }),
    );
    await waitFor(() => expect(screen.queryByText("What would you like to call me?")).toBeNull());
    expect(screen.getByText("You chose its name.")).toBeTruthy();
    expect(screen.queryByText(/Greet them/)).toBeNull();
  });
});

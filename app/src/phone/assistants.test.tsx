import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { ChatLine, PhoneCrew } from "../lib/protocol.gen";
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

  test("the main assistant has its own line on top, with its star (spec 49.1)", () => {
    const phone = new FakePhone();
    phone.receive({
      t: "chats",
      first: true,
      bots: [
        line({ botId: "bot_s", name: "Scout", crew: "Ops", crewId: "crw_o", createdAt: 5 }),
        line({ botId: "bot_a", name: "Ana", crew: "Ana", crewId: "crw_a", createdAt: 10 }),
        line({ botId: "bot_l", name: "Leo", crew: "Leo", crewId: "crw_l", createdAt: 20 }),
      ],
    });
    render(<PhoneApp api={phone} />);
    fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
    act(() => {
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
    // The others stay under the assistants.
    const group = screen.getByRole("region", { name: "Assistants" });
    expect(within(group).queryByRole("button", { name: /Leo/ })).toBeNull();

    // With none again, it goes back among them.
    act(() => phone.receive({ t: "assistants.main", botId: null }));
    expect(names()).toEqual(["Ana", "Leo", "Scout"]);
  });
});

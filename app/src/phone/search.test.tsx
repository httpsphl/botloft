// Searching the chats on the phone (spec 28.18): the field at the top of
// Chats, the hits with who wrote them, more of them, why a search did not
// go, and a chat opened at a hit.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ChatLine, PhoneHit, PhoneItem } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { PAGE_CAPS } from "./hello";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);
beforeEach(async () => {
  await new Promise((done) => setTimeout(done, 20));
  history.replaceState(null, "");
});

const line = (botId: string, name: string, crew: string): ChatLine => ({
  botId,
  name,
  color: "#aabbcc",
  crew,
  crewId: `crw_${crew}`,
  state: "idle",
});

const hit = (itemId: string, botId: string, snippet: string, change: Partial<PhoneHit> = {}) =>
  ({ itemId, botId, at: 1_000, snippet, ...change }) satisfies PhoneHit;

const you = (id: string, text: string): PhoneItem => ({ kind: "you", id, at: 1, text, cut: false });

/** A phone on the Chats tab with two crews. */
function chats(setUp?: (phone: FakePhone) => void) {
  const phone = new FakePhone();
  phone.receive({
    t: "chats",
    bots: [line("bot_1", "Scout", "Ops"), line("bot_2", "Writer", "Blog")],
    first: true,
  });
  setUp?.(phone);
  render(<PhoneApp api={phone} />);
  fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
  return phone;
}

const field = () => screen.getByRole("searchbox", { name: "Search the chats" });
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const results = () => screen.getByRole("region", { name: "Results" });
const rows = () =>
  within(results())
    .queryAllByRole("listitem")
    .map((row) => row.textContent);
/** Taps the `n`th hit once the hits are there. */
async function tapHit(n: number) {
  await waitFor(() => expect(rows().length).toBeGreaterThan(n));
  const row = within(results()).getAllByRole("listitem")[n] as HTMLElement;
  fireEvent.click(within(row).getByRole("button"));
}
const searches = (phone: FakePhone) =>
  phone.calls.filter((call) => call.method === "search").map((call) => call.args);

describe("the search on the phone", () => {
  test("finds words in the chats and says who wrote them", async () => {
    const phone = chats((phone) => {
      phone.searches.hits = [
        hit("itm_4", "bot_1", "the \u0002weather\u0003 is fine", { from: "owner" }),
        hit("itm_3", "bot_1", "**Weather** today: \u0002weather\u0003 report"),
        hit("itm_2", "bot_2", "asked about \u0002weather\u0003", {
          from: "bot",
          fromName: "Scout",
          conversationId: "cnv_trip",
          conversationTitle: "Trip plans",
        }),
        hit("itm_1", "bot_2", "a \u0002weather\u0003 routine ran", { from: "system" }),
        // An agent the phone does not list is left out.
        hit("itm_0", "bot_gone", "old \u0002weather\u0003"),
      ];
    });
    expect(screen.getByRole("group", { name: "Crews" })).toBeTruthy();
    type("Weather");
    expect(screen.queryByRole("group", { name: "Crews" })).toBeNull();
    expect(await screen.findByText("the")).toBeTruthy();
    expect(searches(phone)).toEqual([["Weather", undefined]]);
    expect(rows()).toEqual([
      expect.stringMatching(/^Scoutin Ops.*You: the weather is fine$/),
      expect.stringMatching(/^Scoutin Ops.*Scout: Weather today: weather report$/),
      expect.stringMatching(/^WriterTrip plans.*Scout: asked about weather$/),
      expect.stringMatching(/^Writerin Blog.*Botloft: a weather routine ran$/),
    ]);
    const marked = [...results().querySelectorAll("mark")].map((mark) => mark.textContent);
    expect(marked).toEqual(["weather", "weather", "weather", "weather"]);

    fireEvent.click(screen.getByRole("button", { name: "Clear the search" }));
    expect(screen.queryByRole("region", { name: "Results" })).toBeNull();
    expect(screen.getByRole("group", { name: "Crews" })).toBeTruthy();
  });

  test("one letter is too short, and nothing found says so", async () => {
    const phone = chats();
    type("a");
    expect(screen.getByText("Type at least 2 letters")).toBeTruthy();
    type("zz");
    expect(await screen.findByText("Nothing found for “zz”")).toBeTruthy();
    expect(searches(phone)).toEqual([["zz", undefined]]);
  });

  test("brings older hits from the last one shown", async () => {
    const phone = chats((phone) => {
      phone.searches.hits = Array.from({ length: 25 }, (_, n) =>
        hit(`itm_${99 - n}`, "bot_1", `report \u0002${n}\u0003`),
      );
    });
    type("report");
    const more = await screen.findByRole("button", { name: "Show more" });
    expect(rows()).toHaveLength(20);
    fireEvent.click(more);
    await waitFor(() => expect(rows()).toHaveLength(25));
    expect(searches(phone).at(-1)).toEqual(["report", "itm_80"]);
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  test("says why a search did not go", async () => {
    const phone = chats((phone) => {
      phone.searches.answer = { hits: [], more: false, reason: "rate_limited" };
    });
    type("weather");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Too many searches in a row. Wait a minute and try again.",
    );
    phone.searches.answer = undefined;
    phone.sendable = false;
    type("weather report");
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "The computer did not answer. Try again when it is on.",
      ),
    );
  });

  test("a tap opens the chat at the hit, and the hits are there on the way back", async () => {
    const phone = chats((phone) => {
      phone.searches.hits = [hit("itm_7", "bot_1", "the \u0002weather\u0003 is fine")];
    });
    type("weather");
    await tapHit(0);
    await waitFor(() => expect(phone.asked.some((ask) => ask.t === "history")).toBe(true));
    const ask = phone.asked.find((one) => one.t === "history");
    expect(ask).toMatchObject({ t: "history", botId: "bot_1", until: "itm_7" });
    const req = ask?.t === "history" ? ask.req : 0;
    const items = [you("itm_7", "the weather is fine"), you("itm_8", "and after")];
    act(() => phone.receive({ t: "history", req, botId: "bot_1", items, more: true, done: true }));
    const marked = document.querySelector("[data-hit]");
    expect(marked?.textContent).toContain("the weather is fine");
    expect(screen.queryByText(/too far back/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Chats" }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect((field() as HTMLInputElement).value).toBe("weather");
  });

  test("a hit too far back opens the chat at its end and says so", async () => {
    const phone = chats((phone) => {
      phone.searches.hits = [
        hit("itm_1", "bot_2", "an old \u0002note\u0003", { conversationId: "cnv_trip" }),
      ];
    });
    type("note");
    await tapHit(0);
    await waitFor(() => expect(phone.asked.some((ask) => ask.t === "history")).toBe(true));
    const ask = phone.asked.find((one) => one.t === "history");
    expect(ask).toMatchObject({ botId: "bot_2", conversationId: "cnv_trip", until: "itm_1" });
    const req = ask?.t === "history" ? ask.req : 0;
    const items = [you("itm_9", "Newest")];
    act(() =>
      phone.receive({
        t: "history",
        req,
        botId: "bot_2",
        conversationId: "cnv_trip",
        items,
        more: true,
        done: true,
      }),
    );
    expect(screen.getByRole("status").textContent).toBe(
      "That part is too far back to open on the phone. The chat opened at the end.",
    );
    expect(document.querySelector("[data-hit]")).toBeNull();
  });

  test("a computer that does not search has no field", () => {
    chats((phone) => {
      phone.set({
        computerApp: { version: "0.25.0", caps: PAGE_CAPS.filter((cap) => cap !== "search") },
      });
    });
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getByRole("group", { name: "Crews" })).toBeTruthy();
  });
});

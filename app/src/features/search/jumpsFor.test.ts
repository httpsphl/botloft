// The order and the limits of the search's "Go to" list (spec 8.8), on
// plain data: no app, no store.

import { describe, expect, test } from "vitest";
import { type Jump, jumpsFor, MOST, type Places } from "./jumps";

describe("jumpsFor", () => {
  const place = (kind: "bot" | "crew", name: string): Jump =>
    kind === "bot"
      ? { kind, id: `bot_${name}`, name, detail: "Ops" }
      : { kind, id: `crw_${name}`, name, detail: "Crew" };
  const places: Places = {
    bots: ["Zed Scout", "Ascot", "Scout", "Bob"].map((name) => place("bot", name)),
    crews: [place("crew", "Scouts")],
    settings: [
      { kind: "settings", id: "general", name: "General", detail: "Settings" },
      { kind: "settings", id: "security", name: "Pasted keys", detail: "Settings" },
    ],
  };
  const found = (query: string) => jumpsFor(places, query, {}, "Settings").map((jump) => jump.name);

  test("names where a word starts with it come first, agents before crews, then by name", () => {
    expect(found("sco")).toEqual(["Scout", "Zed Scout", "Scouts", "Ascot"]);
  });

  test("nothing matching is nothing", () => {
    expect(found("qq")).toEqual([]);
  });

  test("Settings finds its parts after the rest, in the column's order", () => {
    expect(found("sett")).toEqual(["General", "Pasted keys"]);
  });

  test("only the start of the word Settings, from 3 letters, brings its parts", () => {
    expect(found("se")).toEqual([]);
    expect(found("ttings")).toEqual([]);
    expect(found("set")).toEqual(["General", "Pasted keys"]);
  });

  test("at most a few at once", () => {
    const many: Places = {
      bots: Array.from({ length: 10 }, (_, n) => place("bot", `Agent ${n}`)),
      crews: [],
      settings: [],
    };
    expect(jumpsFor(many, "agent", {}, "Settings")).toHaveLength(MOST);
  });

  test("with nothing typed, the agents seen last, then the rest in the list's order", () => {
    const seen = { bot_Bob: 5, "bot_Zed Scout": 9 };
    expect(jumpsFor(places, " ", seen, "Settings").map((jump) => jump.name)).toEqual([
      "Zed Scout",
      "Bob",
      "Ascot",
      "Scout",
    ]);
  });
});

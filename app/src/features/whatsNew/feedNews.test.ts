import { describe, expect, test } from "vitest";
import { feedLines } from "./feedNews";

const line = (title: string) => ({ title, body: "…" });

describe("the news in the update feed", () => {
  test("come in the owner's language, or in English", () => {
    const news = { en: [line("Engines")], "pt-BR": [line("Motores")] };
    expect(feedLines(news, "pt-BR")).toEqual([line("Motores")]);
    expect(feedLines(news, "es")).toEqual([line("Engines")]);
  });

  test("a feed without them, or with something else there, gives none", () => {
    for (const news of [undefined, null, "text", {}, { en: "text" }]) {
      expect(feedLines(news, "en")).toEqual([]);
    }
    expect(feedLines({ en: [line("Good"), { title: 3 }, null] }, "en")).toEqual([line("Good")]);
  });
});

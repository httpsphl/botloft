// The made-up computer's search (spec 28.18), for the tests and the
// preview: the hits it holds whose snippet has every word, a page at a time.

import type { PhoneHit } from "../lib/protocol.gen";
import { snippetParts } from "../lib/snippet";
import type { Found } from "./searchTalk";

const PAGE = 20;

/** The snippet as plain lowercase text, without the marks around the matches. */
const plain = (snippet: string) =>
  snippetParts(snippet)
    .map((part) => part.text)
    .join("")
    .toLowerCase();

export class FakeSearch {
  /** Every hit the computer could find, newest first. */
  hits: PhoneHit[] = [];
  /** What the next search answers instead, when set. */
  answer: Found | null | undefined;

  constructor(
    private readonly record: (method: string, args: unknown[]) => void,
    private readonly sendable: () => boolean,
  ) {}

  run = async (query: string, before?: string): Promise<Found | null> => {
    this.record("search", [query, before]);
    if (!this.sendable()) {
      return null;
    }
    if (this.answer !== undefined) {
      return this.answer;
    }
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = this.hits.filter((hit) =>
      words.every((word) => plain(hit.snippet).includes(word)),
    );
    const start = before ? found.findIndex((hit) => hit.itemId === before) + 1 : 0;
    const page = found.slice(start, start + PAGE);
    return { hits: page, more: found.length > start + PAGE };
  };
}

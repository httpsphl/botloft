import { describe, expect, test } from "vitest";
import type { Bot, BotId, CrewLink, LinkEnd } from "../../lib/protocol.gen";
import { kindsOf, linksOfCrew, pairsOf, wholeOf } from "./graph";
import { lineEnds, NODE_H, NODE_W, place } from "./layout";

const crew = (crewId: string): LinkEnd => ({ kind: "crew", crewId });
const bot = (botId: string): LinkEnd => ({ kind: "bot", botId });

function link(id: string, from: LinkEnd, to: LinkEnd, kinds: Partial<CrewLink> = {}): CrewLink {
  return {
    id,
    from,
    to,
    talk: true,
    read: false,
    edit: false,
    createdAt: 0,
    ...kinds,
  };
}

const bots = { bot_scout: { crewId: "crw_a" } } as unknown as Record<BotId, Bot>;

describe("the map's lines", () => {
  test("one line per pair of crews, each way apart, an agent counting for its crew", () => {
    const links = [
      link("1", crew("crw_b"), crew("crw_a")),
      link("2", crew("crw_a"), crew("crw_b"), { read: true }),
      link("3", bot("bot_scout"), crew("crw_c")),
      // A crew not on the map, and an agent not known: not drawn.
      link("4", crew("crw_a"), crew("crw_gone")),
      link("5", bot("bot_gone"), crew("crw_b")),
    ];
    const pairs = pairsOf(links, bots, new Set(["crw_a", "crw_b", "crw_c"]));
    expect(pairs.map((pair) => pair.key)).toEqual(["crw_a|crw_b", "crw_a|crw_c"]);
    const [ab, ac] = pairs;
    expect(ab?.ab.map((each) => each.id)).toEqual(["2"]);
    expect(ab?.ba.map((each) => each.id)).toEqual(["1"]);
    expect(wholeOf(ac?.ab ?? [])).toBeUndefined();
    expect(kindsOf([...(ab?.ab ?? []), ...(ab?.ba ?? [])])).toEqual({
      talk: true,
      read: true,
      edit: false,
    });
    const ofA = linksOfCrew(pairs, "crw_a");
    expect(ofA.out.map((each) => each.other)).toEqual(["crw_b", "crw_c"]);
    expect(ofA.in.map((each) => each.other)).toEqual(["crw_b"]);
  });

  test("blocks go around the map, and a line ends outside both blocks", () => {
    for (const count of [1, 2, 3, 8, 15]) {
      const placed = place(count);
      expect(placed.centers).toHaveLength(count);
      for (const { x, y } of placed.centers) {
        expect(x - NODE_W / 2).toBeGreaterThanOrEqual(0);
        expect(x + NODE_W / 2).toBeLessThanOrEqual(placed.width);
        expect(y - NODE_H / 2).toBeGreaterThanOrEqual(0);
        expect(y + NODE_H / 2).toBeLessThanOrEqual(placed.height);
      }
    }
    const [start, end] = lineEnds({ x: 100, y: 100 }, { x: 500, y: 100 });
    expect(start.x).toBeGreaterThan(100 + NODE_W / 2);
    expect(end.x).toBeLessThan(500 - NODE_W / 2);
    expect(start.y).toBe(100);
  });
});

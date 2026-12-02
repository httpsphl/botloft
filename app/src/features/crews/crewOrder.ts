// The order of crews in the sidebar, on the crews page and on the phone
// (spec 15.1): the owner drags them, or moves them from the menu. The daemon
// keeps it, so every app and the phone show the same; a crew not in it (a
// new one) goes last, in the order it was made. Before the daemon kept it,
// each computer kept its own in localStorage: the first app that finds the
// daemon's empty hands its own over.

import type { Crew, CrewId } from "../../lib/protocol.gen";

const LEGACY_KEY = "botloft.crewOrder";

/** The order this computer kept before the daemon did; empty when none. */
export function legacyCrewOrder(): CrewId[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Once the daemon has an order, this computer's old one is not needed. */
export function forgetLegacyCrewOrder(): void {
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Storage off: nothing was kept.
  }
}

/** `crews` (in creation order) arranged by the saved order. */
export function orderedCrews(crews: Crew[], order: readonly CrewId[]): Crew[] {
  const rank = new Map(order.map((id, index) => [id, index]));
  const known = crews.filter((crew) => rank.has(crew.id));
  known.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  return [...known, ...crews.filter((crew) => !rank.has(crew.id))];
}

/** `ids` with `id` taken out and put next to `target` (before it, or after). */
export function moveBeside(
  ids: readonly CrewId[],
  id: CrewId,
  target: CrewId,
  after: boolean,
): CrewId[] {
  if (id === target) {
    return [...ids];
  }
  const rest = ids.filter((other) => other !== id);
  const at = rest.indexOf(target);
  rest.splice(after ? at + 1 : at, 0, id);
  return rest;
}

/** One place up or down; stays put at the ends. */
export function moveBy(ids: readonly CrewId[], id: CrewId, delta: -1 | 1): CrewId[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  const next = [...ids];
  if (from < 0 || to < 0 || to >= next.length) {
    return next;
  }
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

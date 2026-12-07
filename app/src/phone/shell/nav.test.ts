import { afterEach, describe, expect, test, vi } from "vitest";
import { depthOf, Nav } from "./nav";

/** A history that records what the page did, and lands only when told to. */
function fakeHistory() {
  const entries: unknown[] = [null];
  let at = 0;
  const history = {
    get state() {
      return entries[at];
    },
    pushState(state: unknown) {
      entries.splice(at + 1);
      entries.push(state);
      at += 1;
    },
    back: vi.fn(() => {}),
    go: vi.fn((_delta: number) => {}),
    /** The browser goes back `steps` and tells the page where it landed. */
    land(nav: Nav, steps = 1) {
      at -= steps;
      nav.popped(entries[at]);
    },
    get entries() {
      return entries.slice(0, at + 1);
    },
  };
  return history;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the steps back", () => {
  test("each step opened is one history entry that knows how deep it is", () => {
    const history = fakeHistory();
    const nav = new Nav(history);
    nav.open(() => {});
    nav.open(() => {});
    expect(history.entries).toEqual([null, { botloft: 1 }, { botloft: 2 }]);
    expect(depthOf(history.state)).toBe(2);
    expect(depthOf({ other: true })).toBe(0);
  });

  test("the phone's back closes only what is on top", () => {
    const history = fakeHistory();
    const nav = new Nav(history);
    const chat = vi.fn();
    const sheet = vi.fn();
    nav.open(chat);
    nav.open(sheet);
    history.land(nav);
    expect(sheet).toHaveBeenCalledOnce();
    expect(chat).not.toHaveBeenCalled();
    history.land(nav);
    expect(chat).toHaveBeenCalledOnce();
    expect(nav.depth).toBe(0);
  });

  test("closing from the page takes its entry back, with whatever was open above it", () => {
    const history = fakeHistory();
    const nav = new Nav(history);
    const chat = nav.open(() => {});
    nav.closed(chat);
    expect(history.back).toHaveBeenCalledOnce();
    history.land(nav);

    const under = nav.open(() => {});
    const above = vi.fn();
    nav.open(above);
    nav.closed(under);
    expect(above).toHaveBeenCalledOnce();
    expect(history.go).toHaveBeenCalledWith(-2);
    expect(nav.depth).toBe(0);
  });

  test("a step opened while a step back is on its way waits for it to land", () => {
    const history = fakeHistory();
    const nav = new Nav(history);
    const first = vi.fn();
    nav.closed(nav.open(first));
    const second = vi.fn();
    nav.open(second);
    // Not pushed yet: the step back would land past it.
    expect(history.entries).toEqual([null, { botloft: 1 }]);
    history.land(nav);
    expect(second).not.toHaveBeenCalled();
    expect(history.entries).toEqual([null, { botloft: 1 }]);
    expect(first).not.toHaveBeenCalled();
  });

  test("a step back that never lands stops being waited for", () => {
    vi.useFakeTimers();
    const history = fakeHistory();
    const nav = new Nav(history);
    nav.closed(nav.open(() => {}));
    nav.open(() => {});
    vi.advanceTimersByTime(1000);
    expect(depthOf(history.state)).toBe(1);
  });

  test("a page loaded again over old steps goes back to where they start", () => {
    const history = fakeHistory();
    history.pushState({ botloft: 1 });
    history.pushState({ botloft: 2 });
    const nav = new Nav(history);
    nav.start();
    expect(history.go).toHaveBeenCalledWith(-2);
  });
});

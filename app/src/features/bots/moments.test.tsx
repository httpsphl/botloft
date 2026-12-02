import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { BotId, Message, MessageId } from "../../lib/protocol.gen";
import glanceFrames from "../../mascot-glance.css?raw";
import { crewOpened, renderApp } from "../../test/app";
import { APP_OPENED } from "../../ui/motion";
import { FlameAvatar } from "./FlameAvatar";
import { ListAvatar } from "./ListAvatar";
import { ARRIVE_MS, MOMENT_MS } from "./mascotMoments";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const svgOf = (container: HTMLElement) => container.querySelector("svg") as SVGSVGElement;

describe("moments", () => {
  test("wakes when its agent comes back, not when it shows up awake", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<FlameAvatar color="#5ec8ff" mood="idle" />);
    expect(svgOf(container).hasAttribute("data-wake")).toBe(false);

    rerender(<FlameAvatar color="#5ec8ff" mood="sleeping" />);
    expect(svgOf(container).hasAttribute("data-wake")).toBe(false);
    rerender(<FlameAvatar color="#5ec8ff" mood="working" />);
    expect(svgOf(container).hasAttribute("data-wake")).toBe(true);
    act(() => vi.advanceTimersByTime(MOMENT_MS.wake));
    expect(svgOf(container).hasAttribute("data-wake")).toBe(false);
  });

  test("falls asleep once when it has nothing left to do", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<FlameAvatar color="#5ec8ff" mood="working" starting />);
    const sleeping = () => svgOf(container).hasAttribute("data-sleep");
    rerender(<FlameAvatar color="#5ec8ff" mood="idle" />);
    expect(sleeping()).toBe(true);
    act(() => vi.advanceTimersByTime(MOMENT_MS.sleep));
    expect(sleeping()).toBe(false);

    // Paused while it had nothing to do, it was asleep already.
    rerender(<FlameAvatar color="#5ec8ff" mood="sleeping" />);
    expect(sleeping()).toBe(false);
    expect(svgOf(container).hasAttribute("data-wake")).toBe(false);
  });

  test("turned back on, it wakes, then goes back to sleep with nothing to do", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<FlameAvatar color="#5ec8ff" mood="sleeping" />);
    rerender(<FlameAvatar color="#5ec8ff" mood="idle" />);
    expect(svgOf(container).hasAttribute("data-wake")).toBe(true);
    act(() => vi.advanceTimersByTime(MOMENT_MS.wake));
    expect(svgOf(container).hasAttribute("data-wake")).toBe(false);
    expect(svgOf(container).hasAttribute("data-sleep")).toBe(true);
    act(() => vi.advanceTimersByTime(MOMENT_MS.sleep));
    expect(svgOf(container).hasAttribute("data-sleep")).toBe(false);
  });

  test("does not cheer when it only finished starting up", () => {
    const { container, rerender } = render(<FlameAvatar color="#5ec8ff" mood="working" starting />);
    rerender(<FlameAvatar color="#5ec8ff" mood="idle" />);
    expect(svgOf(container).hasAttribute("data-cheer")).toBe(false);

    // Started, then worked: finishing that work is worth a cheer.
    rerender(<FlameAvatar color="#5ec8ff" mood="working" starting />);
    rerender(<FlameAvatar color="#5ec8ff" mood="working" />);
    rerender(<FlameAvatar color="#5ec8ff" mood="idle" />);
    expect(svgOf(container).hasAttribute("data-cheer")).toBe(true);
  });

  test("a new agent that starts up while it pops in does not wake on top of it", () => {
    vi.useFakeTimers();
    vi.setSystemTime(APP_OPENED + 60_000);
    const created = { id: "bot_new" as BotId, color: "#9be564", paused: false };
    const createdAt = APP_OPENED + 59_000;
    const { container, rerender } = render(
      <ListAvatar bot={{ ...created, state: "offline", createdAt }} crewPaused={false} size={32} />,
    );
    rerender(
      <ListAvatar
        bot={{ ...created, state: "launching", createdAt }}
        crewPaused={false}
        size={32}
      />,
    );
    // The sidebar's toy pops in (toy.css) and keeps popping in as it starts.
    const toy = container.querySelector(".toy-bot") as HTMLElement;
    expect(toy.hasAttribute("data-arrive")).toBe(true);
    expect(toy.hasAttribute("data-wake")).toBe(false);
  });

  test("an agent created a moment ago pops in once; an older one does not", () => {
    vi.useFakeTimers();
    vi.setSystemTime(APP_OPENED + 60_000);
    const bot = (createdAt: number) => ({
      id: "bot_new" as BotId,
      color: "#9be564",
      state: "launching" as const,
      paused: false,
      createdAt,
    });
    const fresh = render(
      <ListAvatar bot={bot(APP_OPENED + 59_000)} crewPaused={false} size={32} />,
    );
    const toyOf = (container: HTMLElement) => container.querySelector(".toy-bot") as HTMLElement;
    expect(toyOf(fresh.container).hasAttribute("data-arrive")).toBe(true);
    act(() => vi.advanceTimersByTime(ARRIVE_MS));
    expect(toyOf(fresh.container).hasAttribute("data-arrive")).toBe(false);

    const old = render(<ListAvatar bot={bot(APP_OPENED - 1)} crewPaused={false} size={32} />);
    expect(toyOf(old.container).hasAttribute("data-arrive")).toBe(false);
  });

  test("the glance ends where it started, so less motion shows none of it", () => {
    const end = glanceFrames
      .match(/@keyframes glance \{([\s\S]*?)\n\}/)?.[1]
      ?.split(/100% \{/)
      .at(-1);
    expect(end).toContain("transform: translate(0, 0);");
  });
});

describe("glances", () => {
  test("two agents look at each other when one writes to the other", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Ops");
    const scout = fake.addBot(crew.id, "Scout");
    const writer = fake.addBot(crew.id, "Writer");
    // Scout sits above Writer on screen.
    const rows: Record<string, number> = { [scout.id]: 100, [writer.id]: 200 };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const top = rows[this.getAttribute("data-bot") ?? ""];
      return top === undefined ? new DOMRect(0, 0, 0, 0) : new DOMRect(20, top, 32, 32);
    });
    renderApp(fake);
    await crewOpened("Ops");
    const mascots = (botId: BotId) => [...document.querySelectorAll(`[data-bot="${botId}"]`)];

    const message: Message = {
      id: "msg_glance" as MessageId,
      crewId: crew.id,
      fromKind: "bot",
      fromBotId: scout.id,
      toBotId: writer.id,
      kind: "note",
      body: "",
      taskId: null,
      routineId: null,
      questionId: null,
      attachments: [],
      replyTo: null,
      createdAt: Date.now(),
    };
    act(() => fake.emit({ name: "message.created", params: message }));

    const looking = (botId: BotId) => mascots(botId).find((toy) => toy.hasAttribute("data-glance"));
    await waitFor(() => expect(looking(writer.id)).toBeDefined());
    // Writer looks up at Scout; Scout looks down at Writer (the toys of spec 44).
    expect(looking(writer.id)?.getAttribute("data-glance")).toBe("0 -22");
    expect(looking(scout.id)?.getAttribute("data-glance")).toBe("0 22");
    await waitFor(() => expect(looking(writer.id)).toBeUndefined(), { timeout: 3000 });
  });
});

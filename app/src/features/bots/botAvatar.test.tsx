import { act, cleanup, render, waitFor } from "@testing-library/react";
import { drawBotAvatarFrame } from "bot-avatars";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { Wear } from "../../lib/protocol.gen";
import { DaemonProvider } from "../../store/context";
import { BotAvatar } from "./BotAvatar";
import { BrandMark } from "./BrandMark";
import { BOTLOFT_COLOR, MAKER_COLOR } from "./mascotMood";
import { TASK_MS } from "./steadyDoing";
import { drawHeld } from "./toy/motion/propArt";
import { workOf } from "./toy/toyMoves";

vi.mock("bot-avatars", async (original) => ({
  ...(await original<typeof import("bot-avatars")>()),
  drawBotAvatarFrame: vi.fn(),
}));

vi.mock("./toy/motion/propArt", () => ({ drawHeld: vi.fn() }));
vi.mock("./toy/toyMoves", async (original) => {
  const real = await original<typeof import("./toy/toyMoves")>();
  return { ...real, workOf: vi.fn(real.workOf) };
});

const draws = vi.mocked(drawBotAvatarFrame);
const PHONES: Wear = { hat: "none", glasses: "round", headphones: true };

beforeEach(() => {
  // jsdom draws nothing: a canvas context and Path2D that only take the calls.
  (globalThis as { Path2D?: unknown }).Path2D ??= class {};
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    setTransform: () => {},
  } as unknown as CanvasRenderingContext2D);
  draws.mockClear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const lastConfig = () => draws.mock.calls.at(-1)?.[3];

describe("a bot's mascot", () => {
  test("is the toy of its bot's shape, in its crew's wear, and the chief is the star in the crown", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Studio");
    const writer = fake.addBot(crew.id, "Writer");
    await fake.call("bots.setMascot", { botId: writer.id, shape: "cloud", wear: null });
    await fake.call("crews.setWear", { crewId: crew.id, wear: PHONES });
    render(
      <DaemonProvider api={fake}>
        <BotAvatar color={writer.color} botId={writer.id} mood="awake" size={32} />
      </DaemonProvider>,
    );
    await waitFor(() => expect(lastConfig()?.typeKey).toContain("cloud"));
    expect(lastConfig()?.wear).toMatchObject({ hat: "none", headphones: true });

    const lead = fake.crews.get(crew.id);
    if (lead) lead.leadBotId = writer.id;
    act(() =>
      fake.emit({ name: "crew.changed", params: { ...crew, leadBotId: writer.id, wear: PHONES } }),
    );
    await waitFor(() =>
      expect(lastConfig()?.wear).toMatchObject({ hat: "crown", glasses: "round" }),
    );
    // Leading, it is the star (spec 44.2).
    expect(lastConfig()?.typeKey).toContain("star");
  });

  test("the Maker is its white sparkle, and so is Botloft's own mark, leaning from 48 px", () => {
    const { container, rerender } = render(
      <BotAvatar color={MAKER_COLOR} mood="awake" size={40} />,
    );
    expect(container.querySelector(".toy[data-maker]")).not.toBeNull();
    rerender(<BrandMark size={56} />);
    const mark = container.querySelector<HTMLElement>("[data-brand]");
    expect(mark?.querySelector(".toy[data-maker]")).not.toBeNull();
    expect(mark?.style.transform).toContain("rotate");
    rerender(<BrandMark size={18} />);
    expect(container.querySelector<HTMLElement>("[data-brand]")?.style.transform).toBe("");
    expect(container.querySelector("svg .avatar-fire")).toBeNull();
  });

  test("a mascot that is no bot's is the flame as a toy, crisp at every size", () => {
    for (const size of [18, 56]) {
      render(<BotAvatar color={BOTLOFT_COLOR} mood="awake" size={size} />);
      expect(lastConfig()?.typeKey).toBe("botloft-flame-crisp");
      cleanup();
    }
  });

  test("the white sparkle keeps its velvet, as in the app's icon", () => {
    render(<BotAvatar color={MAKER_COLOR} mood="awake" size={40} />);
    expect(lastConfig()?.typeKey).toMatch(/-velvet$/);
    cleanup();
    render(<BrandMark size={56} />);
    expect(lastConfig()?.typeKey).toMatch(/-velvet$/);
  });

  test("shows what its bot does in a badge by its head, from 24 px", () => {
    const { container, rerender } = render(
      <BotAvatar color="#5ec8ff" mood="working" doing="write" size={32} />,
    );
    expect(container.querySelector(".toy-bot > svg")).not.toBeNull();
    rerender(<BotAvatar color="#5ec8ff" mood="working" doing="write" size={20} />);
    expect(container.querySelector(".toy-bot > svg")).toBeNull();
  });

  test("works at what its bot does, wherever it shows, with or without a badge", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Studio");
    const writer = fake.addBot(crew.id, "Writer");
    fake.setBotState(writer.id, "busy");
    const { container } = render(
      <DaemonProvider api={fake}>
        <BotAvatar botId={writer.id} color={writer.color} mood="working" size={32} />
      </DaemonProvider>,
    );
    // Between tools, it thinks at its laptop.
    await waitFor(() => expect(vi.mocked(workOf)).toHaveBeenLastCalledWith("working", "think"));
    expect(vi.mocked(drawHeld).mock.calls.at(-1)?.[3].prop).toBe("laptop");
    expect(container.querySelector(".toy-bot > svg")).toBeNull();
    // A tool: its body stays with what it was at for the rest of that task's time, then follows.
    // Only the wait is faked: the time the task has been shown for is the real one.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const item = { id: "cht_1", botId: writer.id, body: { kind: "tool", name: "Edit" } };
      const activity = { kind: "tool", tool: "Edit", text: "", at: 1 };
      act(() => {
        fake.emit({ name: "chat.item", params: { item, activity } } as never);
      });
      expect(vi.mocked(workOf)).toHaveBeenLastCalledWith("working", "think");
      act(() => {
        vi.advanceTimersByTime(TASK_MS + 50);
      });
      expect(vi.mocked(workOf)).toHaveBeenLastCalledWith("working", "write");
    } finally {
      vi.useRealTimers();
    }
  });

  test("where nothing says what its bot does, it just works", () => {
    render(<BotAvatar color="#5ec8ff" mood="working" size={32} />);
    expect(vi.mocked(workOf)).toHaveBeenLastCalledWith("working", null);
  });
});

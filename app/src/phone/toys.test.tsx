import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { ChatLine } from "../lib/protocol.gen";
import { ChatLooks } from "./chatLooks";
import { BotDot } from "./parts";

afterEach(cleanup);

const line = (patch: Partial<ChatLine>): ChatLine => ({
  botId: "bot_1",
  name: "Ana",
  color: "#5EC8FF",
  crew: "Studio",
  state: "idle",
  ...patch,
});

const shapeIn = (container: HTMLElement) =>
  container.querySelector(".toy")?.getAttribute("data-shape");

describe("an agent's toy on the phone (spec 44)", () => {
  test("takes the shape and the wear its line in the list brings", () => {
    const lines = [
      line({ shape: "flower" }),
      line({
        botId: "bot_2",
        shape: "star",
        chief: true,
        wear: { hat: "crown", glasses: "none", headphones: false },
      }),
    ];
    const { container } = render(
      <ChatLooks.Provider value={lines}>
        <span data-testid="ana">
          <BotDot botId="bot_1" color="#5EC8FF" />
        </span>
        <span data-testid="chief">
          <BotDot botId="bot_2" color="#FF7A59" />
        </span>
      </ChatLooks.Provider>,
    );
    const [ana, chief] = ["ana", "chief"].map(
      (id) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement,
    );
    expect(shapeIn(ana as HTMLElement)).toBe("flower");
    expect(shapeIn(chief as HTMLElement)).toBe("star");
  });

  test("is the flame in its color before the list comes, or from an older computer", () => {
    const { container } = render(<BotDot botId="bot_9" color="#5EC8FF" />);
    expect(shapeIn(container)).toBe("flame");
    expect(container.querySelector("svg .avatar-fire")).toBeNull();
  });

  test("the Maker is its white sparkle", () => {
    const { container } = render(<BotDot color="#FFFFFF" />);
    expect(container.querySelector(".toy[data-maker]")).not.toBeNull();
  });
});

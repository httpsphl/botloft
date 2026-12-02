import { act, cleanup, render, screen } from "@testing-library/react";
import { Hand } from "lucide-react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { RequestCard } from "./ChatCard";
import { Fresh } from "./motion";
import { EXIT_MS, usePresence } from "./presence";

const proto = HTMLElement.prototype as { getAnimations?: () => Animation[] };

afterEach(() => {
  cleanup();
  delete proto.getAnimations;
  vi.useRealTimers();
});

function Pop({ open }: { open: boolean }) {
  const pop = usePresence(open);
  return pop.shown ? <div role="menu" data-leaving={pop.leaving || undefined} /> : null;
}

describe("leaving, not vanishing", () => {
  test("a menu that closes stays, marked as leaving, for its exit", () => {
    proto.getAnimations = () => [];
    vi.useFakeTimers();
    const { rerender } = render(<Pop open />);
    expect(screen.getByRole("menu").dataset.leaving).toBeUndefined();

    rerender(<Pop open={false} />);
    expect(screen.getByRole("menu").dataset.leaving).toBe("true");
    act(() => {
      vi.advanceTimersByTime(EXIT_MS);
    });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  test("opened again while leaving, it stays and is not leaving any more", () => {
    proto.getAnimations = () => [];
    vi.useFakeTimers();
    const { rerender } = render(<Pop open />);
    rerender(<Pop open={false} />);
    rerender(<Pop open />);
    act(() => {
      vi.advanceTimersByTime(EXIT_MS * 2);
    });
    expect(screen.getByRole("menu").dataset.leaving).toBeUndefined();
  });

  test("where nothing animates, it goes at once", () => {
    const { rerender } = render(<Pop open />);
    rerender(<Pop open={false} />);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("a request's ring", () => {
  const card = () => (
    <RequestCard label="Scout asks" icon={Hand} tone="warn" title="Run a command">
      <p>npm test</p>
    </RequestCard>
  );

  test("pulses on a card that arrived while the owner looked", () => {
    render(<Fresh.Provider value={true}>{card()}</Fresh.Provider>);
    expect(screen.getByRole("region", { name: "Scout asks" }).className).toContain(
      "animate-attention",
    );
  });

  test("stays still on one that was already there, and on the home", () => {
    render(card());
    expect(screen.getByRole("region", { name: "Scout asks" }).className).not.toContain(
      "animate-attention",
    );
  });
});

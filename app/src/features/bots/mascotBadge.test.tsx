// The "!" by the head of an agent that waits (MascotBadge.tsx).

import { cleanup, render } from "@testing-library/react";
import { gsap } from "gsap";
import { StrictMode } from "react";
import { afterEach, expect, test } from "vitest";
import { MascotBadge } from "./MascotBadge";

afterEach(cleanup);

test("the ! is there once it has dropped, also when React runs its effect twice", () => {
  const { container } = render(
    <StrictMode>
      <svg>
        <title>badge</title>
        <MascotBadge doing="ask" />
      </svg>
    </StrictMode>,
  );
  const mark = container.querySelector<SVGGElement>(".avatar-badge > g");
  expect(mark).not.toBeNull();
  for (const tween of gsap.getTweensOf(mark)) {
    tween.progress(1);
  }
  expect(Number(mark?.style.opacity || 1)).toBe(1);
});

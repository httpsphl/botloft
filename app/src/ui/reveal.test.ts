import { afterEach, describe, expect, test } from "vitest";
import { revealAbove } from "./reveal";

afterEach(() => {
  document.body.innerHTML = "";
});

/** A scrolling box at `boxTop` holding a menu whose top is at `menuTop`. */
function setUp(boxTop: number, menuTop: number, zoom = 1) {
  const box = document.createElement("div");
  box.style.overflowY = "auto";
  const menu = document.createElement("div");
  box.append(menu);
  document.body.append(box);
  Object.defineProperty(box, "offsetHeight", { value: 400 });
  box.getBoundingClientRect = () => new DOMRect(0, boxTop, 500, 400 * zoom);
  menu.getBoundingClientRect = () => new DOMRect(0, menuTop, 300, 200);
  box.scrollTop = 300;
  return { box, menu };
}

describe("showing a menu that opens upward in a scrolling box", () => {
  test("scrolls the box up just enough to show the menu's top", () => {
    const { box, menu } = setUp(100, 40);
    revealAbove(menu);
    expect(box.scrollTop).toBe(300 - 60 - 8);
  });

  test("leaves the box alone when the menu already fits", () => {
    const { box, menu } = setUp(100, 150);
    revealAbove(menu);
    expect(box.scrollTop).toBe(300);
  });

  test("counts the page's zoom", () => {
    // On screen everything is 1.25 times its size: 75 px there are 60 here.
    const { box, menu } = setUp(100, 25, 1.25);
    revealAbove(menu);
    expect(box.scrollTop).toBe(300 - 60 - 8);
  });
});

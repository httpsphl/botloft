import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ImageViewer } from "./ImageViewer";

// A room of 1000 × 600 with the picture shown at 800 × 600 in it.
const SIZES = {
  naturalWidth: 1600,
  naturalHeight: 1200,
  offsetWidth: 800,
  offsetHeight: 600,
  clientWidth: 1000,
  clientHeight: 600,
};

beforeEach(() => {
  // Everything is there at once: what moves is for the eye.
  document.documentElement.setAttribute("data-motion", "less");
  for (const [name, value] of Object.entries(SIZES)) {
    const owner = name.startsWith("natural") ? HTMLImageElement : HTMLElement;
    vi.spyOn(owner.prototype, name as never, "get").mockReturnValue(value as never);
  }
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 1000, 600),
  );
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-motion");
  vi.restoreAllMocks();
});

function open() {
  const onClose = vi.fn();
  render(<ImageViewer src="data:image/png;base64,AA==" name="street.png" onClose={onClose} />);
  const picture = screen.getByRole("img", { name: "street.png" });
  const dialog = screen.getByRole("dialog");
  return { onClose, picture, dialog };
}

const finger = (id: number, x: number, y: number) => ({
  pointerId: id,
  pointerType: "touch",
  button: 0,
  clientX: x,
  clientY: y,
});

describe("a picture opened big", () => {
  test("a click goes to that point, and the next one back to the whole picture", async () => {
    const { picture, onClose } = open();
    // 100 right of the middle and 60 above it.
    fireEvent.click(picture, { clientX: 600, clientY: 240 });
    expect(picture.style.transform).toBe("translate(-150.00px, 90.00px) scale(2.5000)");
    expect(screen.getByText("250%")).toBeDefined();
    // The second half of a double click does nothing.
    fireEvent.click(picture, { clientX: 600, clientY: 240 });
    expect(screen.getByText("250%")).toBeDefined();
    await new Promise((resolve) => setTimeout(resolve, 320));
    fireEvent.click(picture, { clientX: 600, clientY: 240 });
    expect(picture.style.transform).toBe("");
    expect(screen.getByText("100%")).toBeDefined();
    expect(onClose).not.toHaveBeenCalled();
  });

  test("the wheel, the buttons and the keys bring it closer, up to an end", () => {
    const { picture, dialog } = open();
    const closer = screen.getByRole("button", { name: "Closer" }) as HTMLButtonElement;
    const farther = screen.getByRole("button", { name: "Farther" }) as HTMLButtonElement;
    expect(farther.disabled).toBe(true);
    fireEvent.wheel(picture, { deltaY: -100, clientX: 500, clientY: 300 });
    expect(screen.getByText("122%")).toBeDefined();
    fireEvent.click(closer);
    expect(screen.getByText("183%")).toBeDefined();
    expect(farther.disabled).toBe(false);
    for (let press = 0; press < 5; press++) {
      fireEvent.keyDown(dialog, { key: "+" });
    }
    expect(screen.getByText("400%")).toBeDefined();
    expect(closer.disabled).toBe(true);
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(picture.style.transform).toBe("translate(-80.00px, 0.00px) scale(4.0000)");
    fireEvent.keyDown(dialog, { key: "0" });
    expect(picture.style.transform).toBe("");
    fireEvent.click(closer);
    fireEvent.click(screen.getByRole("button", { name: "See the whole picture" }));
    expect(picture.style.transform).toBe("");
  });

  test("a drag moves it and is no click; past the edge it comes back", () => {
    const { picture } = open();
    fireEvent.click(picture, { clientX: 500, clientY: 300 });
    fireEvent.pointerDown(picture, { ...finger(1, 500, 300), pointerType: "mouse" });
    fireEvent.pointerMove(picture, { ...finger(1, 540, 320), pointerType: "mouse" });
    expect(picture.style.transform).toBe("translate(40.00px, 20.00px) scale(2.5000)");
    // 500 each way is all there is: the rest is only felt.
    fireEvent.pointerMove(picture, { ...finger(1, 1100, 320), pointerType: "mouse" });
    expect(picture.style.transform).toBe("translate(530.00px, 20.00px) scale(2.5000)");
    fireEvent.pointerUp(picture, { ...finger(1, 1100, 320), pointerType: "mouse" });
    fireEvent.click(picture, { clientX: 1100, clientY: 320 });
    expect(picture.style.transform).toBe("translate(500.00px, 20.00px) scale(2.5000)");
  });

  test("in an app drawn larger, the point clicked and the drag stay under the pointer", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 1250, 750),
    );
    const { picture } = open();
    // The same point as above, a quarter further on the screen.
    fireEvent.click(picture, { clientX: 750, clientY: 300 });
    expect(picture.style.transform).toBe("translate(-150.00px, 90.00px) scale(2.5000)");
    fireEvent.pointerDown(picture, { ...finger(1, 750, 300), pointerType: "mouse" });
    fireEvent.pointerMove(picture, { ...finger(1, 800, 350), pointerType: "mouse" });
    // 50 on the screen are 40 of its own.
    expect(picture.style.transform).toBe("translate(-110.00px, 130.00px) scale(2.5000)");
  });

  test("two fingers bring it closer, one of them beside the picture", () => {
    const { picture, dialog } = open();
    fireEvent.pointerDown(picture, finger(1, 450, 300));
    fireEvent.pointerDown(dialog, finger(2, 550, 300));
    fireEvent.pointerMove(dialog, finger(2, 750, 300));
    // Three times as far apart, and the middle between them moved by 100.
    expect(screen.getByText("300%")).toBeDefined();
    expect(picture.style.transform).toBe("translate(100.00px, 0.00px) scale(3.0000)");
    fireEvent.pointerUp(dialog, finger(2, 750, 300));
    // The finger left goes on from here, without a jump.
    fireEvent.pointerMove(picture, finger(1, 440, 300));
    expect(picture.style.transform).toBe("translate(90.00px, 0.00px) scale(3.0000)");
    fireEvent.pointerUp(picture, finger(1, 440, 300));
  });

  test("a click beside it and Escape close it", () => {
    const { dialog, onClose } = open();
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

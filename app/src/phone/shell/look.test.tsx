import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakePhone } from "../fake";
import { PhoneApp } from "../PhoneApp";
import { PhoneMarkdown } from "../parts";
import { covered, followKeyboard, typesText } from "./keyboard";
import { Skeleton } from "./Skeleton";

afterEach(cleanup);

describe("the keyboard", () => {
  test("covers what is left of the page under the part still in view", () => {
    expect(covered(800, { height: 500, offsetTop: 0 })).toBe(300);
    // The page scrolled up to keep the field in view.
    expect(covered(800, { height: 500, offsetTop: 120 })).toBe(180);
    // Chrome shrank the page itself: nothing is covered.
    expect(covered(500, { height: 500, offsetTop: 0 })).toBe(0);
  });

  test("comes up for fields that take words, not for a box to tick", () => {
    const text = document.createElement("input");
    const box = document.createElement("input");
    box.type = "checkbox";
    const area = document.createElement("textarea");
    expect(typesText(text)).toBe(true);
    expect(typesText(area)).toBe(true);
    expect(typesText(box)).toBe(false);
    expect(typesText(document.createElement("button"))).toBe(false);
  });

  test("marks the page while a field has the focus, so the tabs step aside", () => {
    const stop = followKeyboard();
    render(
      <>
        <input aria-label="Name" />
        <button type="button">Save</button>
      </>,
    );
    const root = document.documentElement;
    fireEvent.focusIn(screen.getByRole("textbox", { name: "Name" }));
    expect(root.dataset.typing).toBe("");
    fireEvent.focusOut(screen.getByRole("textbox", { name: "Name" }), {
      relatedTarget: screen.getByRole("button", { name: "Save" }),
    });
    expect(root.dataset.typing).toBeUndefined();
    stop();
  });
});

describe("while it loads", () => {
  test("gray shapes show, and a screen reader hears what is loading", () => {
    render(<Skeleton label="Loading the agents…" />);
    expect(screen.getByRole("status").textContent).toBe("Loading the agents…");
  });
});

describe("an agent's markdown", () => {
  test("web links open outside the app; other links stay words", () => {
    render(
      <PhoneMarkdown>
        {"See [the docs](https://example.com/a) or [a file](file:///C:/x.txt)."}
      </PhoneMarkdown>,
    );
    const docs = screen.getByRole("link", { name: "the docs" });
    expect(docs.getAttribute("href")).toBe("https://example.com/a");
    expect(docs.getAttribute("target")).toBe("_blank");
    expect(docs.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.queryByRole("link", { name: "a file" })).toBeNull();
    expect(screen.getByText("a file")).toBeTruthy();
  });

  test("a picture is a link to open it, never loaded into the page", () => {
    const { container } = render(
      <PhoneMarkdown>
        {"![A chart](https://example.com/c.png) ![](https://example.com/d.png)"}
      </PhoneMarkdown>,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("link", { name: "A chart" }).getAttribute("href")).toBe(
      "https://example.com/c.png",
    );
    expect(screen.getByRole("link", { name: "Open the picture" })).toBeTruthy();
  });
});

describe("the Botloft on the computer", () => {
  test("More shows its version, and asks to update one older than the handshake", () => {
    const phone = new FakePhone();
    render(<PhoneApp api={phone} start={{ tab: "more" }} />);
    expect(screen.getByText("Botloft 0.25.0 on the computer")).toBeTruthy();
    expect(screen.queryByText(/Update Botloft/)).toBeNull();
    act(() => phone.set({ computerApp: "old" }));
    expect(screen.getByText("Update Botloft on the computer to use everything here.")).toBeTruthy();
    expect(screen.queryByText(/on the computer$/)).toBeNull();
  });
});

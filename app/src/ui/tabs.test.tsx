import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { Tabs } from "./Tabs";

afterEach(cleanup);

const TABS = [
  { id: "a", label: "A" },
  { id: "b", label: "B" },
  { id: "c", label: "C" },
];

function Harness() {
  const [value, setValue] = useState("a");
  return <Tabs label="Pages" tabs={TABS} value={value} onChange={setValue} />;
}

describe("Tabs keyboard", () => {
  test("only the selected tab is a tab stop, and arrows, Home and End move and select", () => {
    render(<Harness />);
    const tab = (name: string) => screen.getByRole("tab", { name });
    expect(tab("A").tabIndex).toBe(0);
    expect(tab("B").tabIndex).toBe(-1);

    fireEvent.keyDown(tab("A"), { key: "ArrowRight" });
    expect(tab("B").getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tab("B"));

    fireEvent.keyDown(tab("B"), { key: "End" });
    expect(tab("C").getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tab("C"), { key: "ArrowRight" });
    expect(tab("A").getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tab("A"), { key: "ArrowLeft" });
    expect(tab("C").getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tab("C"), { key: "Home" });
    expect(tab("A").getAttribute("aria-selected")).toBe("true");
  });
});

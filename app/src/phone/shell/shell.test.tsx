import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { ApprovalCard, ChatLine } from "../../lib/protocol.gen";
import { FakePhone } from "../fake";
import { PhoneApp } from "../PhoneApp";
import { Sheet } from "./Sheet";
import { Stack } from "./Stack";
import { NavProvider, useStep } from "./useStep";

afterEach(cleanup);

const line = (change: Partial<ChatLine> = {}): ChatLine => ({
  botId: "bot_1",
  name: "Scout",
  color: "#aabbcc",
  crew: "Ops",
  state: "idle",
  lastReplyAt: 100,
  last: { kind: "reply", text: "All done", tool: null, at: 100 },
  ...change,
});

const approval = (id: string): ApprovalCard => ({
  approvalId: id,
  bot: { id: "bot_1", name: "Scout", color: "#aabbcc" },
  crew: "Ops",
  createdAt: 1,
  toolName: "Bash",
  summary: "git status",
  text: "git status",
  cut: false,
  atComputer: false,
});

const back = (depth: number) =>
  act(() => {
    window.dispatchEvent(new PopStateEvent("popstate", { state: { botloft: depth } }));
  });

/** A chat-like step, and a sheet the owner opens over it. */
function Steps({ closed }: { closed: string[] }) {
  const [chat, setChat] = useState(true);
  const [sheet, setSheet] = useState(false);
  useStep(chat, () => {
    closed.push("chat");
    setChat(false);
  });
  return (
    <>
      <p>{chat ? "chat open" : "chat closed"}</p>
      <button type="button" onClick={() => setSheet(true)}>
        Open the sheet
      </button>
      {chat && sheet && (
        <Sheet
          title="Pick one"
          onClose={() => {
            closed.push("sheet");
            setSheet(false);
          }}
        >
          inside
        </Sheet>
      )}
    </>
  );
}

describe("the sheet", () => {
  test("the phone's back closes the sheet and leaves what is under it", async () => {
    const closed: string[] = [];
    render(
      <NavProvider>
        <Steps closed={closed} />
      </NavProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open the sheet" }));
    expect(screen.getByRole("dialog", { name: "Pick one" })).toBeTruthy();
    back(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(closed).toEqual(["sheet"]);
    expect(screen.getByText("chat open")).toBeTruthy();
    back(0);
    expect(screen.getByText("chat closed")).toBeTruthy();
    expect(closed).toEqual(["sheet", "chat"]);
  });

  test("goes when dragged down by its top, and stays after a small pull", () => {
    const onClose = vi.fn();
    render(
      <Sheet title="Pick one" onClose={onClose}>
        inside
      </Sheet>,
    );
    const top = screen.getByRole("heading", { name: "Pick one" }).closest("header");
    if (!top) {
      throw new Error("no header");
    }
    fireEvent.pointerDown(top, { clientY: 100, timeStamp: 0 });
    fireEvent.pointerMove(top, { clientY: 130 });
    fireEvent.pointerUp(top, { clientY: 130, timeStamp: 1000 });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(top, { clientY: 100, timeStamp: 0 });
    fireEvent.pointerMove(top, { clientY: 260 });
    fireEvent.pointerUp(top, { clientY: 260, timeStamp: 1000 });
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("stays while what it sends is on its way", () => {
    const onClose = vi.fn();
    render(
      <Sheet title="Pick one" onClose={onClose} busy>
        inside
      </Sheet>,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("the screens", () => {
  test("the tabs stay underneath a chat, hidden, and come back as they were", () => {
    const { rerender } = render(<Stack root={<p>the list</p>} top={null} back={() => {}} />);
    rerender(
      <Stack root={<p>the list</p>} top={{ key: "bot_1", node: <p>a chat</p> }} back={() => {}} />,
    );
    expect(screen.getByText("the list").closest("[hidden]")).not.toBeNull();
    expect(screen.getByText("a chat")).toBeTruthy();
    rerender(<Stack root={<p>the list</p>} top={null} back={() => {}} />);
    expect(screen.getByText("the list").closest("[hidden]")).toBeNull();
  });

  test("on an installed phone the left edge drags the chat away", () => {
    const goBack = vi.fn();
    render(
      <Stack
        root={<p>the list</p>}
        top={{ key: "bot_1", node: <p>a chat</p> }}
        back={goBack}
        edge
      />,
    );
    const strip = document.querySelector(".touch-pan-y");
    if (!strip) {
      throw new Error("no edge");
    }
    Object.defineProperty(window, "innerWidth", { value: 400, configurable: true });
    fireEvent.pointerDown(strip, { clientX: 4, clientY: 300, pointerType: "touch", timeStamp: 0 });
    fireEvent.pointerMove(strip, { clientX: 40, clientY: 302, pointerType: "touch" });
    // Dragged: the list shows under the chat.
    expect(screen.getByText("the list").closest("[hidden]")).toBeNull();
    fireEvent.pointerMove(strip, { clientX: 260, clientY: 302, pointerType: "touch" });
    fireEvent.pointerUp(strip, { clientX: 260, clientY: 302, timeStamp: 2000 });
    expect(goBack).toHaveBeenCalledOnce();
  });

  test("a request that comes while a chat is open says so, and a tap goes to the Home", async () => {
    const phone = new FakePhone();
    phone.receive({ t: "chats", first: true, bots: [line()] });
    render(<PhoneApp api={phone} />);
    fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
    fireEvent.click(screen.getByRole("button", { name: /Scout/ }));
    await waitFor(() => expect(phone.getState().convo).not.toBeNull());
    act(() => phone.add(approval("apr_9")));
    fireEvent.click(await screen.findByRole("button", { name: /Scout needs you/ }));
    await waitFor(() => expect(phone.getState().convo).toBeNull());
    expect(screen.getByRole("tab", { name: /Home/, selected: true })).toBeTruthy();
  });

  test("a request already there when the page opens is not news", async () => {
    const phone = new FakePhone();
    phone.add(approval("apr_1"));
    render(<PhoneApp api={phone} start={{ tab: "chats" }} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText(/needs you/)).toBeNull();
  });

  test("pulling the page down from its top asks for everything again", async () => {
    const phone = new FakePhone();
    render(<PhoneApp api={phone} />);
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    fireEvent.touchStart(window, { touches: [{ clientY: 10 }] });
    fireEvent.touchMove(window, { touches: [{ clientY: 260 }] });
    fireEvent.touchEnd(window, { touches: [] });
    await waitFor(() => expect(phone.calls).toContainEqual({ method: "refresh", args: [] }));
  });
});

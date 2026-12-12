import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Ellipsis } from "lucide-react";
import { type ReactNode, useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Confirm } from "./Confirm";
import { Dialog } from "./Dialog";
import { Menu } from "./Menu";
import { modalOpen } from "./modalStack";

afterEach(cleanup);

/** The keyboard goes back once the closed dialog is out of the page. */
const settle = () => act(() => Promise.resolve());

const focused = () => document.activeElement;

function Opener({ children }: { children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <button type="button">Behind</button>
      {open && children(() => setOpen(false))}
    </>
  );
}

function open(): HTMLElement {
  const button = screen.getByRole("button", { name: "Open" });
  button.focus();
  fireEvent.click(button);
  return button;
}

describe("a dialog takes the keyboard", () => {
  test("its panel takes it when nothing inside asks for it", () => {
    render(
      <Dialog title="Plain" onClose={() => {}}>
        <p>Words only</p>
      </Dialog>,
    );
    expect(focused()).toBe(screen.getByRole("dialog", { name: "Plain" }));
    expect(modalOpen()).toBe(true);
  });

  test("the first control marked for it takes it", () => {
    render(
      <Dialog title="Marked" onClose={() => {}}>
        <button type="button">First</button>
        <button type="button" data-autofocus>
          Marked
        </button>
      </Dialog>,
    );
    expect(focused()).toBe(screen.getByRole("button", { name: "Marked" }));
  });

  test("a field with autoFocus keeps it", () => {
    render(
      <Dialog title="Name" onClose={() => {}}>
        <button type="button" data-autofocus>
          Marked
        </button>
        <input aria-label="Name" autoFocus />
      </Dialog>,
    );
    expect(focused()).toBe(screen.getByRole("textbox", { name: "Name" }));
  });

  test("Tab and Shift+Tab go round inside it", () => {
    render(
      <Opener>
        {(close) => (
          <Dialog title="Round" onClose={close}>
            <input aria-label="Name" />
            <button type="button" disabled>
              Off
            </button>
            <button type="button" tabIndex={-1}>
              Skipped
            </button>
            <button type="button">Save</button>
          </Dialog>
        )}
      </Opener>,
    );
    open();
    const dialog = screen.getByRole("dialog");
    const close = within(dialog).getByRole("button", { name: "Close" });
    const save = within(dialog).getByRole("button", { name: "Save" });
    // From the panel itself, Tab goes to the first control.
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(focused()).toBe(close);
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(focused()).toBe(save);
    fireEvent.keyDown(save, { key: "Tab" });
    expect(focused()).toBe(close);
  });

  test("the keyboard that lands behind it comes back", () => {
    render(
      <Opener>
        {(close) => (
          <Dialog title="Held" onClose={close}>
            <input aria-label="Name" />
          </Dialog>
        )}
      </Opener>,
    );
    open();
    const name = screen.getByRole("textbox", { name: "Name" });
    name.focus();
    screen.getByRole("button", { name: "Behind" }).focus();
    expect(focused()).toBe(name);
  });
});

describe("closing gives the keyboard back", () => {
  test("to what opened it", async () => {
    render(
      <Opener>
        {(close) => (
          <Dialog title="Back" onClose={close}>
            <p>Words</p>
          </Dialog>
        )}
      </Opener>,
    );
    const opener = open();
    expect(focused()).toBe(screen.getByRole("dialog"));
    fireEvent.keyDown(focused() as Element, { key: "Escape" });
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(focused()).toBe(opener);
    expect(modalOpen()).toBe(false);
  });

  test("but not when something else took it meanwhile", async () => {
    function Taker() {
      const [open, setOpen] = useState(true);
      return open ? (
        <Dialog title="Taker" onClose={() => {}}>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              queueMicrotask(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
            }}
          >
            Done
          </button>
        </Dialog>
      ) : null;
    }
    render(
      <>
        <button type="button">Elsewhere</button>
        <Taker />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await settle();
    expect(focused()).toBe(screen.getByRole("button", { name: "Elsewhere" }));
  });

  test("a menu item that opens a dialog returns it to the menu's button", async () => {
    function Menued() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Menu
            label="More"
            icon={Ellipsis}
            items={[{ label: "Rename", onSelect: () => setOpen(true) }]}
          />
          {open && (
            <Dialog title="Rename" onClose={() => setOpen(false)}>
              <p>Words</p>
            </Dialog>
          )}
        </>
      );
    }
    render(<Menued />);
    const more = screen.getByRole("button", { name: "More" });
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    expect(focused()).toBe(screen.getByRole("dialog", { name: "Rename" }));
    fireEvent.keyDown(focused() as Element, { key: "Escape" });
    await settle();
    expect(focused()).toBe(more);
  });
});

describe("Escape closes only what is on top", () => {
  test("two dialogs: the top one closes, and the keyboard goes back into the lower one", async () => {
    const lower = vi.fn();
    function Stacked() {
      const [top, setTop] = useState(false);
      return (
        <Dialog title="Lower" onClose={lower}>
          <button type="button" onClick={() => setTop(true)}>
            Delete
          </button>
          {top && (
            <Dialog title="Upper" onClose={() => setTop(false)}>
              <p>Sure?</p>
            </Dialog>
          )}
        </Dialog>
      );
    }
    render(<Stacked />);
    const remove = screen.getByRole("button", { name: "Delete" });
    remove.focus();
    fireEvent.click(remove);
    expect(focused()).toBe(screen.getByRole("dialog", { name: "Upper" }));
    fireEvent.keyDown(focused() as Element, { key: "Escape" });
    await settle();
    expect(screen.queryByRole("dialog", { name: "Upper" })).toBeNull();
    expect(lower).not.toHaveBeenCalled();
    expect(focused()).toBe(remove);
    fireEvent.keyDown(remove, { key: "Escape" });
    expect(lower).toHaveBeenCalledTimes(1);
  });

  test("a menu open inside a dialog closes first, alone", () => {
    const onClose = vi.fn();
    render(
      <Dialog title="With a menu" onClose={onClose}>
        <Menu label="More" icon={Ellipsis} items={[{ label: "Rename", onSelect: () => {} }]} />
      </Dialog>,
    );
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("a confirmation", () => {
  test("starts on Cancel", () => {
    render(
      <Confirm
        title="Delete Scout?"
        confirmLabel="Delete"
        onConfirm={async () => {}}
        onClose={() => {}}
      >
        Gone for good.
      </Confirm>,
    );
    expect(focused()).toBe(screen.getByRole("button", { name: "Cancel" }));
  });

  test("that fails stays open, says so, and can be tried again", async () => {
    const onConfirm = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error("disk full"))
      .mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    render(
      <Confirm title="Delete Scout?" confirmLabel="Delete" onConfirm={onConfirm} onClose={onClose}>
        Gone for good.
      </Confirm>,
    );
    const remove = screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement;
    fireEvent.click(remove);
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("That did not work")).toBeDefined();
    expect(within(alert).getByText("disk full")).toBeDefined();
    expect(onClose).not.toHaveBeenCalled();
    expect(remove.disabled).toBe(false);

    fireEvent.click(remove);
    await settle();
    expect(onConfirm).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

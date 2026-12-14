// Settings > Disk space: the cleaning's states, one thing at a time, and the
// focus and the announcement after it.

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { setFakeStorage, setFakeStoragePart } from "../../lib/fakeStorage";
import { broken } from "../../test/loads";
import { GB, MB, parts, show } from "./storageKit";

afterEach(cleanup);

describe("disk space, cleaning", () => {
  test("says nothing about the disk when it cannot be read", async () => {
    const fake = new FakeBotloft();
    setFakeStorage(fake, { disk: null });
    show(fake);
    await parts();
    expect(screen.getByText(/^Botloft takes /)).toBeDefined();
    expect(screen.queryByText(/Free on the disk/)).toBeNull();
  });

  test("says how many browsers were not fully cleared, for one and for many", async () => {
    for (const [open, line] of [
      [1, "1 browser was not fully cleared: it was in use or a file could not be removed."],
      [2, "2 browsers were not fully cleared: they were in use or a file could not be removed."],
    ] as const) {
      const fake = new FakeBotloft();
      setFakeStoragePart(fake, "browsers", 9 * GB, 5 * GB);
      setFakeStorage(fake, { openBrowsers: open });
      show(fake);
      const list = await parts();
      fireEvent.click(within(list).getByRole("button", { name: "Clear temporary files" }));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Clear temporary files" }));
      expect(await screen.findByText(new RegExp(line.replace(".", "\\.")))).toBeDefined();
      cleanup();
    }
  });

  test("a cleaning updates the total, and the line goes when a new measurement arrives", async () => {
    const fake = new FakeBotloft();
    setFakeStoragePart(fake, "browsers", 9 * GB, 5 * GB);
    setFakeStoragePart(fake, "folders", 1 * GB);
    setFakeStoragePart(fake, "database", 0);
    setFakeStoragePart(fake, "copies", 0);
    setFakeStoragePart(fake, "other", 0);
    show(fake);
    const list = await parts();
    expect(screen.getByText("Botloft takes 10.0 GB.")).toBeDefined();
    fireEvent.click(within(list).getByRole("button", { name: "Clear temporary files" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear temporary files" }));

    const line = await screen.findByText("Freed 5.0 GB.");
    expect(screen.getByText("Botloft takes 5.0 GB.")).toBeDefined();
    // Announced: a status region that was already on the page.
    expect(line.getAttribute("role")).toBe("status");
    fireEvent.click(screen.getByRole("button", { name: "Measure again" }));
    await waitFor(() => expect(screen.queryByText("Freed 5.0 GB.")).toBeNull());
  });

  test("the keyboard goes to the freed line when the button that opened the dialog is gone", async () => {
    const fake = new FakeBotloft();
    setFakeStoragePart(fake, "database", 88 * MB, 36 * MB);
    show(fake);
    const list = await parts();
    const opener = within(list).getByRole("button", { name: "Tidy up" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Tidy up" });
    // Nothing is deleted, so it is not the red button.
    expect(confirm.className).not.toContain("danger");
    fireEvent.click(confirm);
    const line = await screen.findByText("Freed 36 MB.");
    await waitFor(() => expect(document.activeElement).toBe(line));
  });

  test("a cleaning that fails keeps the dialog open and says so in plain words", async () => {
    const fake = new FakeBotloft();
    setFakeStoragePart(fake, "database", 88 * MB, 36 * MB);
    show(fake);
    const list = await parts();
    fake.failNext("storage.clean", broken());
    fireEvent.click(within(list).getByRole("button", { name: "Tidy up" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Tidy up" }));
    expect(
      await within(dialog).findByText("Could not finish now. Try again in a moment."),
    ).toBeDefined();
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(screen.queryByText(/^Freed /)).toBeNull();
    // The numbers stay, and trying again works.
    expect(within(list).getByText("88 MB")).toBeDefined();
    fireEvent.click(within(dialog).getByRole("button", { name: "Tidy up" }));
    expect(await screen.findByText("Freed 36 MB.")).toBeDefined();
  });

  test("a failed second measurement keeps the numbers on screen", async () => {
    const { fake } = show();
    const list = await parts();
    const before = list.textContent;
    fake.failNext("storage.usage", broken());
    fireEvent.click(screen.getByRole("button", { name: "Measure again" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Could not measure the space Botloft takes")).toBeDefined();
    expect(list.textContent).toBe(before);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Measure again" }).hasAttribute("disabled")).toBe(
        false,
      ),
    );
    // Try again measures once, however many times it is clicked.
    const reads = () => fake.calls.filter((call) => call.method === "storage.usage").length;
    const count = reads();
    const retry = within(alert).getByRole("button", { name: "Try again" });
    fireEvent.click(retry);
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(reads()).toBe(count + 1);
  });

  test("no cleaning starts while a measurement runs, and none is overtaken by it", async () => {
    const fake = new FakeBotloft();
    const real = fake.call.bind(fake);
    let release = () => {};
    fake.call = ((method: string, ...rest: unknown[]) => {
      const params = rest[0] as { fresh?: boolean } | undefined;
      if (method === "storage.usage" && params?.fresh === true) {
        return new Promise((resolve) => {
          release = () =>
            resolve((real as (...args: unknown[]) => Promise<never>)(method, ...rest));
        });
      }
      return (real as (...args: unknown[]) => Promise<never>)(method, ...rest);
    }) as typeof fake.call;
    show(fake);
    const list = await parts();

    fireEvent.click(screen.getByRole("button", { name: "Measure again" }));
    expect(
      within(list).getByRole("button", { name: "Clear temporary files" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(within(list).getByRole("button", { name: "Tidy up" }).hasAttribute("disabled")).toBe(
      true,
    );
    release();
    await waitFor(() =>
      expect(
        within(list)
          .getByRole("button", { name: "Clear temporary files" })
          .hasAttribute("disabled"),
      ).toBe(false),
    );
  });

  test("Measure again keeps the keyboard and says it is measuring while it runs", async () => {
    const fake = new FakeBotloft();
    const real = fake.call.bind(fake);
    let release = () => {};
    fake.call = ((method: string, ...rest: unknown[]) => {
      const params = rest[0] as { fresh?: boolean } | undefined;
      if (method === "storage.usage" && params?.fresh === true) {
        return new Promise((resolve) => {
          release = () =>
            resolve((real as (...args: unknown[]) => Promise<never>)(method, ...rest));
        });
      }
      return (real as (...args: unknown[]) => Promise<never>)(method, ...rest);
    }) as typeof fake.call;
    show(fake);
    await parts();
    const button = screen.getByRole("button", { name: "Measure again" });
    button.focus();
    fireEvent.click(button);

    const status = await screen.findByRole("status");
    await waitFor(() => expect(status.textContent).toBe("Measuring…"));
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(button);
    // A click meanwhile is ignored: one measurement at a time.
    fireEvent.click(button);
    const fresh = () =>
      fake.calls.filter(
        (call) =>
          call.method === "storage.usage" &&
          (call.params as { fresh?: boolean } | undefined)?.fresh === true,
      ).length;
    release();
    await waitFor(() => expect(button.getAttribute("aria-disabled")).toBeNull());
    expect(status.textContent).toBe("");
    expect(button.textContent).toBe("Measure again");
    expect(document.activeElement).toBe(button);
    expect(fresh()).toBe(1);
  });

  test("Measure again waits while a cleaning runs", async () => {
    const fake = new FakeBotloft();
    const real = fake.call.bind(fake);
    let release = () => {};
    fake.call = ((method: string, ...rest: unknown[]) => {
      if (method === "storage.clean") {
        return new Promise((resolve) => {
          release = () =>
            resolve((real as (...args: unknown[]) => Promise<never>)(method, ...rest));
        });
      }
      return (real as (...args: unknown[]) => Promise<never>)(method, ...rest);
    }) as typeof fake.call;
    show(fake);
    const list = await parts();
    fireEvent.click(within(list).getByRole("button", { name: "Tidy up" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Tidy up" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Measure again" }).hasAttribute("disabled")).toBe(
        true,
      ),
    );
    release();
    expect(await screen.findByText(/^Freed /)).toBeDefined();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Measure again" }).hasAttribute("disabled")).toBe(
        false,
      ),
    );
  });
});

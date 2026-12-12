// The live desktop panel when its watch fails (spec 15.3): the failure is
// said with "Try again"; a Botloft without a desktop, or a server, keeps the
// quiet idle panel. The watch is released on close and starts once per try.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { ClientErrorCode } from "../../lib/rpcTypes";
import { crewOpened, openBot, renderApp } from "../../test/app";
import { broken, unknownMethod } from "../../test/loads";

afterEach(cleanup);

async function openScout() {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  fake.chat.tool(scout.id, "mcp__botloft__desktop_look", {
    summary: "To read the list",
    status: "done",
  });
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("list", { name: "Messages" });
  return fake;
}

const calls = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((call) => call.method === method).length;
const open = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "Watch on the desktop panel: Read a window" }),
  );
const panel = () => screen.getByRole("complementary", { name: "Scout's desktop" });

describe("the desktop panel when the watch fails", () => {
  test("says so, and Try again watches again, once", async () => {
    const fake = await openScout();
    fake.failNext("desktop.watch", broken());
    open();
    const alert = await within(panel()).findByRole("alert");
    expect(alert.textContent).toContain("Could not load what the desktop shows");
    expect(alert.querySelector("details")?.textContent).toContain("disk full");
    expect(calls(fake, "desktop.watch")).toBe(1);

    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await within(panel()).findByText("Scout has not used your desktop yet")).toBeDefined();
    expect(within(panel()).queryByRole("alert")).toBeNull();
    expect(calls(fake, "desktop.watch")).toBe(2);
    // The first try's watch was let go before the second began.
    expect(calls(fake, "desktop.unwatch")).toBe(1);
    expect(fake.desktop.watching).not.toBeNull();

    fireEvent.click(within(panel()).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(fake.desktop.watching).toBeNull());
    expect(calls(fake, "desktop.watch")).toBe(2);
    expect(calls(fake, "desktop.unwatch")).toBe(2);
  });

  test("a Botloft without a desktop, or a server, keeps the quiet idle panel", async () => {
    for (const refusal of [
      unknownMethod("desktop.watch"),
      new RpcError(RpcErrorCode.onAServer, "a server has no desktop"),
    ]) {
      const fake = await openScout();
      fake.failNext("desktop.watch", refusal);
      open();
      expect(await within(panel()).findByText("Scout has not used your desktop yet")).toBeDefined();
      expect(within(panel()).queryByRole("alert")).toBeNull();
      cleanup();
    }
  });

  test("a watch the lost connection cut is not a failure: it starts again when it opens", async () => {
    const fake = await openScout();
    fake.failNext("desktop.watch", new RpcError(ClientErrorCode.connectionLost, "lost"));
    open();
    await waitFor(() => expect(calls(fake, "desktop.watch")).toBe(1));
    expect(within(panel()).queryByRole("alert")).toBeNull();

    act(() => fake.setConnection({ kind: "waiting", retryAt: 0 }));
    act(() => fake.setConnection({ kind: "open", daemonVersion: "0.1.0" }));
    // The workspace reads anew meanwhile: the panel comes back with it.
    await waitFor(() => expect(calls(fake, "desktop.watch")).toBe(2));
    expect(await within(panel()).findByText("Scout has not used your desktop yet")).toBeDefined();
    expect(within(panel()).queryByRole("alert")).toBeNull();
  });

  test("watches again, once, when the connection comes back", async () => {
    const fake = await openScout();
    open();
    await within(panel()).findByText("Scout has not used your desktop yet");
    expect(calls(fake, "desktop.watch")).toBe(1);

    act(() => fake.setConnection({ kind: "waiting", retryAt: 0 }));
    act(() => fake.setConnection({ kind: "open", daemonVersion: "0.1.0" }));
    await waitFor(() => expect(calls(fake, "desktop.watch")).toBe(2));
    expect(await within(panel()).findByText("Scout has not used your desktop yet")).toBeDefined();
    expect(calls(fake, "desktop.watch")).toBe(2);
  });

  test("what changed while the connection was away shows once it is back", async () => {
    const fake = await openScout();
    const [scout] = [...fake.bots.values()];
    if (!scout) throw new Error("no Scout");
    open();
    act(() => {
      fake.desktop.use(scout.id, { id: 1, title: "Old list - Notepad", app: "Notepad" });
      fake.desktop.paint(scout.id, "OLD");
    });
    expect(await within(panel()).findByText("Old list - Notepad")).toBeDefined();

    act(() => fake.setConnection({ kind: "waiting", retryAt: 0 }));
    // Lost on the way: nobody hears these.
    fake.desktop.use(scout.id, { id: 2, title: "New sheet - Excel", app: "Excel" });
    fake.desktop.paint(scout.id, "NEW");
    act(() => fake.setConnection({ kind: "open", daemonVersion: "0.1.0" }));
    // The workspace reads anew meanwhile: the panel comes back with it.
    await waitFor(() => expect(within(panel()).getByText("New sheet - Excel")).toBeDefined());
    const picture = within(panel()).getByRole("img", { name: "New sheet - Excel" });
    expect(picture.getAttribute("src")).toBe("data:image/jpeg;base64,NEW");
  });
});

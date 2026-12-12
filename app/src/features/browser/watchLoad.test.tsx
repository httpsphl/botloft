// The live browser panel when its watch fails (spec 15.3): the failure is
// said with "Try again"; a Botloft without the watch keeps the quiet panel,
// and a watch the lost connection cut just starts again.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcError } from "../../lib/rpc";
import { ClientErrorCode } from "../../lib/rpcTypes";
import { crewOpened, openBot, renderApp } from "../../test/app";
import { broken, unknownMethod } from "../../test/loads";

afterEach(cleanup);

/** A crew "Ops" with @scout, idle, and its chat open. */
async function openScout() {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("list", { name: "Messages" });
  return { fake, scout };
}

const toggle = () => screen.getByRole("button", { name: /Show browser|Hide browser/ });
const panel = () => screen.getByRole("complementary", { name: "Scout's browser" });
const watches = (fake: FakeBotloft) =>
  fake.calls.filter((call) => call.method === "browser.watch").length;

describe("the browser panel when the watch fails", () => {
  test("says so, and Try again watches again", async () => {
    const { fake, scout } = await openScout();
    fake.failNext("browser.watch", broken());
    fireEvent.click(toggle());
    const alert = await within(panel()).findByRole("alert");
    expect(alert.textContent).toContain("Could not load what the browser shows");
    expect(alert.querySelector("details")?.textContent).toContain("disk full");
    expect(fake.browser.watching).toBeNull();

    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fake.browser.watching).toBe(scout.id));
    expect(within(panel()).queryByRole("alert")).toBeNull();
    expect(watches(fake)).toBe(2);
  });

  test("a Botloft without a browser watch keeps the quiet panel", async () => {
    const { fake } = await openScout();
    fake.failNext("browser.watch", unknownMethod("browser.watch"));
    fireEvent.click(toggle());
    expect(await within(panel()).findByText("Scout hasn't opened the browser yet")).toBeDefined();
    expect(within(panel()).queryByRole("alert")).toBeNull();
  });

  test("a watch the lost connection cut is not a failure: it starts again when it opens", async () => {
    const { fake, scout } = await openScout();
    fake.failNext("browser.watch", new RpcError(ClientErrorCode.connectionLost, "lost"));
    fireEvent.click(toggle());
    await waitFor(() => expect(watches(fake)).toBe(1));
    expect(within(panel()).queryByRole("alert")).toBeNull();

    act(() => fake.setConnection({ kind: "waiting", retryAt: 0 }));
    act(() => fake.setConnection({ kind: "open", daemonVersion: "0.1.0" }));
    await waitFor(() => expect(fake.browser.watching).toBe(scout.id));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("the page as it is once the connection is back, not as it was before it went", async () => {
    const { fake, scout } = await openScout();
    fake.browser.open(scout.id, "https://example.com/signin", "Sign in");
    fireEvent.click(toggle());
    await waitFor(() => expect(fake.browser.watching).toBe(scout.id));
    act(() => {
      fake.browser.frame(scout.id, "OLD");
    });
    const image = () =>
      within(panel()).getByRole("figure", { name: "What Scout sees" }).querySelector("img");
    expect(image()?.getAttribute("src")).toBe("data:image/jpeg;base64,OLD");

    act(() => fake.setConnection({ kind: "waiting", retryAt: 0 }));
    // Lost on the way: nobody hears it.
    fake.browser.frame(scout.id, "NEW");
    act(() => fake.setConnection({ kind: "open", daemonVersion: "0.1.0" }));
    await waitFor(() => expect(image()?.getAttribute("src")).toBe("data:image/jpeg;base64,NEW"));
  });
});

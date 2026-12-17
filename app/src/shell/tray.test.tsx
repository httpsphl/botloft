import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../lib/fake";
import { FakeHost } from "../lib/fakeHost";
import { crewOpened, renderApp } from "../test/app";
import { prefs, resetPrefs } from "./prefs";
import { trayShown } from "./tray";

afterEach(() => {
  cleanup();
  resetPrefs();
});

function crews() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const docs = fake.addCrew("Docs");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  return { fake, ops, docs, scout };
}

const view = (host: FakeHost) => host.tray?.view;

describe("the icon near the clock", () => {
  test("says what the agents are doing, with a dot when something waits", async () => {
    const { fake, scout } = crews();
    const { host } = renderApp(fake);
    await crewOpened("Ops");
    await waitFor(() => expect(view(host)?.status).toBe("No agent working"));
    expect(view(host)).toMatchObject({
      tooltip: "Botloft: No agent working",
      attention: false,
      open: "Open Botloft",
      pause: "Pause every crew",
      quit: "Quit Botloft",
    });
    act(() => fake.setBotState(scout.id, "busy"));
    expect(view(host)?.status).toBe("1 agent working");
    act(() => fake.setBotState(scout.id, "needs_approval"));
    expect(view(host)).toMatchObject({ status: "Scout needs you", attention: true });
  });

  test("opens the window, pauses and resumes every crew, and quits", async () => {
    const { fake, ops, docs } = crews();
    const { host } = renderApp(fake);
    await crewOpened("Ops");
    await waitFor(() => expect(host.tray).not.toBeNull());

    await act(() => host.requestClose());
    expect(host.hidden).toBe(true);
    expect(host.closed).toBe(false);
    act(() => host.tray?.actions.open());
    expect(host.hidden).toBe(false);

    await act(async () => host.tray?.actions.pause());
    await waitFor(() => expect(view(host)?.pause).toBe("Resume every crew"));
    expect([fake.crew(ops.id).paused, fake.crew(docs.id).paused]).toEqual([true, true]);
    await act(async () => host.tray?.actions.pause());
    await waitFor(() => expect(view(host)?.pause).toBe("Pause every crew"));
    expect([fake.crew(ops.id).paused, fake.crew(docs.id).paused]).toEqual([false, false]);

    act(() => host.tray?.actions.quit());
    expect(host.closed).toBe(true);
    expect(host.stops).toBe(0);
  });

  test("is not there when the owner turns it off, and closing then closes Botloft", async () => {
    const { fake } = crews();
    const { host } = renderApp(fake);
    await crewOpened("Ops");
    await waitFor(() => expect(host.tray).not.toBeNull());
    act(() => prefs.tray.set(false));
    expect(host.tray).toBeNull();
    await act(() => host.requestClose());
    expect(host.closed).toBe(true);
    expect(host.stops).toBe(0);
  });

  test("taken away while it was still being put up, it does not count as there", async () => {
    const { fake, scout } = crews();
    const { host } = renderApp(fake);
    await crewOpened("Ops");
    await waitFor(() => expect(trayShown()).toBe(true));

    // The line changes, and the window's content goes before the icon is up.
    let put = () => {};
    const putting = vi.spyOn(host, "showTray").mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          put = resolve;
        }),
    );
    act(() => fake.setBotState(scout.id, "busy"));
    expect(putting).toHaveBeenCalledTimes(1);
    cleanup();
    await act(async () => put());
    // Closing the window now must not hide it behind an icon that is not there.
    expect(trayShown()).toBe(false);
  });
});

describe("opening at sign-in", () => {
  test("follows starting with Windows, the icon and the window choice", async () => {
    const { fake } = crews();
    const { host } = renderApp(fake);
    await crewOpened("Ops");
    await waitFor(() => expect(host.openAtSignIn).toBe(true));
    act(() => prefs.tray.set(false));
    expect(host.openAtSignIn).toBe(false);
    act(() => prefs.openAtSignIn.set(true));
    expect(host.openAtSignIn).toBe(true);
  });

  test("does not open the app when the agents do not start with Windows", async () => {
    const { fake } = crews();
    fake.settings = { ...fake.settings, startWithWindows: false };
    const { host } = renderApp(fake);
    await crewOpened("Ops");
    await waitFor(() => expect(host.openAtSignIn).toBe(false));
  });

  test("leaves the window hidden near the clock, unless the owner wants it", async () => {
    const { fake } = crews();
    const host = new FakeHost();
    host.openedWindow = "signIn";
    host.hidden = true;
    renderApp(fake, host);
    await crewOpened("Ops");
    await waitFor(() => expect(host.tray).not.toBeNull());
    expect(host.hidden).toBe(true);
    cleanup();

    prefs.openAtSignIn.set(true);
    const again = new FakeHost();
    again.openedWindow = "signIn";
    again.hidden = true;
    renderApp(crews().fake, again);
    await waitFor(() => expect(again.hidden).toBe(false));
  });

  test("leaves a window that opened again hidden, even if the owner wants one at sign-in", async () => {
    prefs.openAtSignIn.set(true);
    const { fake } = crews();
    const host = new FakeHost();
    host.openedWindow = "hidden";
    host.hidden = true;
    renderApp(fake, host);
    await crewOpened("Ops");
    await waitFor(() => expect(host.tray).not.toBeNull());
    expect(host.hidden).toBe(true);
  });

  test("shows the window when Botloft cannot start", async () => {
    const host = new FakeHost();
    host.openedWindow = "signIn";
    host.hidden = true;
    host.status = { state: "stopped", port: 45710, home: "C:\\data" };
    host.afterInstall = new Error("no way");
    renderApp(new FakeBotloft(), host);
    await screen.findByRole("alert");
    expect(host.hidden).toBe(false);
  });
});

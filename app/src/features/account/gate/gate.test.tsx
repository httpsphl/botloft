import {
  act,
  cleanup,
  configure,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../../lib/fake";
import {
  addFakeCloudCopy,
  finishFakeGoogle,
  openFakeCloudLink,
  setFakeCloudKey,
  signOutFakeCloud,
} from "../../../lib/fakeCloud";
import { FakeHost } from "../../../lib/fakeHost";
import { RpcErrorCode } from "../../../lib/protocol.gen";
import { RpcError } from "../../../lib/rpc";
import { crewOpened, renderApp } from "../../../test/app";

afterEach(cleanup);

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

const calls = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((call) => call.method === method);

/** A Botloft with no account, on a computer with `agents` or none. */
async function atTheGate(agents: boolean) {
  const fake = new FakeBotloft();
  if (agents) fake.addBot(fake.addCrew("Ops").id, "Scout");
  signOutFakeCloud(fake);
  const host = new FakeHost();
  renderApp(fake, host);
  const gate = await screen.findByRole("region", { name: "Sign in to Botloft" });
  return { fake, host, gate };
}

/**
 * At the gate with the main assistant Botloft makes at its first start; the
 * owner already `talked` to it or not, with a crew too or not.
 */
async function atTheGateWithMain({ talked, crew }: { talked: boolean; crew: boolean }) {
  const fake = new FakeBotloft();
  if (crew) fake.addCrew("Ops");
  const juno = await fake.call("bots.create", { name: "Juno", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: juno.id });
  if (talked) await fake.call("messages.send", { botId: juno.id, body: "Hello" });
  signOutFakeCloud(fake);
  const host = new FakeHost();
  renderApp(fake, host);
  const gate = await screen.findByRole("region", { name: "Sign in to Botloft" });
  return { fake, host, gate };
}

async function withGoogle(fake: FakeBotloft, gate: HTMLElement) {
  fireEvent.click(within(gate).getByRole("button", { name: "Continue with Google" }));
  await within(gate).findByText(/Finish signing in on Google's page/);
  act(() => finishFakeGoogle(fake));
}

describe("the window the gate opens in", () => {
  const opened = async (as: FakeHost["openedWindow"]) => {
    const fake = new FakeBotloft();
    signOutFakeCloud(fake);
    const host = new FakeHost();
    host.openedWindow = as;
    host.hidden = true;
    renderApp(fake, host);
    // Hidden from the eye, not from the test.
    await screen.findByRole("region", { name: "Sign in to Botloft" });
    return host;
  };

  test("shows when Windows opened it hidden: the owner must see the gate", async () => {
    const host = await opened("signIn");
    await waitFor(() => expect(host.hidden).toBe(false));
  });

  test.each(["hidden", "behind"] as const)(
    "stays as it was when it opened again %s",
    async (as) => {
      const host = await opened(as);
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(host.hidden).toBe(true);
    },
  );
});

describe("the agents come back after signing in", () => {
  test("on a computer with no agents, the account's newest copy comes back by itself", async () => {
    const { fake, host, gate } = await atTheGate(false);
    addFakeCloudCopy(fake, { old: true });
    const newest = addFakeCloudCopy(fake);
    await withGoogle(fake, gate);
    expect(await screen.findByText("Bringing your agents…")).toBeDefined();
    await waitFor(() => expect(host.installs).toContain("restart"));
    expect(calls(fake, "cloud.download").at(-1)?.params).toEqual({ id: newest.id });
    expect(calls(fake, "backup.stage").at(-1)?.params).toEqual({
      path: expect.stringContaining("cloud-download"),
    });
    expect(calls(fake, "backup.confirm")).toHaveLength(1);
  });

  test("the main assistant Botloft made, still unused, does not count as agents", async () => {
    const { fake, host, gate } = await atTheGateWithMain({ talked: false, crew: false });
    const newest = addFakeCloudCopy(fake);
    await withGoogle(fake, gate);
    expect(await screen.findByText("Bringing your agents…")).toBeDefined();
    expect(
      screen.queryByRole("region", { name: "Your account has agents from another computer" }),
    ).toBeNull();
    await waitFor(() => expect(host.installs).toContain("restart"));
    expect(calls(fake, "cloud.download").at(-1)?.params).toEqual({ id: newest.id });
    expect(calls(fake, "backup.confirm")).toHaveLength(1);
  });

  test("a main assistant the owner already talked to counts: the owner chooses", async () => {
    const { fake, host, gate } = await atTheGateWithMain({ talked: true, crew: false });
    addFakeCloudCopy(fake);
    await withGoogle(fake, gate);
    expect(
      await screen.findByRole("region", { name: "Your account has agents from another computer" }),
    ).toBeDefined();
    expect(calls(fake, "backup.stage")).toHaveLength(0);
    expect(host.installs).not.toContain("restart");
  });

  test("with a crew beside the unused main assistant, the owner chooses", async () => {
    const { fake, host, gate } = await atTheGateWithMain({ talked: false, crew: true });
    addFakeCloudCopy(fake);
    await withGoogle(fake, gate);
    expect(
      await screen.findByRole("region", { name: "Your account has agents from another computer" }),
    ).toBeDefined();
    expect(calls(fake, "backup.stage")).toHaveLength(0);
    expect(host.installs).not.toContain("restart");
  });

  test("a Google sign-in without the Drive asks for a recovery code", async () => {
    const { fake, gate } = await atTheGate(false);
    fireEvent.click(within(gate).getByRole("button", { name: "Continue with Google" }));
    await within(gate).findByText(/Finish signing in on Google's page/);
    act(() => finishFakeGoogle(fake, "ana@exemplo.com", { drive: false }));
    const step = await screen.findByRole("region", { name: "Keep a recovery code" });
    expect(within(step).getByText(/only on this computer/)).toBeDefined();
  });

  test("a Google sign-in with the Drive goes on without a code", async () => {
    const { fake, gate } = await atTheGate(false);
    await withGoogle(fake, gate);
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Sign in to Botloft" })).toBeNull(),
    );
    expect(screen.queryByRole("region", { name: "Keep a recovery code" })).toBeNull();
  });

  test("a copy this computer sent itself is never offered back", async () => {
    const { fake, host, gate } = await atTheGate(true);
    const other = addFakeCloudCopy(fake);
    addFakeCloudCopy(fake, { here: true });
    await withGoogle(fake, gate);
    const choice = await screen.findByRole("region", {
      name: "Your account has agents from another computer",
    });
    fireEvent.click(within(choice).getByRole("button", { name: /^Bring/ }));
    await waitFor(() => expect(host.installs).toContain("restart"));
    expect(calls(fake, "cloud.download").at(-1)?.params).toEqual({ id: other.id });
  });

  test("on a computer with agents, the owner chooses, and may keep these", async () => {
    const { fake, host, gate } = await atTheGate(true);
    addFakeCloudCopy(fake);
    await withGoogle(fake, gate);
    const choice = await screen.findByRole("region", {
      name: "Your account has agents from another computer",
    });
    expect(within(choice).getByText(/PC da Ana saved them/)).toBeDefined();
    fireEvent.click(within(choice).getByRole("button", { name: "Keep the ones on this computer" }));
    await crewOpened("Ops");
    expect(calls(fake, "backup.stage")).toHaveLength(0);
    expect(host.installs).not.toContain("restart");
  });

  test("a computer without the key is asked for it, and may leave it for later", async () => {
    const { fake, gate } = await atTheGate(true);
    setFakeCloudKey(fake, "missing");
    fireEvent.change(within(gate).getByLabelText("Your e-mail"), {
      target: { value: "ana@exemplo.com" },
    });
    fireEvent.click(within(gate).getByRole("button", { name: "Send me the link" }));
    await within(gate).findByText(/We sent a link/);
    act(() => openFakeCloudLink(fake));
    const step = await screen.findByRole("region", { name: "Bring the key of your copies" });
    expect(
      within(step).getByRole("button", { name: "Approve on my other computer" }),
    ).toBeDefined();
    expect(within(step).getByLabelText("Recovery code")).toBeDefined();
    fireEvent.click(within(step).getByRole("button", { name: "Do this later" }));
    await crewOpened("Ops");
  });

  test("Botloft or the gate opens on this computer's answer, without waiting for the server", async () => {
    // The server's answer fails: what this computer keeps decides.
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    fake.failNext("cloud.status", new RpcError(RpcErrorCode.validation, "offline", "offline"));
    renderApp(fake);
    await crewOpened("Ops");
    cleanup();

    const out = new FakeBotloft();
    signOutFakeCloud(out);
    out.failNext("cloud.status", new RpcError(RpcErrorCode.validation, "offline", "offline"));
    renderApp(out);
    expect(await screen.findByRole("region", { name: "Sign in to Botloft" })).toBeDefined();
  });

  test("a computer already in the account never shows the gate", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    renderApp(fake);
    await crewOpened("Ops");
    expect(screen.queryByRole("region", { name: "Sign in to Botloft" })).toBeNull();
  });
});

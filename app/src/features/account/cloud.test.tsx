import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import {
  expireFakeCloudLink,
  failFakeGoogle,
  finishFakeGoogle,
  openFakeCloudLink,
  signOutFakeCloud,
} from "../../lib/fakeCloud";
import { FakeHost } from "../../lib/fakeHost";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { crewOpened, renderApp } from "../../test/app";

afterEach(cleanup);

function crew() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  fake.addBot(ops.id, "Scout");
  fake.addBot(ops.id, "Writer");
  return fake;
}

/** Settings, "Account", on a Botloft in the account (spec 47.7). */
async function openAccount() {
  const fake = crew();
  const host = new FakeHost();
  renderApp(fake, host);
  await crewOpened("Ops");
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  const dialog = screen.getByRole("region", { name: "Settings" });
  fireEvent.click(within(dialog).getByRole("tab", { name: "Account" }));
  await within(dialog).findByText("Signed in as ana@exemplo.com");
  return { fake, host, dialog };
}

/** A Botloft with no account: the gate is all there is (spec 47.7). */
async function atTheGate() {
  const fake = crew();
  signOutFakeCloud(fake);
  const host = new FakeHost();
  renderApp(fake, host);
  const gate = await screen.findByRole("region", { name: "Sign in to Botloft" });
  return { fake, host, gate };
}

const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

const tab = (dialog: HTMLElement, name: string) =>
  fireEvent.click(within(dialog).getByRole("tab", { name }));

describe("the gate: signing in before anything else", () => {
  test("Google's page opens in the browser and the sign-in ends there", async () => {
    const { fake, host, gate } = await atTheGate();
    expect(screen.queryByRole("button", { name: /Ana Lima/ })).toBeNull();
    fireEvent.click(within(gate).getByRole("button", { name: "Continue with Google" }));
    await within(gate).findByText(/Finish signing in on Google's page/);
    expect(host.opened).toEqual([
      "https://accounts.google.example/o/oauth2/v2/auth?client_id=fake",
    ]);
    const call = fake.calls.find((each) => each.method === "cloud.signin_google");
    expect(call?.params).toEqual({ locale: "en" });

    fireEvent.click(within(gate).getByRole("button", { name: "Open the page again" }));
    expect(host.opened).toHaveLength(2);
    // The key comes from the owner's Drive; the account has no copy yet:
    // Botloft opens.
    act(() => finishFakeGoogle(fake));
    await crewOpened("Ops");
    expect(screen.queryByRole("region", { name: "Sign in to Botloft" })).toBeNull();
  });

  test("a Google sign-in that fails says why and offers both ways again", async () => {
    const { fake, gate } = await atTheGate();
    fireEvent.click(within(gate).getByRole("button", { name: "Continue with Google" }));
    await within(gate).findByText(/Finish signing in on Google's page/);
    act(() => failFakeGoogle(fake, "email_unverified"));
    await within(gate).findByText("This Google account has no confirmed e-mail address.");
    expect(within(gate).getByRole("button", { name: "Continue with Google" })).toBeDefined();
    expect(within(gate).getByLabelText("Your e-mail")).toBeDefined();
  });

  test("a link signs in, then a recovery code is offered before Botloft opens", async () => {
    const { fake, gate } = await atTheGate();
    const ask = within(gate).getByRole("button", { name: "Send me the link" });
    expect(ask).toHaveProperty("disabled", true);
    type(within(gate).getByLabelText("Your e-mail"), "Ana@Exemplo.com");
    fireEvent.click(within(gate).getByRole("button", { name: "Send me the link" }));
    await within(gate).findByText(/We sent a link to Ana@Exemplo.com/);
    const call = fake.calls.find((each) => each.method === "cloud.signin");
    expect(call?.params).toEqual({ email: "Ana@Exemplo.com", locale: "en" });
    act(() => openFakeCloudLink(fake));

    const step = await screen.findByRole("region", { name: "Keep a recovery code" });
    fireEvent.click(within(step).getByRole("button", { name: "Make a recovery code" }));
    await within(step).findByText(/It is shown only now/);
    fireEvent.click(within(step).getByRole("button", { name: "Continue" }));
    await crewOpened("Ops");
  });

  test("a link that ran out says so and can be asked for again", async () => {
    const { fake, gate } = await atTheGate();
    type(within(gate).getByLabelText("Your e-mail"), "ana@exemplo.com");
    fireEvent.click(within(gate).getByRole("button", { name: "Send me the link" }));
    await within(gate).findByText(/We sent a link/);
    act(() => expireFakeCloudLink(fake));
    expect(await within(gate).findByText("The link ran out. Ask for a new one.")).toBeDefined();
    expect(within(gate).getByRole("button", { name: "Send me the link" })).toBeDefined();
  });

  test("a failure is told in the owner's words", async () => {
    const { fake, gate } = await atTheGate();
    type(within(gate).getByLabelText("Your e-mail"), "a@b");
    fake.failNext("cloud.signin", new RpcError(RpcErrorCode.validation, "offline", "offline"));
    fireEvent.click(within(gate).getByRole("button", { name: "Send me the link" }));
    expect(
      await within(gate).findByText(
        "Could not reach the cloud. Check your connection and try again.",
      ),
    ).toBeDefined();
  });
});

describe("the account and the copies in the cloud", () => {
  test("a copy goes up, is listed, and comes back with the account's key as a light one", async () => {
    const { fake, host, dialog } = await openAccount();
    tab(dialog, "History and copies");
    expect(await within(dialog).findByText("No copies yet.")).toBeDefined();

    fireEvent.click(within(dialog).getByRole("button", { name: "Send a copy now" }));
    expect(await within(dialog).findByText("Copy sent (47 KB).")).toBeDefined();
    const upload = fake.calls.find((each) => each.method === "cloud.upload");
    expect(upload?.params).toBeUndefined();
    expect(await within(dialog).findByText(/PC da Ana · .* · 47 KB/)).toBeDefined();
    tab(dialog, "Account");
    expect(await within(dialog).findByText(/47 KB of 200 MB used/)).toBeDefined();
    tab(dialog, "History and copies");

    fireEvent.click(await within(dialog).findByRole("button", { name: "Restore" }));
    expect(await within(dialog).findByText("Ops: 2 agents")).toBeDefined();
    expect(within(dialog).queryByLabelText("The copy's passphrase")).toBeNull();
    expect(within(dialog).getByText(/The chats and files are not in it/)).toBeDefined();
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore and restart" }));
    await waitFor(() => expect(host.installs).toContain("restart"));
  });

  test("a copy is deleted only after the owner confirms", async () => {
    const { fake, dialog } = await openAccount();
    tab(dialog, "History and copies");
    await within(dialog).findByText("No copies yet.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Send a copy now" }));
    await within(dialog).findByText("Copy sent (47 KB).");

    fireEvent.click(await within(dialog).findByRole("button", { name: "Delete" }));
    const ask = await screen.findByRole("dialog", { name: "Delete this copy?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Delete this copy?" })).toBeNull(),
    );
    expect(fake.calls.some((each) => each.method === "cloud.delete")).toBe(false);

    fireEvent.click(await within(dialog).findByRole("button", { name: "Delete" }));
    const again = await screen.findByRole("dialog", { name: "Delete this copy?" });
    fireEvent.click(within(again).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByText("No copies yet.")).toBeDefined();
  });

  test("deleting the account asks first, and signing out brings the gate back", async () => {
    const { fake, dialog } = await openAccount();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete my account…" }));
    const ask = await screen.findByRole("dialog", { name: "Delete your account?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Send the link" }));
    expect(
      await within(dialog).findByText(/We sent a link to your e-mail\. Open it and press/),
    ).toBeDefined();
    expect(fake.calls.some((each) => each.method === "cloud.delete_account")).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("region", { name: "Sign in to Botloft" })).toBeDefined();
  });
});

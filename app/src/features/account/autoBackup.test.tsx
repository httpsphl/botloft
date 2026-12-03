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
import { FakeBotloft } from "../../lib/fake";
import { fakeAutoBackupSent, setFakeAutoBackup } from "../../lib/fakeAutoBackup";
import {
  addFakeCloudCopy,
  FAKE_RECOVERY_CODE,
  openFakeCloudLink,
  setFakeCloudKey,
} from "../../lib/fakeCloud";
import { FakeHost } from "../../lib/fakeHost";
import { crewOpened, renderApp } from "../../test/app";

afterEach(cleanup);

// Each test signs in and opens menus: a loaded machine needs more than a second.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

/** Settings, "Account and phone", signed in; `key` says whether this computer has it. */
async function signedIn(key: "ready" | "missing" = "ready") {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  fake.addBot(ops.id, "Scout");
  setFakeCloudKey(fake, key);
  renderApp(fake, new FakeHost());
  await crewOpened("Ops");
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  const dialog = screen.getByRole("region", { name: "Settings" });
  fireEvent.click(within(dialog).getByRole("tab", { name: "Account and phone" }));
  type(await within(dialog).findByLabelText("Your e-mail"), "ana@exemplo.com");
  fireEvent.click(within(dialog).getByRole("button", { name: "Send me the link" }));
  await within(dialog).findByText(/We sent a link/);
  act(() => openFakeCloudLink(fake));
  await within(dialog).findByText("Signed in as ana@exemplo.com");
  return { fake, dialog };
}

const history = (dialog: HTMLElement) =>
  fireEvent.click(within(dialog).getByRole("tab", { name: "History and copies" }));

const calls = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((call) => call.method === method);

describe("copies that go up by themselves", () => {
  test("they are on with the account, show the last copy and send one now without a passphrase", async () => {
    const { fake, dialog } = await signedIn();
    history(dialog);
    expect(
      await within(dialog).findByText(
        "On: a copy goes up when something changed, at most once an hour.",
      ),
    ).toBeDefined();
    expect(await within(dialog).findByText(/No copy sent yet\./)).toBeDefined();

    fireEvent.click(within(dialog).getByRole("button", { name: "Send a copy now" }));
    expect(await within(dialog).findByText(/Copy sent/)).toBeDefined();
    expect(calls(fake, "cloud.upload").at(-1)?.params).toBeUndefined();
    expect(within(dialog).getByText(/Last copy sent:/)).toBeDefined();
    expect(within(dialog).getByText(/Next look:/)).toBeDefined();
    // The copy says which computer sent it.
    expect(await within(dialog).findByText(/PC da Ana/)).toBeDefined();

    act(() => fakeAutoBackupSent(fake));
    act(() => setFakeAutoBackup(fake, { lastError: "offline" }));
    expect(await within(dialog).findByText("The last try failed")).toBeDefined();
    expect(
      within(dialog).getByText("Could not reach the cloud. Check your connection and try again."),
    ).toBeDefined();
  });

  test("a copy of the account's key comes back with no passphrase; an old one asks for it", async () => {
    const { fake, dialog } = await signedIn();
    act(() => {
      addFakeCloudCopy(fake, { old: true });
      addFakeCloudCopy(fake);
    });
    history(dialog);
    const [newest, old] = await within(dialog).findAllByRole("button", { name: "Restore" });
    expect(within(dialog).getAllByText(/with a passphrase/).length).toBeGreaterThan(0);

    fireEvent.click(newest as HTMLElement);
    await within(dialog).findByText(/is replaced/);
    expect(calls(fake, "backup.stage").at(-1)?.params).toEqual({
      path: expect.stringContaining("cloud-download"),
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(within(dialog).queryByText(/is replaced/)).toBeNull());

    fireEvent.click(old as HTMLElement);
    expect(await within(dialog).findByLabelText("The copy's passphrase")).toBeDefined();
  });
});

describe("the key of the copies", () => {
  test("a recovery code is made once and shown only then", async () => {
    const { fake, dialog } = await signedIn();
    fireEvent.click(await within(dialog).findByRole("button", { name: "Make a recovery code" }));
    expect(await within(dialog).findByText(FAKE_RECOVERY_CODE)).toBeDefined();
    fireEvent.click(within(dialog).getByRole("button", { name: "I kept it" }));
    expect(within(dialog).queryByText(FAKE_RECOVERY_CODE)).toBeNull();
    expect(await within(dialog).findByRole("button", { name: "Make a new code" })).toBeDefined();
    expect(calls(fake, "cloud.recovery_create")).toHaveLength(1);
  });

  test("a computer without the key brings it with the code", async () => {
    const { fake, dialog } = await signedIn("missing");
    expect(
      await within(dialog).findByText(/This computer does not have the key of your copies yet/),
    ).toBeDefined();
    // The account has a code, made on the other computer.
    await act(async () => {
      setFakeCloudKey(fake, "ready");
      await fake.call("cloud.recovery_create");
      setFakeCloudKey(fake, "missing");
    });
    const field = within(dialog).getByLabelText("Recovery code");
    type(field, "0000-0000-0000-0000-0000-0000-0000-0000");
    fireEvent.click(within(dialog).getByRole("button", { name: "Use the code" }));
    expect(await within(dialog).findByText(/does not open the key/)).toBeDefined();

    type(field, FAKE_RECOVERY_CODE.toLowerCase());
    fireEvent.click(within(dialog).getByRole("button", { name: "Use the code" }));
    expect(await within(dialog).findByRole("button", { name: "Make a new code" })).toBeDefined();
    history(dialog);
    expect(await within(dialog).findByRole("button", { name: "Send a copy now" })).toBeDefined();
  });

  test("starting over asks first and makes a new key", async () => {
    const { fake, dialog } = await signedIn("missing");
    history(dialog);
    expect(
      await within(dialog).findByText(/This computer does not have the key of your copies yet/),
    ).toBeDefined();
    expect(within(dialog).queryByRole("button", { name: "Send a copy now" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("tab", { name: "Account and phone" }));
    fireEvent.click(
      await within(dialog).findByRole("button", { name: "Start over with a new key…" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Make a new key" }));
    expect(
      await within(dialog).findByRole("button", { name: "Make a recovery code" }),
    ).toBeDefined();
    expect(calls(fake, "cloud.key_reset")).toHaveLength(1);
  });
});

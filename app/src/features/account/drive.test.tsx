import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { setFakeGoogleAccount } from "../../lib/fakeCloud";
import {
  addFakeDriveBackup,
  FAKE_DRIVE_URL,
  fakeDriveNeedsGoogle,
  finishFakeDrive,
} from "../../lib/fakeDrive";
import { FakeHost } from "../../lib/fakeHost";
import { crewOpened, renderApp } from "../../test/app";

afterEach(cleanup);

/** Settings, "History and copies", with the full backup in Drive (spec 47.11). */
async function openBackup({ google = true, setup = (_fake: FakeBotloft) => {} } = {}) {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  fake.addBot(ops.id, "Scout");
  fake.addBot(ops.id, "Writer");
  setFakeGoogleAccount(fake, google);
  setup(fake);
  const host = new FakeHost();
  renderApp(fake, host);
  await crewOpened("Ops");
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  const dialog = screen.getByRole("region", { name: "Settings" });
  fireEvent.click(within(dialog).getByRole("tab", { name: "History and copies" }));
  const title = await within(dialog).findByText("Full backup in Google Drive");
  const section = title.closest("section") as HTMLElement;
  return { fake, host, section };
}

const drive = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((each) => each.method === method);

describe("the full backup in Google Drive", () => {
  test("backing up sends one, says so and the open list shows it", async () => {
    const { fake, section } = await openBackup();
    expect(within(section).getByText(/hidden folder of your own Google Drive/)).toBeDefined();
    fireEvent.click(within(section).getByRole("button", { name: "Restore a backup" }));
    expect(await within(section).findByText("No backups in your Google Drive yet.")).toBeDefined();

    fireEvent.click(within(section).getByRole("button", { name: "Back up now" }));
    expect(await within(section).findByText(/^Backed up: .+\.$/)).toBeDefined();
    expect(drive(fake, "drive.backup")).toHaveLength(1);
    expect(await within(section).findByText(/from this computer/)).toBeDefined();
    expect(within(section).queryByText("No backups in your Google Drive yet.")).toBeNull();
  });

  test("a backup from another computer is listed and restored with the account's key", async () => {
    const { fake, host, section } = await openBackup({
      setup: (fake) => {
        addFakeDriveBackup(fake, { device: "Office laptop" });
      },
    });
    fireEvent.click(within(section).getByRole("button", { name: "Restore a backup" }));
    expect(await within(section).findByText(/Restoring replaces everything/)).toBeDefined();
    expect(await within(section).findByText(/^Office laptop · /)).toBeDefined();
    expect(within(section).queryByText(/from this computer/)).toBeNull();

    fireEvent.click(within(section).getByRole("button", { name: "Restore" }));
    expect(await within(section).findByText("Ops: 2 agents")).toBeDefined();
    expect(within(section).queryByLabelText("The copy's passphrase")).toBeNull();
    // A full backup: not the light note of a cloud copy.
    expect(within(section).queryByText(/The chats and files are not in it/)).toBeNull();
    const [download] = drive(fake, "drive.download");
    expect(download?.params).toEqual({ id: expect.stringMatching(/^drv_/) });

    fireEvent.click(within(section).getByRole("button", { name: "Restore and restart" }));
    await waitFor(() => expect(host.installs).toContain("restart"));
  });

  test("without Drive access, Google's page opens and the list comes after", async () => {
    const { fake, host, section } = await openBackup({
      setup: (fake) => {
        addFakeDriveBackup(fake, { device: "Office laptop" });
        fakeDriveNeedsGoogle(fake);
      },
    });
    fireEvent.click(within(section).getByRole("button", { name: "Restore a backup" }));
    expect(await within(section).findByText(/Finish on Google's page/)).toBeDefined();
    expect(drive(fake, "drive.connect")).toHaveLength(1);
    expect(host.opened).toEqual([FAKE_DRIVE_URL]);
    fireEvent.click(within(section).getByRole("button", { name: "Open the page again" }));
    expect(host.opened).toHaveLength(2);

    act(() => finishFakeDrive(fake));
    expect(await within(section).findByText(/^Office laptop · /)).toBeDefined();
    expect(within(section).queryByText(/Finish on Google's page/)).toBeNull();
    expect(drive(fake, "drive.backups")).toHaveLength(2);
  });

  test("the backups can go to another Google account", async () => {
    const { fake, host, section } = await openBackup();
    expect(
      within(section).getByText("Backups go to the Google Drive of ana@exemplo.com."),
    ).toBeDefined();
    fireEvent.click(within(section).getByRole("button", { name: "Change account" }));
    await within(section).findByText(/Finish on Google's page/);
    expect(drive(fake, "drive.connect").map((each) => each.params)).toEqual([{ choose: true }]);
    expect(host.opened).toEqual([FAKE_DRIVE_URL]);
    expect(
      within(section).getByRole("button", { name: "Change account" }).hasAttribute("disabled"),
    ).toBe(true);

    act(() => finishFakeDrive(fake, { account: "ana.backup@gmail.example" }));
    expect(
      await within(section).findByText(
        "Backups go to the Google Drive of ana.backup@gmail.example.",
      ),
    ).toBeDefined();
    expect(within(section).queryByText(/Finish on Google's page/)).toBeNull();
    expect(within(section).queryByRole("alert")).toBeNull();
  });

  test("a failed change of account says so", async () => {
    const { fake, section } = await openBackup();
    fireEvent.click(within(section).getByRole("button", { name: "Change account" }));
    await within(section).findByText(/Finish on Google's page/);
    act(() => finishFakeDrive(fake, { ok: false, reason: "no_drive" }));
    expect(await within(section).findByText("Could not change the account")).toBeDefined();
    expect(within(section).getByText(/Drive must stay ticked/)).toBeDefined();
    expect(
      within(section).getByText("Backups go to the Google Drive of ana@exemplo.com."),
    ).toBeDefined();
  });

  test("cancelling the wait for Google's page leaves things as they were", async () => {
    const { fake, section } = await openBackup({ setup: (fake) => fakeDriveNeedsGoogle(fake) });
    fireEvent.click(within(section).getByRole("button", { name: "Back up now" }));
    await within(section).findByText(/Finish on Google's page/);
    fireEvent.click(within(section).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(within(section).queryByText(/Finish on Google's page/)).toBeNull());
    expect(within(section).queryByRole("alert")).toBeNull();
    expect(
      within(section).getByRole("button", { name: "Back up now" }).hasAttribute("disabled"),
    ).toBe(false);
    expect(drive(fake, "drive.backup")).toHaveLength(1);
  });

  test("an account made with an e-mail backs up to any Google account it picks", async () => {
    const { fake, section } = await openBackup({
      google: false,
      setup: (fake) => fakeDriveNeedsGoogle(fake),
    });
    expect(
      within(section).getByText(/even a Gmail other than your account's e-mail/),
    ).toBeDefined();
    expect(within(section).queryByRole("button", { name: "Change account" })).toBeNull();
    fireEvent.click(within(section).getByRole("button", { name: "Back up now" }));
    await within(section).findByText(/Finish on Google's page/);
    expect(drive(fake, "drive.connect").map((each) => each.params)).toEqual([{}]);
    act(() => finishFakeDrive(fake, { account: "ana.backup@gmail.example" }));
    expect(await within(section).findByText(/^Backed up: .+\.$/)).toBeDefined();
    expect(
      await within(section).findByText(
        "Backups go to the Google Drive of ana.backup@gmail.example.",
      ),
    ).toBeDefined();
    expect(within(section).queryByText(/even a Gmail other than/)).toBeNull();
  });

  test("a Google account's own Drive keeps the backups until the owner changes it", async () => {
    const { section } = await openBackup();
    expect(
      within(section).getByText("Backups go to the Google Drive of ana@exemplo.com."),
    ).toBeDefined();
    expect(within(section).queryByText(/even a Gmail other than/)).toBeNull();
  });

  test("a backup is deleted only after the owner confirms", async () => {
    const { fake, section } = await openBackup({
      setup: (fake) => {
        addFakeDriveBackup(fake, { device: "Office laptop" });
      },
    });
    fireEvent.click(within(section).getByRole("button", { name: "Restore a backup" }));
    await within(section).findByText(/^Office laptop · /);

    fireEvent.click(within(section).getByRole("button", { name: "Delete" }));
    const ask = await screen.findByRole("dialog", { name: "Delete this backup?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Delete this backup?" })).toBeNull(),
    );
    expect(drive(fake, "drive.delete")).toHaveLength(0);

    fireEvent.click(within(section).getByRole("button", { name: "Delete" }));
    const again = await screen.findByRole("dialog", { name: "Delete this backup?" });
    fireEvent.click(within(again).getByRole("button", { name: "Delete" }));
    expect(await within(section).findByText("No backups in your Google Drive yet.")).toBeDefined();
    expect(drive(fake, "drive.delete")).toHaveLength(1);
  });
});

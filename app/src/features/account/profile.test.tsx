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
import { openFakeCloudLink } from "../../lib/fakeCloud";
import { FakeHost } from "../../lib/fakeHost";
import { crewOpened, rail, renderApp } from "../../test/app";

afterEach(cleanup);

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

const calls = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((call) => call.method === method);

/** Settings, "Account", signed in. */
async function signedIn() {
  const fake = new FakeBotloft();
  fake.addBot(fake.addCrew("Ops").id, "Scout");
  renderApp(fake, new FakeHost());
  await crewOpened("Ops");
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  const dialog = screen.getByRole("region", { name: "Settings" });
  fireEvent.click(within(dialog).getByRole("tab", { name: "Account" }));
  expect(within(dialog).queryByText("Your profile")).toBeNull();
  fireEvent.change(await within(dialog).findByLabelText("Your e-mail"), {
    target: { value: "ana@exemplo.com" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Send me the link" }));
  await within(dialog).findByText(/We sent a link/);
  act(() => openFakeCloudLink(fake));
  await within(dialog).findByText("Signed in as ana@exemplo.com");
  return { fake, dialog };
}

describe("the account's profile", () => {
  test("the owner names the account", async () => {
    const { fake, dialog } = await signedIn();
    const field = await within(dialog).findByLabelText("Your name");
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.change(field, { target: { value: "  Ana Lima " } });
    fireEvent.click(save);
    expect(await within(dialog).findByText("Saved.")).toBeDefined();
    expect(calls(fake, "cloud.profile_set").at(-1)?.params).toEqual({ name: "Ana Lima" });
  });

  test("a picture goes on the account and on the rail, and comes off", async () => {
    const { fake, dialog } = await signedIn();
    await within(dialog).findByText("Your profile");
    const picture = new File([new Uint8Array([137, 80, 78, 71])], "me.png", { type: "image/png" });
    fireEvent.change(within(dialog).getByLabelText("Profile picture"), {
      target: { files: [picture] },
    });
    expect(await within(dialog).findByRole("img", { name: "Profile picture" })).toBeDefined();
    expect(calls(fake, "cloud.photo_set").at(-1)?.params).toMatchObject({
      image: { mediaType: "image/png" },
    });
    // The foot of the rail shows it too.
    await waitFor(() => expect(rail().querySelector("img")).not.toBeNull());

    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(within(dialog).queryByRole("img", { name: "Profile picture" })).toBeNull(),
    );
    await waitFor(() => expect(rail().querySelector("img")).toBeNull());
  });
});

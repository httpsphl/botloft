import { act, cleanup, configure, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { openFakeCloudLink, setFakeCloudKey } from "../../lib/fakeCloud";
import { answerFakeKeyAsk } from "../../lib/fakeCloudKey";
import { FakeHost } from "../../lib/fakeHost";
import { crewOpened, renderApp } from "../../test/app";

afterEach(cleanup);

// The screen asks every 1.5 s whether the other computer answered.
configure({ asyncUtilTimeout: 6000 });
vi.setConfig({ testTimeout: 20_000 });

const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

/** Settings, "Account and phone", signed in on a computer without the key. */
async function withoutTheKey() {
  const fake = new FakeBotloft();
  fake.addBot(fake.addCrew("Ops").id, "Scout");
  setFakeCloudKey(fake, "missing");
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

describe("bringing the key from another computer", () => {
  test("this computer shows a code and gets the key once the other approves", async () => {
    const { fake, dialog } = await withoutTheKey();
    fireEvent.click(
      await within(dialog).findByRole("button", { name: "Approve on my other computer" }),
    );
    expect(await within(dialog).findByText("482 913")).toBeDefined();
    expect(within(dialog).getByText("Waiting for the other computer…")).toBeDefined();
    act(() => answerFakeKeyAsk(fake, "ready"));
    expect(
      await within(dialog).findByRole("button", { name: "Make a recovery code" }),
    ).toBeDefined();
  });

  test("a no from the other computer says so, and cancelling stops asking", async () => {
    const { fake, dialog } = await withoutTheKey();
    const ask = await within(dialog).findByRole("button", { name: "Approve on my other computer" });
    fireEvent.click(ask);
    await within(dialog).findByText("482 913");
    act(() => answerFakeKeyAsk(fake, "refused"));
    expect(await within(dialog).findByText("The other computer said no.")).toBeDefined();

    fireEvent.click(within(dialog).getByRole("button", { name: "Approve on my other computer" }));
    await within(dialog).findByText("482 913");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(
      await within(dialog).findByRole("button", { name: "Approve on my other computer" }),
    ).toBeDefined();
    expect(fake.calls.some((call) => call.method === "cloud.key_ask_cancel")).toBe(true);
  });
});

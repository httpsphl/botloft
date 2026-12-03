import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { fakeKeyRequest } from "../../lib/fakeCloudKey";
import { renderApp } from "../../test/app";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const needsYou = () => screen.findByRole("region", { name: "Needs you" });

const calls = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((call) => call.method === method);

describe("another computer asking for the key of the copies", () => {
  test("waits on the home with its code, and goes once approved", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    renderApp(fake);
    const box = await needsYou();
    let id = "";
    act(() => {
      id = fakeKeyRequest(fake, "PC novo", "735 104");
    });
    expect(await within(box).findByText("PC novo wants to bring your agents")).toBeDefined();
    expect(within(box).getByText("735 104")).toBeDefined();

    fireEvent.click(within(box).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(within(box).queryByText(/wants to bring your agents/)).toBeNull());
    expect(calls(fake, "cloud.key_approve").at(-1)?.params).toEqual({ id });
  });

  test("one the owner did not make is refused", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    const id = fakeKeyRequest(fake, "Notebook estranho");
    renderApp(fake);
    const box = await needsYou();
    expect(
      await within(box).findByText("Notebook estranho wants to bring your agents"),
    ).toBeDefined();
    fireEvent.click(within(box).getByRole("button", { name: "It was not me" }));
    await waitFor(() => expect(within(box).queryByText(/wants to bring your agents/)).toBeNull());
    expect(calls(fake, "cloud.key_refuse").at(-1)?.params).toEqual({ id });
  });
});

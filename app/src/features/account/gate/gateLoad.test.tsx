// The account gate when a read fails (spec 15.3, 47.7): the account that
// cannot be read, and the look at the copies that cannot be made.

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
import { addFakeCloudCopy, finishFakeGoogle, signOutFakeCloud } from "../../../lib/fakeCloud";
import { FakeHost } from "../../../lib/fakeHost";
import { crewOpened, renderApp } from "../../../test/app";
import { broken, unknownMethod } from "../../../test/loads";

afterEach(cleanup);

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

const reads = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((call) => call.method === method).length;

/** Holds the next call to `method` until the returned function lets it answer. */
function held(fake: FakeBotloft, method: string): () => void {
  const real = fake.call.bind(fake) as (name: string, params?: unknown) => Promise<unknown>;
  let answer = () => {};
  const spy = vi.spyOn(fake, "call").mockImplementation(((name: string, params?: unknown) => {
    if (name !== method) {
      return real(name, params);
    }
    spy.mockRestore();
    return new Promise((resolve, reject) => {
      answer = () => real(name, params).then(resolve, reject);
    });
  }) as never);
  return () => answer();
}

async function signedOutWithAgents() {
  const fake = new FakeBotloft();
  fake.addBot(fake.addCrew("Ops").id, "Scout");
  signOutFakeCloud(fake);
  renderApp(fake);
  const gate = await screen.findByRole("region", { name: "Sign in to Botloft" });
  return { fake, gate };
}

async function signIn(fake: FakeBotloft, gate: HTMLElement) {
  fireEvent.click(within(gate).getByRole("button", { name: "Continue with Google" }));
  await within(gate).findByText(/Finish signing in on Google's page/);
  act(() => finishFakeGoogle(fake));
}

describe("the account gate when a read fails", () => {
  test("an account that cannot be read at all shows it, and Try again opens Botloft", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    fake.failNext("cloud.status_quick", unknownMethod("cloud.status_quick"));
    fake.failNext("cloud.status", broken());
    renderApp(fake);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not load your account");
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await crewOpened("Ops");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("a failed look at the copies is said, with Try again and a way to go on without", async () => {
    const { fake, gate } = await signedOutWithAgents();
    fake.failNext("cloud.copies", broken());
    await signIn(fake, gate);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not load the copies of your agents");
    expect(alert.querySelector("details")?.textContent).toContain("disk full");

    // Trying again finds no other computer's copy: the gate lets go.
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await crewOpened("Ops");
    expect(reads(fake, "cloud.copies")).toBe(2);
  });

  test("the owner may go on without bringing the agents", async () => {
    const { fake, gate } = await signedOutWithAgents();
    fake.failNext("cloud.copies", broken());
    await signIn(fake, gate);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Continue without bringing them" }));
    await crewOpened("Ops");
    expect(reads(fake, "cloud.copies")).toBe(1);
    expect(fake.calls.some((call) => call.method === "cloud.download")).toBe(false);
  });

  test("going on without them while a new look runs brings nothing back", async () => {
    // A computer with no agents, where a copy found comes back by itself.
    const fake = new FakeBotloft();
    signOutFakeCloud(fake);
    const host = new FakeHost();
    renderApp(fake, host);
    const gate = await screen.findByRole("region", { name: "Sign in to Botloft" });
    fake.failNext("cloud.copies", broken());
    await signIn(fake, gate);
    const alert = await screen.findByRole("alert");

    // The new look is still out when the owner goes on; only then does it
    // find another computer's copy.
    const answer = held(fake, "cloud.copies");
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue without bringing them" }));
    addFakeCloudCopy(fake);
    await act(async () => answer());

    expect(reads(fake, "cloud.copies")).toBe(2);
    expect(fake.calls.some((call) => call.method === "cloud.download")).toBe(false);
    expect(host.installs).not.toContain("restart");
  });

  test("an account the server does not know the copies of goes on at once", async () => {
    const { fake, gate } = await signedOutWithAgents();
    fake.failNext("cloud.copies", unknownMethod("cloud.copies"));
    await signIn(fake, gate);
    await crewOpened("Ops");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

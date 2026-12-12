import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { renderApp } from "../../test/app";
import { broken, unknownMethod } from "../../test/loads";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function ops() {
  const fake = new FakeBotloft();
  fake.addBot(fake.addCrew("Ops").id, "Scout");
  return fake;
}

const needsYou = () => screen.findByRole("region", { name: "Needs you" });

describe("what waits for you, when its read fails (spec 15.3)", () => {
  test("a failure says so, instead of 'nothing waits', and Try again recovers", async () => {
    const fake = ops();
    fake.failNext("cards.list", broken());
    renderApp(fake);
    const box = await needsYou();
    const alert = await within(box).findByRole("alert");
    expect(within(alert).getByText("Could not load what waits for you")).toBeDefined();
    expect(within(box).queryByText("Nothing waits for you")).toBeNull();

    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await within(box).findByText("Nothing waits for you")).toBeDefined();
    expect(within(box).queryByRole("alert")).toBeNull();
  });

  test("what the app already knows still shows, and can be answered", async () => {
    const fake = new FakeBotloft();
    const scout = fake.addBot(fake.addCrew("Ops").id, "Scout");
    fake.questions.ask(scout.id, "Papers only, or blogs too?", ["Papers only", "Both"]);
    fake.failNext("cards.list", broken());
    renderApp(fake);
    const box = await needsYou();
    expect(await within(box).findByRole("alert")).toBeDefined();
    const question = await within(box).findByRole("region", { name: "Scout asks" });
    expect(within(question).getByRole("button", { name: "Both" })).toBeDefined();
    expect(within(box).queryByText("Nothing waits for you")).toBeNull();
  });

  test("a Botloft without cards shows nothing waiting", async () => {
    const fake = ops();
    fake.failNext("cards.list", unknownMethod("cards.list"));
    renderApp(fake);
    const box = await needsYou();
    expect(await within(box).findByText("Nothing waits for you")).toBeDefined();
    expect(within(box).queryByRole("alert")).toBeNull();
  });
});

describe("the requests for the key of the copies, when their read fails", () => {
  test("signed out stays silent", async () => {
    const fake = ops();
    fake.failNext(
      "cloud.key_requests",
      new RpcError(RpcErrorCode.validation, "not signed in", "not_signed_in"),
    );
    renderApp(fake);
    const box = await needsYou();
    expect(await within(box).findByText("Nothing waits for you")).toBeDefined();
    expect(screen.queryByText("Could not load the requests from your other computers")).toBeNull();
  });

  test("offline, or any refusal from the account, stays silent", async () => {
    const fake = ops();
    fake.failNext(
      "cloud.key_requests",
      new RpcError(RpcErrorCode.validation, "no internet", "offline"),
    );
    renderApp(fake);
    const box = await needsYou();
    expect(await within(box).findByText("Nothing waits for you")).toBeDefined();
    await waitFor(() =>
      expect(fake.calls.some((call) => call.method === "cloud.key_requests")).toBe(true),
    );
    expect(within(box).queryByRole("alert")).toBeNull();
  });

  test("while what waits cannot be read either, one notice is enough", async () => {
    const fake = ops();
    fake.failNext("cards.list", broken());
    fake.failNext("cloud.key_requests", broken());
    renderApp(fake);
    const box = await needsYou();
    const alert = await within(box).findByRole("alert");
    expect(within(alert).getByText("Could not load what waits for you")).toBeDefined();
    await waitFor(() =>
      expect(fake.calls.some((call) => call.method === "cloud.key_requests")).toBe(true),
    );
    expect(within(box).getAllByRole("alert")).toHaveLength(1);
  });

  test("another failure shows, and Try again reads again", async () => {
    const fake = ops();
    fake.failNext("cloud.key_requests", broken());
    renderApp(fake);
    const box = await needsYou();
    const alert = await within(box).findByRole("alert");
    expect(
      within(alert).getByText("Could not load the requests from your other computers"),
    ).toBeDefined();
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(within(box).queryByRole("alert")).toBeNull());
  });
});

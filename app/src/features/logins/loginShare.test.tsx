import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpcTypes";
import { crewOpened, renderApp } from "../../test/app";

afterEach(cleanup);

/** Scout, Cody and Ada, and the login to reddit.com open in Settings. */
async function setUp() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const [scout, cody, ada] = ["Scout", "Cody", "Ada"].map((name) => fake.addBot(ops.id, name));
  if (!scout || !cody || !ada) {
    throw new Error("no agents");
  }
  fake.logins.add("reddit.com");
  renderApp(fake);
  await crewOpened("Ops");
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  const settings = screen.getByRole("region", { name: "Settings" });
  fireEvent.click(within(settings).getByRole("tab", { name: "Logins" }));
  const list = await within(settings).findByRole("list", { name: "Your logins" });
  fireEvent.click(within(list).getByRole("button", { name: /reddit\.com/ }));
  const dialog = await screen.findByRole("dialog", { name: "reddit.com" });
  const toggle = (name: string) =>
    within(dialog).getByRole("switch", { name: `${name} can use it` });
  const on = (name: string) => toggle(name).getAttribute("aria-checked") === "true";
  const shares = () => fake.calls.filter((call) => call.method === "logins.share");
  return { fake, scout, cody, ada, dialog, toggle, on, shares };
}

/** Holds every `logins.share` until the function it returns is called. */
function slow(fake: FakeBotloft): () => void {
  const call = fake.call.bind(fake) as (method: string, params: unknown) => Promise<unknown>;
  let open: (() => void) | undefined;
  const held = async (method: string, params: unknown) => {
    if (method === "logins.share") {
      await new Promise<void>((resolve) => {
        open = resolve;
      });
    }
    return call(method, params);
  };
  vi.spyOn(fake, "call").mockImplementation(held as typeof fake.call);
  return () => open?.();
}

describe("choosing who has a login (spec 35.4)", () => {
  test("the switch turns at the click, and the clicks meanwhile go together", async () => {
    const { fake, scout, cody, ada, dialog, toggle, on, shares } = await setUp();
    const answer = slow(fake);
    fireEvent.click(toggle("Scout"));
    expect(on("Scout")).toBe(true);
    expect(within(dialog).getByRole("status").textContent).toBe("Giving the login…");
    fireEvent.click(toggle("Cody"));
    fireEvent.click(toggle("Ada"));
    expect([on("Scout"), on("Cody"), on("Ada")]).toEqual([true, true, true]);
    expect(fake.logins.list().logins[0]?.botIds).toEqual([]);

    await act(async () => answer());
    expect(fake.logins.list().logins[0]?.botIds).toEqual([scout.id]);
    expect([on("Scout"), on("Cody"), on("Ada")]).toEqual([true, true, true]);
    // Changed their mind while it was on its way.
    fireEvent.click(toggle("Ada"));
    await act(async () => answer());
    await act(async () => answer());
    expect(fake.logins.list().logins[0]?.botIds).toEqual([scout.id, cody.id]);
    expect([on("Scout"), on("Cody"), on("Ada")]).toEqual([true, true, false]);
    expect(within(dialog).queryByRole("status")).toBeNull();
    expect(shares().map((call) => call.params)).toEqual([
      { site: "reddit.com", give: [scout.id], take: [] },
      { site: "reddit.com", give: [cody.id, ada.id], take: [] },
      { site: "reddit.com", give: [], take: [ada.id] },
    ]);
  });

  test("an agent whose browser refuses says why, and the others get it", async () => {
    const { fake, scout, cody, dialog, toggle, on } = await setUp();
    fake.logins.refuses.set(scout.id, "busy");
    fireEvent.click(toggle("Scout"));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("waiting for you");
    expect(on("Scout")).toBe(false);
    fireEvent.click(toggle("Cody"));
    await vi.waitFor(() => expect(fake.logins.list().logins[0]?.botIds).toEqual([cody.id]));

    fake.logins.refuses.clear();
    fireEvent.click(toggle("Scout"));
    await vi.waitFor(() => expect(on("Scout")).toBe(true));
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });

  test("a refused change turns the switch back and says why in plain words", async () => {
    const { fake, toggle, on } = await setUp();
    fake.failNext(
      "logins.share",
      new RpcError(RpcErrorCode.validation, "a login window is open", "login_window"),
    );
    fireEvent.click(toggle("Scout"));
    await screen.findByText(/a login window is open\. Close it first/);
    expect(on("Scout")).toBe(false);
  });
});

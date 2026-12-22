import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, openPanel, renderApp } from "../../test/app";

afterEach(cleanup);

const LOGIN_PAGE = "https://shop.example/login";

/** Scout, signed out of shop.example, asks for the owner in its chat. */
async function setUp(before: (fake: FakeBotloft, scoutId: string) => void = () => {}) {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout");
  fake.setBotState(scout.id, "needs_approval", 1);
  fake.browser.open(scout.id, LOGIN_PAGE, "Sign in");
  before(fake, scout.id);
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("list", { name: "Messages" });
  const has = () => fake.logins.list().logins.find((l) => l.site === "shop.example")?.botIds;
  return { fake, scout, has };
}

const asks =
  (keptOut = false) =>
  (fake: FakeBotloft, scoutId: string) => {
    fake.browser.ask(scoutId, "Sign in to the shop", "shop.example", keptOut);
  };
const card = () => screen.findByRole("region", { name: /Scout asks: Sign in to the shop/ });
const button = async (name: string | RegExp) => within(await card()).findByRole("button", { name });
const params = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((call) => call.method === method).map((call) => call.params);

describe("an agent signed out of a site (spec 35.7)", () => {
  test("signing in once saves the login and answers the agent", async () => {
    const { fake, scout, has } = await setUp(asks());
    expect((await card()).textContent).toContain("Sign in once and Botloft saves the login");
    fireEvent.click(await button("Sign in and save the login"));
    await waitFor(() =>
      expect(params(fake, "logins.open")).toEqual([{ address: LOGIN_PAGE, botId: scout.id }]),
    );
    const status = await within(await card()).findByRole("status");
    expect(status.textContent).toContain("in the window that opened, then close it");

    // Closed without signing in: it says so, and the agent still waits.
    act(() => fake.logins.closeWindow(false));
    const missed = await within(await card()).findByRole("alert");
    expect(missed.textContent).toContain("closed without a login to shop.example");

    fireEvent.click(await button("Sign in and save the login"));
    await waitFor(() => expect(fake.logins.list().window).toBe("shop.example"));
    act(() => fake.logins.closeWindow(true));
    await screen.findByText("You did it: Sign in to the shop");
    expect(has()).toEqual([scout.id]);
  });

  test("a login already saved is one click away", async () => {
    const { fake, scout, has } = await setUp((fake, id) => {
      fake.logins.add("shop.example");
      fake.logins.refuses.set(id, "window");
      asks()(fake, id);
    });
    fireEvent.click(await button("Use the saved login"));
    const refused = await within(await card()).findByRole("alert");
    expect(refused.textContent).toContain("Close that window");
    fake.logins.refuses.clear();
    fireEvent.click(await button("Use the saved login"));
    await screen.findByText("You did it: Sign in to the shop");
    expect(has()).toEqual([scout.id]);
  });

  test("a saved login that stopped working is renewed for everyone", async () => {
    await setUp((fake, id) => {
      fake.logins.add("shop.example", [id]);
      asks()(fake, id);
    });
    expect((await card()).textContent).toContain("stopped working");
    await button("Sign in again");
    expect(within(await card()).queryByRole("button", { name: /save the login/ })).toBeNull();
  });

  test("a site that takes no copied login is signed in to in the agent's browser", async () => {
    const { fake } = await setUp((fake, id) => {
      fake.logins.add("shop.example", [id]);
      asks(true)(fake, id);
    });
    expect((await card()).textContent).toContain("doesn't take a copied login");
    fireEvent.click(await button("Sign in in Scout's browser"));
    await waitFor(() => expect(params(fake, "browser.take")).toHaveLength(1));
  });

  test("the browser panel offers to save the login too, but not on a server", async () => {
    const { fake, scout, has } = await setUp();
    openPanel("Browser");
    const panel = await screen.findByRole("complementary", { name: "Scout's browser" });
    await waitFor(() => expect(fake.browser.watching).toBe(scout.id));
    act(() => fake.browser.frame(scout.id, "AAAA"));
    fireEvent.click(await within(panel).findByRole("button", { name: "Sign in and save" }));
    await within(panel).findByRole("button", { name: "Sign in in the window" });
    act(() => fake.logins.closeWindow(true));
    expect(has()).toEqual([scout.id]);
    await within(panel).findByRole("button", { name: "Sign in and save" });
  });
});

import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { broken, failsThenRetries, renderPart, unknownIsEmpty } from "../../test/loads";
import { LinksPage } from "./LinksPage";

afterEach(cleanup);

const EMPTY = /^No crew talks to another yet/;

describe("the Connections page when the links cannot be read (spec 15.3)", () => {
  test("says so beside the map and tries again", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Ops");
    await failsThenRetries(fake, "links.list", <LinksPage />, "Could not load the connections");
    expect(await screen.findByText(EMPTY)).toBeDefined();
  });

  test("with the links unread, a drag on the map changes none", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const blog = fake.addCrew("Blog");
    // Ops reads Blog's files: a link built from no list would drop that.
    fake.links.add(
      { kind: "crew", crewId: ops.id },
      { kind: "crew", crewId: blog.id },
      {
        read: true,
      },
    );
    fake.failNext("links.list", broken());
    renderPart(fake, <LinksPage />);
    await screen.findByRole("alert");
    const map = screen.getByRole("region", { name: "Map of the crews and their links" });
    fireEvent.pointerDown(within(map).getByRole("button", { name: /^Ops/ }), {
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerEnter(within(map).getByRole("button", { name: /^Blog/ }));
    fireEvent.pointerUp(window);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fake.calls.some((call) => call.method === "links.set")).toBe(false);
    expect(fake.links.all()).toMatchObject([{ talk: false, read: true }]);
  });

  test("a Botloft without links shows the plain empty state", async () => {
    await unknownIsEmpty(new FakeBotloft(), "links.list", <LinksPage />, EMPTY);
  });
});

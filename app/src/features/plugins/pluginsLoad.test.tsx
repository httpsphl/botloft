import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { failsThenRetries, unknownIsEmpty } from "../../test/loads";
import { PluginsPage } from "./PluginsPage";

afterEach(cleanup);

describe("Settings > Plugins when the list cannot be read (spec 15.3)", () => {
  test("says so and tries again, then shows the plugins", async () => {
    const fake = new FakeBotloft();
    fake.plugins.add({ name: "reviewer", description: "Reviews code." });
    await failsThenRetries(fake, "plugins.list", <PluginsPage />, "Could not load the plugins");
    expect(await screen.findByRole("button", { name: /reviewer/ })).toBeDefined();
  });

  test("a Botloft without plugins shows the plain empty state", async () => {
    await unknownIsEmpty(new FakeBotloft(), "plugins.list", <PluginsPage />, /^No plugins found/);
  });
});

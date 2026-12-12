import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { failsThenRetries, unknownIsEmpty } from "../../test/loads";
import { LoginsPage } from "./LoginsPage";

afterEach(cleanup);

describe("Settings > Logins when the list cannot be read (spec 15.3)", () => {
  test("says so and tries again, then shows the logins", async () => {
    const fake = new FakeBotloft();
    fake.logins.add("reddit.com");
    await failsThenRetries(fake, "logins.list", <LoginsPage />, "Could not load the logins");
    expect(await screen.findByText("reddit.com")).toBeDefined();
  });

  test("a Botloft without logins shows the plain empty state", async () => {
    await unknownIsEmpty(new FakeBotloft(), "logins.list", <LoginsPage />, /^No login yet/);
  });
});

import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { failsThenRetries, unknownIsEmpty } from "../../test/loads";
import { SkillsPage } from "./SkillsPage";

afterEach(cleanup);

describe("Settings > Skills when the list cannot be read (spec 15.3)", () => {
  test("says so and tries again, then shows the skills", async () => {
    const fake = new FakeBotloft();
    fake.skills.add({ name: "deploy", description: "Ships the app." });
    await failsThenRetries(fake, "skills.list", <SkillsPage />, "Could not load your skills");
    expect(await screen.findByRole("button", { name: /deploy/ })).toBeDefined();
  });

  test("a Botloft without skills shows the plain empty state", async () => {
    await unknownIsEmpty(new FakeBotloft(), "skills.list", <SkillsPage />, /^No skills found/);
  });
});

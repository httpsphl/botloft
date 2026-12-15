import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { failsThenRetries, unknownIsEmpty } from "../../test/loads";
import { AgentKeys } from "./AgentKeys";

afterEach(cleanup);

function scoutOf() {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  const part = (
    <dl>
      <AgentKeys bot={scout} />
    </dl>
  );
  return { fake, part };
}

describe("an agent's keys when they cannot be read (spec 15.3)", () => {
  test("says so and tries again, then shows the part", async () => {
    const { fake, part } = scoutOf();
    await failsThenRetries(fake, "keys.list", part, "Could not load the keys");
    expect(await screen.findByText(/^No keys yet/)).toBeDefined();
  });

  test("a Botloft without keys shows the plain empty state", async () => {
    const { fake, part } = scoutOf();
    await unknownIsEmpty(fake, "keys.list", part, /^No keys yet/);
  });
});

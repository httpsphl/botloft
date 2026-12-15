import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { failsThenRetries, renderPart, unknownIsEmpty } from "../../test/loads";
import { AllowRules } from "./AllowRules";
import { CrewAccessList } from "./CrewAccessList";

afterEach(cleanup);

function scoutOf() {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  return { fake, scout };
}

const ALWAYS_NONE = /^Nothing yet\. When Scout asks/;
const CREWS_NONE = /^Scout reaches only its own crew/;

describe("an agent's 'Allowed without asking' when it cannot be read (spec 15.3)", () => {
  test("says so and tries again", async () => {
    const { fake, scout } = scoutOf();
    await failsThenRetries(
      fake,
      "rules.list",
      <dl>
        <AllowRules bot={scout} />
      </dl>,
      "Could not load what it may do without asking",
    );
    expect(await screen.findByText(ALWAYS_NONE)).toBeDefined();
  });

  test("a Botloft without rules, or an agent just removed, shows the plain empty state", async () => {
    const { fake, scout } = scoutOf();
    const part = (
      <dl>
        <AllowRules bot={scout} />
      </dl>
    );
    await unknownIsEmpty(fake, "rules.list", part, ALWAYS_NONE);
    cleanup();
    fake.failNext("rules.list", new RpcError(RpcErrorCode.notFound, `bot ${scout.id}`));
    renderPart(fake, part);
    expect(await screen.findByText(ALWAYS_NONE)).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("a failed read never wipes what an event already brought", async () => {
    const { fake, scout } = scoutOf();
    // `rules.list` answers only when the test says so.
    let fail: (error: unknown) => void = () => {};
    const call = fake.call.bind(fake);
    fake.call = ((...args: Parameters<typeof call>) =>
      args[0] === "rules.list"
        ? new Promise((_, reject) => {
            fail = reject;
          })
        : call(...args)) as typeof fake.call;
    renderPart(
      fake,
      <dl>
        <AllowRules bot={scout} />
      </dl>,
    );
    act(() => fake.allow.remember(scout.id, { toolName: "Bash", kind: "command", value: "ls" }));
    await act(async () => fail(new RpcError(RpcErrorCode.internalError, "disk full")));
    expect(screen.queryByText(ALWAYS_NONE)).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("an agent's other crews when they cannot be read (spec 15.3)", () => {
  test("says so and tries again", async () => {
    const { fake, scout } = scoutOf();
    await failsThenRetries(
      fake,
      "crewAccess.list",
      <dl>
        <CrewAccessList bot={scout} />
      </dl>,
      "Could not load the other crews it may reach",
    );
    expect(await screen.findByText(CREWS_NONE)).toBeDefined();
  });

  test("a Botloft without access to other crews shows the plain empty state", async () => {
    const { fake, scout } = scoutOf();
    await unknownIsEmpty(
      fake,
      "crewAccess.list",
      <dl>
        <CrewAccessList bot={scout} />
      </dl>,
      CREWS_NONE,
    );
  });
});

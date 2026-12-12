import { cleanup } from "@testing-library/react";
import { afterEach, describe, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { failsThenRetries, unknownIsEmpty } from "../../test/loads";
import { VersionsDialog } from "./VersionsDialog";

afterEach(cleanup);

function scout() {
  const fake = new FakeBotloft();
  const bot = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  return { fake, dialog: <VersionsDialog bot={bot} kind="instructions" onClose={() => {}} /> };
}

describe("the history of an agent when it cannot be read (spec 15.3)", () => {
  test("the dialog says so, and Try again reads the history", async () => {
    const { fake, dialog } = scout();
    await failsThenRetries(fake, "versions.list", dialog, "Could not load the history");
  });

  test("a Botloft without the call has no changes yet", async () => {
    const { fake, dialog } = scout();
    await unknownIsEmpty(
      fake,
      "versions.list",
      dialog,
      "No changes yet. The history starts the first time the instructions change.",
    );
  });
});

import { cleanup, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { Bot } from "../../lib/protocol.gen";
import { broken, renderPart, unknownMethod } from "../../test/loads";
import { SlashMenu } from "./SlashMenu";
import { useSlashMenu } from "./useSlashMenu";

afterEach(cleanup);

/** The composer's field with its menu, and nothing else. */
function Field({ bot }: { bot: Bot }) {
  const [text, setText] = useState("");
  const { menu } = useSlashMenu(bot, text, setText);
  return (
    <div>
      <input aria-label="Message" value={text} onChange={(event) => setText(event.target.value)} />
      <SlashMenu bot={bot} menu={menu} />
    </div>
  );
}

function scoutOf() {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  fake.skills.slash.set(scout.id, [{ name: "humanizer", description: "", from: "owner" }]);
  renderPart(fake, <Field bot={scout} />);
  const type = (text: string) =>
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: text },
    });
  return { fake, type };
}

describe("the menu of / when the commands cannot be read (spec 15.3)", () => {
  test("says so in one quiet line, and the next opening reads again", async () => {
    const { fake, type } = scoutOf();
    fake.failNext("bots.commands", broken());
    type("/");
    expect(await screen.findByText(/^Could not load the skills/)).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    type("");
    type("/");
    expect(await screen.findByRole("option", { name: /humanizer/ })).toBeDefined();
    expect(screen.queryByText(/^Could not load the skills/)).toBeNull();
  });

  test("a Botloft without the menu shows the plain empty line", async () => {
    const { fake, type } = scoutOf();
    fake.failNext("bots.commands", unknownMethod("bots.commands"));
    type("/");
    expect(await screen.findByText(/^Scout has no skills to run by name yet/)).toBeDefined();
  });
});

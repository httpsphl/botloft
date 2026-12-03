import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { encodeBytes } from "../../lib/base64";
import { FakeBotloft } from "../../lib/fake";
import { FakeHost } from "../../lib/fakeHost";
import type { BotFile, CardBlock } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp } from "../../test/app";

afterEach(cleanup);

const PNG = encodeBytes(new Uint8Array([137, 80, 78, 71, 1, 2, 3]));

async function analyst() {
  const fake = new FakeBotloft();
  const host = new FakeHost();
  const ops = fake.addCrew("Ops");
  const bot = fake.addBot(ops.id, "Analyst", "Crunches numbers");
  fake.setBotState(bot.id, "idle");
  renderApp(fake, host);
  await crewOpened("Ops");
  openBot("Analyst");
  const chat = await screen.findByRole("list", { name: "Messages" });
  const home = fake.files.add(bot.id, "home.png", { data: PNG, folder: "shots" });
  return { fake, host, bot, chat, home };
}

/** A picture block as the daemon keeps it: the file it found. */
const picture = (file: BotFile, caption?: string): CardBlock => ({
  type: "image",
  path: file.path,
  file,
  ...(caption ? { caption } : {}),
});

const gone: BotFile = {
  path: "C:\\Work\\shots\\old.png",
  name: "old.png",
  folder: "shots",
  mediaType: "image/png",
  size: 3,
  modifiedAt: 0,
  writtenByBot: true,
};

describe("pictures in documents", () => {
  test("show in the panel with their caption, and a missing one says so", async () => {
    const { fake, bot, chat, home } = await analyst();
    act(() => {
      fake.cards.document(bot.id, { kind: "report", summary: "The new pages." }, "Pages", [
        picture(home, "The home page"),
        picture(gone),
      ]);
    });
    fireEvent.click(within(chat).getByRole("button", { name: "Open document" }));
    const panel = await screen.findByRole("complementary", { name: "Analyst's document" });
    const image = (await within(panel).findByRole("img", {
      name: "The home page",
    })) as HTMLImageElement;
    expect(image.src).toBe(`data:image/png;base64,${PNG}`);
    expect(within(panel).getByText("The home page", { selector: "figcaption" })).toBeDefined();
    expect(await within(panel).findByText("old.png is not there any more")).toBeDefined();
  });

  test("show in a card too", async () => {
    const { fake, bot, chat, home } = await analyst();
    act(() => {
      fake.cards.show(bot.id, "Screenshot", [picture(home)]);
    });
    const card = within(chat).getByRole("region", { name: "Analyst's card: Screenshot" });
    const image = (await within(card).findByRole("img", { name: "home.png" })) as HTMLImageElement;
    expect(image.src).toContain("data:image/png;base64,");
  });

  test("go inside the saved page", async () => {
    const { fake, host, bot, chat, home } = await analyst();
    act(() => {
      fake.cards.document(bot.id, { kind: "report", summary: "The new pages." }, "Pages", [
        picture(home, "The home page"),
        picture(gone),
      ]);
    });
    fireEvent.click(within(chat).getByRole("button", { name: "Open document" }));
    const panel = await screen.findByRole("complementary", { name: "Analyst's document" });
    fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Web page (HTML)" }));
    await waitFor(() => expect(host.transfers.downloads[0]?.kept).toBe(true));
    const page = new TextDecoder().decode(new Uint8Array(host.transfers.downloads[0]?.bytes ?? []));
    expect(page).toContain(`src="data:image/png;base64,${PNG}"`);
    expect(page).toContain("<figcaption");
    expect(page).toContain("old.png is not there any more");
  });
});

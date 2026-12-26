import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { BotFile } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp } from "../../test/app";
import { isCopyOf, pictureAsked, pictureTitle } from "./picture";

afterEach(cleanup);

function studio() {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Studio");
  const artist = fake.addBot(crew.id, "Artist", "Makes pictures");
  fake.setBotState(artist.id, "busy");
  const ask = (prompt: string, ratio: string | null = null) =>
    fake.chat.tool(artist.id, "GenerateImage", {
      summary: prompt,
      input: JSON.stringify({ prompt, aspect_ratio: ratio }),
    });
  const make = (name: string) =>
    fake.files.add(artist.id, name, { text: "JFIF", folder: "images" });
  const land = (call: ReturnType<typeof ask>, file: BotFile) =>
    fake.chat.finish(call, JSON.stringify({ shown: [file] }));
  return { fake, artist, ask, make, land };
}

async function openArtist(fake: FakeBotloft) {
  renderApp(fake);
  await crewOpened("Studio");
  openBot("Artist");
  await screen.findByRole("list", { name: "Messages" });
}

const frames = () => screen.findByRole("list", { name: "Pictures Artist made" });

describe("a picture being made", () => {
  test("a frame says what is being drawn, and the picture takes its place", async () => {
    const { fake, artist, ask, make, land } = studio();
    const call = ask("A street of bakeries", "16:9");
    await openArtist(fake);
    const list = within(await frames());
    expect(list.getByRole("status").textContent).toBe("Creating the picture");
    expect(list.getByText("A street of bakeries")).toBeDefined();
    const stage = document.querySelector<HTMLElement>(".picture-stage");
    expect(Number.parseFloat(stage?.style.aspectRatio ?? "")).toBeCloseTo(16 / 9);
    // The frame says it is working: no dots under it.
    expect(screen.queryByRole("status", { name: "Working" })).toBeNull();

    act(() => land(call, make("bakery_street_1798302460994.jpg")));
    fireEvent.click(await list.findByRole("button", { name: "See Bakery street bigger" }));
    expect(await screen.findByRole("dialog", { name: "Picture: Bakery street" })).toBeDefined();
    expect(list.queryByText("Creating the picture")).toBeNull();
    expect(list.getByRole("button", { name: "Save as…" })).toBeDefined();

    act(() => {
      fake.chat.turn(artist.id);
      fake.setBotState(artist.id, "idle");
    });
    // It is not shown again under the turn, where what was made is.
    await waitFor(() => expect(fake.calls.some((one) => one.method === "files.list")).toBe(true));
    expect(screen.queryByText("Also made")).toBeNull();
  });

  test("pictures asked for together stand side by side, one that fails is a line", async () => {
    const { fake, ask, make, land } = studio();
    const calls = [ask("One"), ask("Two"), ask("Three")] as const;
    await openArtist(fake);
    const list = await frames();
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    act(() => {
      land(calls[0], make("one.jpg"));
      fake.chat.finish(calls[2], "No capacity.", true);
    });
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(2));
    expect(within(list).getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText("Make a picture")).toBeDefined();
  });

  test("one nobody makes any more stands still and says so", async () => {
    const { fake, artist, ask } = studio();
    ask("A street");
    fake.setBotState(artist.id, "idle");
    await openArtist(fake);
    expect(within(await frames()).getByText("It did not finish")).toBeDefined();
    expect(document.querySelector(".picture-field")?.hasAttribute("data-still")).toBe(true);
  });

  test("the same picture shared again shows once", async () => {
    const { fake, artist, ask, make, land } = studio();
    const file = make("street.jpg");
    land(ask("A street"), file);
    const share = fake.chat.tool(artist.id, "mcp__botloft__share_file", { summary: "street.jpg" });
    fake.chat.finish(share, JSON.stringify({ shown: [{ ...file, path: "C:\\site\\hero.jpg" }] }));
    await openArtist(fake);
    await frames();
    expect(screen.queryByRole("list", { name: "Files shared by Artist" })).toBeNull();
  });
});

describe("what a picture is called and asked as", () => {
  test("its name is what the engine named it by, without the time", () => {
    expect(pictureTitle("orange_kitten_asleep_1798302460994.jpg")).toBe("Orange kitten asleep");
    expect(pictureTitle("a-cute-kitten.png")).toBe("A cute kitten");
    expect(pictureTitle("poster_2026.webp")).toBe("Poster 2026");
    expect(pictureTitle("1798302460994.jpg")).toBe("1798302460994");
  });

  test("its shape is the one asked for, square when nothing says it", () => {
    const asked = (input: string) => pictureAsked({ input, summary: "A street" });
    expect(asked('{"prompt":"A long street","aspect_ratio":"4:3"}')).toEqual({
      prompt: "A long street",
      ratio: 4 / 3,
    });
    expect(asked('{"prompt":"A long street","aspect_ratio":null}').ratio).toBe(1);
    expect(asked('{"prompt":"A long str')).toEqual({ prompt: "A street", ratio: 1 });
  });

  test("a picture to change is told by its name, not by where it is", () => {
    const asked = (prompt: string) =>
      pictureAsked({ input: JSON.stringify({ prompt }), summary: "" }).prompt;
    expect(
      asked("Edit C:\\My agents\\lia\\images\\orange_kitten_1798304806329.jpg: a green cushion."),
    ).toBe("Edit Orange kitten: a green cushion.");
    expect(asked('Mix "/home/lia/images/sea.png" and "/home/lia/images/sky.png"')).toBe(
      'Mix "Sea" and "Sky"',
    );
    expect(asked("A 16:9 street, day/night, saved as street.jpg")).toBe(
      "A 16:9 street, day/night, saved as street.jpg",
    );
  });

  test("a copy is told by its size and kind", () => {
    const file = { path: "a", size: 10, mediaType: "image/jpeg" } as BotFile;
    expect(isCopyOf([file], { ...file, path: "b" })).toBe(true);
    expect(isCopyOf([file], { ...file, size: 11 })).toBe(false);
    expect(isCopyOf([], file)).toBe(false);
  });
});

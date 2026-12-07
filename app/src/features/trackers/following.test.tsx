import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { en } from "../../i18n/en";
import {
  base,
  called,
  cleanAfterEach,
  five,
  following,
  open,
  row,
  rowBox,
  setup,
  timelineOf,
  titled,
} from "./followingSetup";
import { TIMELINE_PAGE } from "./useTimeline";

cleanAfterEach();

describe("the Following tab: the list (spec 49.4)", () => {
  test("only the main assistant has it, with how many are not done", async () => {
    await setup(five);
    await open("Ana");
    expect(await screen.findByRole("tab", { name: "Following (4)" })).toBeTruthy();
    await open("Leo");
    expect(screen.queryByRole("tab", { name: /^Following/ })).toBeNull();
    await open("Scout");
    expect(screen.queryByRole("tab", { name: /^Following/ })).toBeNull();
  });

  test("lists attention first, then active, paused and done, each with its lines", async () => {
    await following(five);
    const list = await screen.findByRole("list", { name: "Things you follow" });
    const titles = within(list)
      .getAllByRole("button")
      .map(
        (button) =>
          /^(Coffee machine|Parcel|Passport deadline|Pool spot|Trip money)/.exec(
            button.textContent ?? "",
          )?.[1],
      );
    expect(titles).toEqual([
      "Coffee machine",
      "Passport deadline",
      "Parcel",
      "Pool spot",
      "Trip money",
    ]);

    const coffee = within(rowBox(/^Coffee machine/));
    expect(coffee.getByText("Needs your attention")).toBeTruthy();
    expect(coffee.getByText("Shopping")).toBeTruthy();
    expect(coffee.getByText("Dropped to R$ 890")).toBeTruthy();
    expect(coffee.getByText(/Changed .*ago.*Checked .*ago/)).toBeTruthy();
    const parcel = within(rowBox(/^Parcel/));
    expect(parcel.queryByText("Needs your attention")).toBeNull();
    expect(parcel.getByText(/Changed .*ago/)).toBeTruthy();
    expect(parcel.getByText(/Next check/)).toBeTruthy();

    expect(within(rowBox(/^Passport deadline/)).getByText("Not checked yet")).toBeTruthy();
    expect(within(rowBox(/^Pool spot/)).getByText(/Paused/)).toBeTruthy();
    expect(within(rowBox(/^Trip money/)).getByText(/Ended/)).toBeTruthy();
  });

  test("with nothing followed it teaches what will appear", async () => {
    await following();
    expect(await screen.findByText("Nothing followed yet")).toBeTruthy();
    for (const example of en.trackers.page.examples) {
      expect(screen.getByText(example)).toBeTruthy();
    }
    expect(screen.queryByRole("list", { name: "Things you follow" })).toBeNull();
  });

  test("each example starts what it says: something to follow, or a goal", async () => {
    await following();
    const examples = en.trackers.page.examples;
    const price = examples[0] ?? "";
    const goal = examples[examples.length - 1] ?? "";
    fireEvent.click(await screen.findByRole("button", { name: price }));
    const follow = await screen.findByRole("dialog", { name: "Follow something new" });
    fireEvent.click(within(follow).getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: goal }));
    expect(await screen.findByRole("dialog", { name: "Set a goal" })).toBeTruthy();
  });
});

describe("the Following tab: an open row and its timeline", () => {
  test("opening one that needs attention marks it seen and shows what it found", async () => {
    const { fake } = await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Coffee machine/ }));
    expect(row(/^Coffee machine/).getAttribute("aria-expanded")).toBe("true");
    await waitFor(() => expect(called(fake, "trackers.seen")).toHaveLength(1));
    // The attention goes once it is seen.
    await waitFor(() =>
      expect(within(rowBox(/^Coffee machine/)).queryByText("Needs your attention")).toBeNull(),
    );

    const box = within(rowBox(/^Coffee machine/));
    expect(await box.findByText("Price is R$ 950")).toBeTruthy();
    expect(box.getByText("The shop's own page")).toBeTruthy();
    // What it checks, and how often, in words.
    expect(box.getByText("Look at Coffee machine")).toBeTruthy();
    expect(box.getByText("Every hour")).toBeTruthy();
    // Newest first.
    const entries = within(timelineOf(/^Coffee machine/))
      .getAllByRole("listitem")
      .map((item) => item.textContent ?? "");
    expect(entries[0]).toContain("Dropped to R$ 890");
    expect(entries[1]).toContain("Price is R$ 950");

    // One open at a time.
    fireEvent.click(row(/^Parcel/));
    expect(row(/^Coffee machine/).getAttribute("aria-expanded")).toBe("false");
    expect(row(/^Parcel/).getAttribute("aria-expanded")).toBe("true");
    expect(called(fake, "trackers.seen")).toHaveLength(1);
  });

  test("an empty timeline says nothing was found yet", async () => {
    await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Passport deadline/ }));
    expect(
      await within(rowBox(/^Passport deadline/)).findByText("Nothing found yet."),
    ).toBeTruthy();
  });

  test("older entries come a page at a time", async () => {
    const { fake } = await following((made, botId) => {
      made.trackers.add(
        base(botId, "Busy", {
          updates: Array.from({ length: TIMELINE_PAGE + 5 }, (_, index) => ({
            text: `Found ${index + 1}`,
            level: "info" as const,
            at: made.now + index,
          })),
        }),
      );
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Busy/ }));
    const box = within(rowBox(/^Busy/));
    await box.findByText(`Found ${TIMELINE_PAGE + 5}`);
    expect(box.queryByText("Found 5")).toBeNull();
    fireEvent.click(box.getByRole("button", { name: "See earlier" }));
    expect(await box.findByText("Found 1")).toBeTruthy();
    expect(box.queryByRole("button", { name: "See earlier" })).toBeNull();
    // One more than is shown is asked for, to know whether to offer the button.
    expect(called(fake, "trackers.updates")[1]?.params).toMatchObject({
      limit: TIMELINE_PAGE + 1,
    });
  });

  test("a new finding arrives in the open timeline", async () => {
    const { fake } = await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    const section = () => timelineOf(/^Parcel/);
    await within(section()).findByText("Nothing found yet.");
    const tracker = titled(fake, "Parcel");
    act(() => {
      fake.now += 1000;
      // The entry's text is not the status, so only a reload can show it.
      fake.trackers.report(tracker?.id ?? "", {
        status: "Out for delivery",
        text: "Left the depot at 14:00",
      });
    });
    expect(await within(section()).findByText("Left the depot at 14:00")).toBeTruthy();
    expect(within(section()).queryByText("Nothing found yet.")).toBeNull();
  });

  test("each entry is marked by its level, and an ending reads Ended once", async () => {
    await following((fake, botId) => {
      fake.trackers.add(
        base(botId, "Levels", {
          updates: [
            { text: "Looked, same as before", level: "info" },
            { text: "Price changed", level: "change" },
            { text: "Now below your limit", level: "attention" },
          ],
        }),
      );
      fake.trackers.add(
        base(botId, "Closed", {
          state: "done",
          updates: [
            { text: "Reached R$ 3,000", level: "done" },
            { text: "", level: "done" },
          ],
        }),
      );
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Levels/ }));
    await within(timelineOf(/^Levels/)).findByText("Price changed");
    // Newest first: attention, change, info; each has its screen-reader label.
    const levels = within(timelineOf(/^Levels/)).getAllByRole("listitem");
    expect(levels.map((item) => item.querySelector(".sr-only")?.textContent)).toEqual([
      `${en.trackers.open.levelAttention}: `,
      `${en.trackers.open.levelChange}: `,
      `${en.trackers.open.levelInfo}: `,
    ]);
    expect(levels[0]?.textContent).toContain("Now below your limit");

    fireEvent.click(row(/^Closed/));
    await within(timelineOf(/^Closed/)).findByText("Ended: Reached R$ 3,000");
    const ended = within(timelineOf(/^Closed/)).getAllByRole("listitem");
    expect(ended).toHaveLength(2);
    for (const item of ended) {
      // No screen-reader-only label: the visible "Ended" already says it.
      expect(item.querySelector(".sr-only")).toBeNull();
      expect(item.textContent?.match(/Ended/g)).toHaveLength(1);
    }
    // With no reason, the word stands alone (newest first).
    expect(ended[0]?.querySelector("p")?.textContent).toBe("Ended");
  });
});

describe("the Following tab: what it checks", () => {
  test("a long request starts folded and unfolds and folds back", async () => {
    const long = `Look at the price of the green kettle. ${"Compare every shop. ".repeat(14)}`;
    expect(long.length).toBeGreaterThan(220);
    await following((fake, botId) => {
      fake.trackers.add(base(botId, "Kettle", { check: long }));
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Kettle/ }));
    const box = within(rowBox(/^Kettle/));
    const more = await box.findByRole("button", { name: "Show more" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    const less = box.getByRole("button", { name: "Show less" });
    expect(less.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(less);
    expect(box.getByRole("button", { name: "Show more" }).getAttribute("aria-expanded")).toBe(
      "false",
    );
  });

  test("a short request has no fold button", async () => {
    await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    const box = within(rowBox(/^Parcel/));
    await box.findByText("Look at Parcel");
    expect(box.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  test("once it is ended its routine is gone: no checks, no schedule, no Edit", async () => {
    await following(five);
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    const box = within(rowBox(/^Parcel/));
    expect(await box.findByText("What it checks")).toBeTruthy();
    expect(box.getByText("How often")).toBeTruthy();
    fireEvent.click(box.getByRole("button", { name: "End" }));
    await waitFor(() => expect(box.queryByText("What it checks")).toBeNull());
    expect(box.queryByText("How often")).toBeNull();
    expect(box.queryByRole("button", { name: "Edit" })).toBeNull();
    // What it found stays.
    expect(box.getByRole("region", { name: "What it found" })).toBeTruthy();
  });
});

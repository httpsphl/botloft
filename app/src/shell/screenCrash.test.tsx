import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../lib/fake";
import { crewOpened, openBot, rail, renderApp, sidebar } from "../test/app";
import { crashesSoFar, expectCrash } from "../test/crashes";

/** What breaks while drawn: an agent's header by its name, the update button, the rail. */
const broken = vi.hoisted(() => ({ agent: "", update: false, rail: false }));

vi.mock("./Rail", async (importOriginal) => {
  const real = await importOriginal<typeof import("./Rail")>();
  return {
    ...real,
    Rail: () => {
      if (broken.rail) {
        throw new TypeError("the rail broke");
      }
      return <real.Rail />;
    },
  };
});

vi.mock("../features/bots/BotHeader", async (importOriginal) => {
  const real = await importOriginal<typeof import("../features/bots/BotHeader")>();
  return {
    ...real,
    BotHeader: (props: Parameters<typeof real.BotHeader>[0]) => {
      if (props.bot.name === broken.agent) {
        throw new TypeError("the header broke");
      }
      return <real.BotHeader {...props} />;
    },
  };
});

vi.mock("../features/updates/UpdateButton", async (importOriginal) => {
  const real = await importOriginal<typeof import("../features/updates/UpdateButton")>();
  return {
    ...real,
    UpdateButton: () => {
      if (broken.update) {
        throw new TypeError("the update button broke");
      }
      return <real.UpdateButton />;
    },
  };
});

beforeEach(() => {
  localStorage.clear();
  broken.agent = "";
  broken.update = false;
  broken.rail = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function crew() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  for (const name of ["Broken", "Fine"]) {
    fake.setBotState(fake.addBot(ops.id, name).id, "idle");
  }
  return fake;
}

const fallback = () => screen.queryByText("This screen could not be shown");

describe("a page that breaks while drawn", () => {
  test("leaves the title bar, the rail and the list, and another agent brings it back", async () => {
    expectCrash();
    broken.agent = "Broken";
    renderApp(crew());
    await crewOpened("Ops");
    openBot("Broken");
    await waitFor(() => expect(fallback()).not.toBeNull());
    expect(screen.getByRole("button", { name: "Minimize" })).toBeDefined();
    expect(sidebar()).toBeDefined();
    expect(rail()).toBeDefined();
    // The focused element went with the page: the keyboard lands on the way back.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("button", { name: "Reload" })).toBeDefined();

    openBot("Fine");
    await screen.findByRole("region", { name: "Chat with Fine" });
    expect(fallback()).toBeNull();
  });

  test("try again draws it afresh once it can be drawn", async () => {
    expectCrash();
    broken.agent = "Broken";
    renderApp(crew());
    await crewOpened("Ops");
    openBot("Broken");
    await waitFor(() => expect(fallback()).not.toBeNull());
    broken.agent = "";
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("region", { name: "Chat with Broken" });
    expect(fallback()).toBeNull();
  });

  test("the area under the title bar that breaks leaves the bar, and try again brings it back", async () => {
    expectCrash();
    broken.rail = true;
    renderApp(crew());
    await waitFor(() => expect(fallback()).not.toBeNull());
    expect(screen.getByRole("button", { name: "Minimize" })).toBeDefined();
    expect(screen.queryByRole("navigation", { name: "Crews" })).toBeNull();
    // The list is gone too: it says nothing about the rest still working.
    expect(screen.getByText(/does not stop what your agents are doing/)).toBeDefined();
    const again = screen.getByRole("button", { name: "Try again" });
    expect(document.activeElement).toBe(again);

    broken.rail = false;
    fireEvent.click(again);
    expect(rail()).toBeDefined();
    expect(sidebar()).toBeDefined();
    expect(fallback()).toBeNull();
  });

  test("a piece of the title bar that breaks only goes missing", async () => {
    expectCrash();
    broken.update = true;
    renderApp(crew());
    await crewOpened("Ops");
    openBot("Fine");
    await screen.findByRole("region", { name: "Chat with Fine" });
    expect(screen.getByRole("button", { name: "Minimize" })).toBeDefined();
    expect(fallback()).toBeNull();
    expect(crashesSoFar().length).toBeGreaterThan(0);
  });
});

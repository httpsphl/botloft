// What an update brought (spec 15.8): told once, by itself, and again from
// Settings > About.

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import packageJson from "../../../package.json";
import { en } from "../../i18n/en";
import { es } from "../../i18n/es";
import { ptBR } from "../../i18n/pt-BR";
import { FakeBotloft } from "../../lib/fake";
import { FakeHost } from "../../lib/fakeHost";
import { crewOpened, renderApp } from "../../test/app";
import { compareVersions, linesOf, unseenNews, versionsUpTo } from "./releases";
import { markVersionSeen, seenVersion } from "./seenVersion";

beforeEach(() => localStorage.removeItem("botloft.newsSeen"));
afterEach(() => {
  cleanup();
  localStorage.removeItem("botloft.newsSeen");
});

async function openOn(version: string | null) {
  const fake = new FakeBotloft();
  fake.addCrew("Ops");
  const host = new FakeHost();
  host.appVersion = version;
  renderApp(fake, host);
  await crewOpened("Ops");
  return fake;
}

const dialog = () => screen.findByRole("dialog", { name: "What's new in Botloft" });
const noDialog = () => screen.queryByRole("dialog") === null;

describe("the news of an update", () => {
  test("open by themselves once, and not again after they are read", async () => {
    markVersionSeen("0.27.0");
    await openOn("0.28.0");
    const news = within(await dialog());
    expect(news.getByRole("heading", { name: "Version 0.28.0" })).toBeDefined();
    expect(news.getByText("Choose what your agents run on")).toBeDefined();
    expect(news.queryByText("Version 0.27.0")).toBeNull();
    // Until the owner closes them, they count as not told.
    expect(seenVersion()).toBe("0.27.0");
    fireEvent.click(news.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(noDialog()).toBe(true));
    expect(seenVersion()).toBe("0.28.0");
    cleanup();
    await openOn("0.28.0");
    expect(noDialog()).toBe(true);
  });

  test("tell every version the owner skipped, newest first", async () => {
    markVersionSeen("0.26.0");
    await openOn("0.28.1");
    const news = within(await dialog());
    const versions = news.getAllByRole("heading", { level: 3 }).map((each) => each.textContent);
    expect(versions).toEqual(["Version 0.28.0", "Version 0.27.0"]);
  });

  test("reach someone who comes from before this screen", async () => {
    await openOn("0.28.0");
    const versions = within(await dialog()).getAllByRole("heading", { level: 3 });
    expect(versions.map((each) => each.textContent)).toEqual(["Version 0.28.0"]);
  });

  test("lead to the place, and count as read", async () => {
    markVersionSeen("0.27.0");
    await openOn("0.28.0");
    fireEvent.click(
      within(await dialog()).getByRole("button", {
        name: "Show me: Choose what your agents run on",
      }),
    );
    const agents = await screen.findByRole("tab", { name: "Agents" });
    expect(agents.getAttribute("aria-selected")).toBe("true");
    await waitFor(() => expect(noDialog()).toBe(true));
    expect(seenVersion()).toBe("0.28.0");
  });

  test("are not told to someone new to Botloft", async () => {
    const host = new FakeHost();
    host.appVersion = "0.28.0";
    const fake = new FakeBotloft();
    renderApp(fake, host);
    expect(await screen.findByRole("heading", { name: "Welcome to Botloft" })).toBeDefined();
    expect(noDialog()).toBe(true);
    expect(seenVersion()).toBe("0.28.0");
  });

  test("stay quiet in a build that is no release, and after going back a version", async () => {
    await openOn(null);
    expect(noDialog()).toBe(true);
    expect(seenVersion()).toBeNull();
    cleanup();
    markVersionSeen("0.28.0");
    await openOn("0.27.0");
    expect(noDialog()).toBe(true);
    expect(seenVersion()).toBe("0.28.0");
  });

  test("are in Settings > About, with the earlier versions folded", async () => {
    markVersionSeen("0.28.0");
    await openOn("0.28.0");
    fireEvent.click(screen.getByRole("button", { name: /Ana Lima/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    fireEvent.click(screen.getByRole("tab", { name: "About" }));
    fireEvent.click(await screen.findByRole("button", { name: "See what's new" }));
    const news = within(await dialog());
    expect(news.getByText("Version 0.28.0").closest("details")).toBeNull();
    expect(news.getByText("Version 0.27.0").closest("details")?.open).toBe(false);
  });
});

describe("the versions", () => {
  test("go by their numbers", () => {
    expect(compareVersions("0.9.0", "0.28.0")).toBeLessThan(0);
    expect(compareVersions("1.0.0", "0.28.3")).toBeGreaterThan(0);
    expect(compareVersions("0.28.0", "0.28.0")).toBe(0);
    expect(versionsUpTo("0.27.4")).toEqual(["0.27.0"]);
    expect(unseenNews("0.28.0", "0.28.0")).toEqual([]);
  });

  test("this one has its news, in every language, each line with its words and icon", () => {
    // A new version is not ready to go out before its news are written.
    expect(Object.keys(en.releases)).toContain(packageJson.version);
    for (const { releases } of [en, ptBR, es]) {
      for (const version of versionsUpTo(null)) {
        const lines = linesOf(version, releases);
        expect(lines.length).toBeGreaterThan(0);
        for (const { icon, title, body } of lines) {
          expect(icon).toBeDefined();
          expect(title.length).toBeGreaterThan(0);
          expect(title.length).toBeLessThanOrEqual(60);
          expect(body.length).toBeLessThanOrEqual(220);
        }
      }
    }
  });
});

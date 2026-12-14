// Settings > Disk space: what Botloft takes by kind of data, and freeing
// only what is safe to free, after asking.

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { setFakeStorage, setFakeStoragePart } from "../../lib/fakeStorage";
import { server } from "../../shell/server";
import { failsThenRetries, unknownIsEmpty } from "../../test/loads";
import { StorageSettings } from "./StorageSettings";
import { cleans, GB, MB, parts, show } from "./storageKit";

afterEach(() => {
  cleanup();
  server.clear();
});

describe("disk space", () => {
  test("shows what Botloft takes, the disk's free room and each kind with its share", async () => {
    const fake = new FakeBotloft();
    setFakeStoragePart(fake, "browsers", 6 * GB, 3 * GB);
    setFakeStoragePart(fake, "folders", 2 * GB);
    setFakeStoragePart(fake, "database", 512 * MB, 20 * MB);
    setFakeStoragePart(fake, "copies", 512 * MB);
    setFakeStoragePart(fake, "restores", 0);
    setFakeStoragePart(fake, "other", 1 * GB);
    setFakeStorage(fake, { disk: { free: 371 * GB, total: 2048 * GB } });
    show(fake);

    const list = await parts();
    expect(screen.getByText("Botloft takes 10.0 GB.")).toBeDefined();
    expect(screen.getByText("Free on the disk: 371 GB of 2.0 TB.")).toBeDefined();
    // Biggest first.
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]?.textContent).toContain("Agents' browsers");
    expect(within(list).getByText("6.0 GB")).toBeDefined();
    expect(within(list).getByText("Conversations and records")).toBeDefined();
    expect(within(list).getAllByText("512 MB")).toHaveLength(2);
    // An empty kind that is not always there gets no row.
    expect(within(list).queryByText("Kept from before a restore")).toBeNull();
    const bar = within(list).getByRole("progressbar", { name: "Agents' browsers" });
    expect(bar.getAttribute("aria-valuenow")).toBe("60");
    expect(within(list).getAllByRole("progressbar")).toHaveLength(5);
  });

  test("clearing temporary files asks first, then says what was freed and what was open", async () => {
    const fake = new FakeBotloft();
    setFakeStoragePart(fake, "browsers", 9 * GB, 5 * GB);
    setFakeStorage(fake, { openBrowsers: 2 });
    show(fake);
    const list = await parts();
    const offer = "Temporary files from sites: 5.0 GB. Clearing them keeps every login.";
    expect(within(list).getByText(offer)).toBeDefined();
    fireEvent.click(within(list).getByRole("button", { name: "Clear temporary files" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Clear the temporary files from sites?",
    });
    expect(cleans(fake)).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear temporary files" }));

    expect(await screen.findByText(/Freed 5\.0 GB\./)).toBeDefined();
    expect(screen.getByText(/2 browsers were not fully cleared: they were in use/)).toBeDefined();
    expect(cleans(fake).map((call) => call.params)).toEqual([{ what: "browserCache" }]);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Clear temporary files" })).toBeNull(),
    );
    expect(within(list).getByText("4.0 GB")).toBeDefined();
  });

  test("tidying up the conversations asks first, then says what was freed", async () => {
    const fake = new FakeBotloft();
    setFakeStoragePart(fake, "database", 88 * MB, 36 * MB);
    show(fake);
    const list = await parts();
    expect(within(list).getByText(/Tidying up frees about 36 MB\./)).toBeDefined();
    fireEvent.click(within(list).getByRole("button", { name: "Tidy up" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Tidy up conversations and records?",
    });
    expect(cleans(fake)).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Tidy up" }));

    expect(await screen.findByText("Freed 36 MB.")).toBeDefined();
    expect(cleans(fake).map((call) => call.params)).toEqual([{ what: "database" }]);
    expect(screen.queryByText(/not fully cleared/)).toBeNull();
  });

  test("offers no cleaning when there is too little to free", async () => {
    const fake = new FakeBotloft();
    setFakeStoragePart(fake, "browsers", 2 * GB, 9 * MB);
    setFakeStoragePart(fake, "database", 40 * MB, 15 * MB);
    show(fake);
    const list = await parts();
    expect(within(list).getByText("Agents' browsers")).toBeDefined();
    expect(within(list).queryByRole("button", { name: "Clear temporary files" })).toBeNull();
    expect(within(list).queryByRole("button", { name: "Tidy up" })).toBeNull();
  });

  test("with too little free room on the disk, tidying up is not offered and the page says why", async () => {
    const fake = new FakeBotloft();
    setFakeStoragePart(fake, "database", 88 * MB, 36 * MB);
    setFakeStorage(fake, { disk: { free: 50 * MB, total: 256 * GB } });
    show(fake);
    const list = await parts();
    expect(
      within(list).getByText(
        /^There is not enough free space on the disk to tidy up now: it needs about 87 MB free\.$/,
      ),
    ).toBeDefined();
    expect(within(list).queryByText(/Tidying up frees about/)).toBeNull();
    expect(within(list).queryByRole("button", { name: "Tidy up" })).toBeNull();
  });

  test("with enough free room, or when the disk cannot say, tidying up is offered", async () => {
    for (const disk of [{ free: 371 * GB, total: 2048 * GB }, null]) {
      const fake = new FakeBotloft();
      setFakeStoragePart(fake, "database", 88 * MB, 36 * MB);
      setFakeStorage(fake, { disk });
      show(fake);
      const list = await parts();
      expect(within(list).getByRole("button", { name: "Tidy up" })).toBeDefined();
      expect(within(list).queryByText(/not enough free space/)).toBeNull();
      cleanup();
    }
  });

  test("lists what each agent takes, and opens a folder left by a gone agent", async () => {
    const fake = new FakeBotloft();
    const agents = Array.from({ length: 14 }, (_, index) => ({
      botId: `bot_${index}`,
      name: `Agent ${index}`,
      archived: index === 0,
      folder: (20 - index) * MB,
      browser: 0,
    }));
    const gone = "C:\\Users\\owner\\Botloft\\Old research";
    setFakeStorage(fake, { agents, leftovers: [{ path: gone, bytes: 312 * MB }] });
    const { host } = show(fake);
    const list = await parts();
    for (const fold of document.querySelectorAll("details")) {
      fold.open = true;
    }

    // Its own block, after the rows: not inside the row of the folders.
    const byAgent = screen.getByRole("list", { name: "By agent" });
    expect(list.contains(byAgent)).toBe(false);
    expect(screen.getByText(/Each line adds the agent's folder and its browser/)).toBeDefined();
    const names = within(byAgent)
      .getAllByRole("listitem")
      .map((row) => row.textContent);
    expect(names).toHaveLength(12);
    expect(names[0]).toBe("Agent 0archived20 MBFolder 20 MB · Browser 0 B");
    expect(screen.getByText("and 2 more")).toBeDefined();

    const leftovers = within(list).getByRole("list", {
      name: "Folders of agents that no longer exist",
    });
    expect(within(leftovers).getByText("312 MB")).toBeDefined();
    fireEvent.click(within(leftovers).getByRole("button", { name: `Open ${gone}` }));
    await waitFor(() => expect(host.opened).toContain(gone));
  });

  test("each agent's line adds its folder and its browser, both shown", async () => {
    const fake = new FakeBotloft();
    const agents = [
      { botId: "bot_a", name: "Scout", archived: false, folder: 1.2 * GB, browser: 1.3 * GB },
    ];
    setFakeStorage(fake, { agents });
    show(fake);
    await parts();
    const byAgent = screen.getByRole("list", { name: "By agent" });
    expect(within(byAgent).getByText("2.5 GB")).toBeDefined();
    expect(within(byAgent).getByText("Folder 1.2 GB · Browser 1.3 GB")).toBeDefined();
  });

  test("a server's folders are not opened here", async () => {
    server.set({ name: "vps-1", port: 45710, tunnel: 45720, token: "device-token" });
    const fake = new FakeBotloft();
    setFakeStorage(fake, { leftovers: [{ path: "/srv/botloft/old", bytes: 312 * MB }] });
    show(fake);
    const list = await parts();
    for (const fold of list.querySelectorAll("details")) {
      fold.open = true;
    }
    expect(within(list).getByText("/srv/botloft/old")).toBeDefined();
    expect(within(list).queryByRole("button", { name: /^Open / })).toBeNull();
    // Nothing says "this computer" about a disk that is the server's.
    expect(document.body.textContent).not.toMatch(/this computer/i);
  });

  test("Measure again asks for a new measurement", async () => {
    const { fake } = show();
    await parts();
    const reads = () => fake.calls.filter((call) => call.method === "storage.usage");
    expect(reads().map((call) => call.params)).toEqual([{}]);
    fireEvent.click(screen.getByRole("button", { name: "Measure again" }));
    await waitFor(() => expect(reads().at(-1)?.params).toEqual({ fresh: true }));
  });

  test("a failed measurement says so, and Try again measures", async () => {
    await failsThenRetries(
      new FakeBotloft(),
      "storage.usage",
      <StorageSettings goToHistory={() => {}} />,
      "Could not measure the space Botloft takes",
    );
  });

  test("a Botloft that cannot measure yet says it plainly", async () => {
    await unknownIsEmpty(
      new FakeBotloft(),
      "storage.usage",
      <StorageSettings goToHistory={() => {}} />,
      /cannot measure its space yet/,
    );
  });
});

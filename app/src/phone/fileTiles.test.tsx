// The files of a conversation on the phone (spec 28.14): what the owner sent
// and what an agent shared show as tiles, a picture with its small version,
// and a tap brings the file from the computer to show, save or share.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
import type { ChatLine, PhoneChatFile, PhoneItem } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { fileKey } from "./files";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);

const line: ChatLine = {
  botId: "bot_1",
  name: "Scout",
  color: "#aabbcc",
  crew: "Ops",
  state: "idle",
  lastReplyAt: 100,
  last: { kind: "reply", text: "All done", tool: null, at: 100 },
};

const receipt: PhoneChatFile = {
  file: { kind: "attachment", attachmentId: "att_1" },
  name: "receipt.pdf",
  mediaType: "application/pdf",
  size: 1200,
};
const chart: PhoneChatFile = {
  file: { kind: "bot_file", botId: "bot_1", path: "out/chart.png" },
  name: "chart.png",
  mediaType: "image/png",
  size: 48_000,
};
const gone: PhoneChatFile = {
  file: { kind: "bot_file", botId: "bot_1", path: "out/old.txt" },
  name: "old.txt",
  mediaType: "text/plain",
  size: 10,
};

async function chat(items: PhoneItem[], setUp?: (phone: FakePhone) => void) {
  const phone = new FakePhone();
  setUp?.(phone);
  phone.receive({ t: "chats", bots: [line], first: true });
  render(<PhoneApp api={phone} />);
  fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
  fireEvent.click(screen.getByRole("button", { name: /Scout/ }));
  await waitFor(() => expect(phone.asked.some((ask) => ask.t === "history")).toBe(true));
  const ask = phone.asked.find((one) => one.t === "history");
  const req = ask?.t === "history" ? ask.req : 0;
  act(() => phone.receive({ t: "history", req, botId: "bot_1", items, more: false, done: true }));
  return phone;
}

const items: PhoneItem[] = [
  {
    kind: "you",
    id: "itm_1",
    at: 1,
    text: "Here is the receipt",
    cut: false,
    files: ["receipt.pdf"],
    attachments: [receipt],
  },
  { kind: "files", id: "itm_2", at: 2, files: [chart, gone] },
];

describe("the files of a conversation", () => {
  test("show as tiles, and a picture brings its small version", async () => {
    const phone = await chat(items, (one) => {
      one.computerFiles[fileKey(chart.file)] = { thumb: "data:image/jpeg;base64,AAAA" };
    });
    const sent = screen.getByRole("list", { name: "Files you sent" });
    expect(within(sent).getByRole("button", { name: "Open receipt.pdf" })).toBeTruthy();
    const shared = screen.getByRole("list", { name: "Files the agent shared" });
    const tile = within(shared).getByRole("button", { name: "Open chart.png" });
    await waitFor(() =>
      expect(tile.querySelector("img")?.getAttribute("src")).toBe("data:image/jpeg;base64,AAAA"),
    );
    // Only the picture asks for a small version.
    const thumbs = phone.asked.filter((ask) => ask.t === "file.get" && ask.thumb);
    expect(thumbs).toHaveLength(1);
    expect(within(shared).getByText(/Text · /)).toBeTruthy();
  });

  test("a picture opens in the sheet, and can be saved", async () => {
    const phone = await chat(items, (one) => {
      one.computerFiles[fileKey(chart.file)] = {
        blob: new Blob([new Uint8Array(48)], { type: "image/png" }),
      };
    });
    fireEvent.click(screen.getByRole("button", { name: "Open chart.png" }));
    const sheet = await screen.findByRole("dialog", { name: "chart.png" });
    const shown = await within(sheet).findByRole("img", { name: "chart.png" });
    expect(shown.getAttribute("src")).toBe("blob:fake/48");
    const save = within(sheet).getByRole("link", { name: "Save" });
    expect(save.getAttribute("download")).toBe("chart.png");
    expect(phone.asked.filter((ask) => ask.t === "file.get" && !ask.thumb)).toHaveLength(1);
  });

  test("a PDF is saved or shared, not shown", async () => {
    // This browser can hand files to other apps.
    Object.defineProperty(navigator, "share", { value: vi.fn(), configurable: true });
    onTestFinished(() => {
      Reflect.deleteProperty(navigator, "share");
    });
    const phone = await chat(items, (one) => {
      one.computerFiles[fileKey(receipt.file)] = {
        blob: new Blob([new Uint8Array(1200)], { type: "application/pdf" }),
      };
    });
    fireEvent.click(screen.getByRole("button", { name: "Open receipt.pdf" }));
    const sheet = await screen.findByRole("dialog", { name: "receipt.pdf" });
    await within(sheet).findByText(/does not show this kind of file/);
    expect(within(sheet).getByRole("link", { name: "Save" }).getAttribute("download")).toBe(
      "receipt.pdf",
    );
    fireEvent.click(within(sheet).getByRole("button", { name: "Share" }));
    expect(phone.calls.some((call) => call.method === "shareFile")).toBe(true);
  });

  test("a file no longer there says so, and is asked again", async () => {
    const phone = await chat(items);
    fireEvent.click(screen.getByRole("button", { name: "Open old.txt" }));
    const sheet = await screen.findByRole("dialog", { name: "old.txt" });
    expect(within(sheet).getByText("Bringing the file from your computer…")).toBeTruthy();
    const asks = () => phone.asked.filter((ask) => ask.t === "file.get" && !ask.thumb);
    await waitFor(() => expect(asks()).toHaveLength(1));
    const ask = asks()[0];
    const req = ask?.t === "file.get" ? ask.req : 0;
    act(() => phone.receive({ t: "file", req, ok: false, reason: "not_found" }));
    expect(within(sheet).getByText("This file is no longer on your computer.")).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(asks()).toHaveLength(2));
  });

  test("from an older computer, the owner's files are names only", async () => {
    await chat([
      { kind: "you", id: "itm_1", at: 1, text: "Here", cut: false, files: ["receipt.pdf"] },
    ]);
    expect(screen.getByText("receipt.pdf")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open receipt.pdf" })).toBeNull();
  });
});

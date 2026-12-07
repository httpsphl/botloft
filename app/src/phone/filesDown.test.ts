// @vitest-environment node
// The computer's files on the phone (spec 28.14): each comes sealed for this
// phone, is checked against its hash, opened in memory only and taken off the
// server. A picture's small version comes inside the sealed answer.

import { afterEach, describe, expect, test, vi } from "vitest";
import vectorsText from "../../../docs/test-vectors/mobile.json?raw";
import type { FromPhone, PhoneFile, PhoneFileRef } from "../lib/protocol.gen";
import { fromB64, openFileDown, SealError, sha256Hex } from "./crypto";
import {
  type BlobUrls,
  type FilesPart,
  FileTalk,
  fileKey,
  KEPT_MAX,
  keptType,
  noFiles,
  shownAs,
  takeFromServer,
} from "./files";

const vectors = JSON.parse(vectorsText);
const decode = new TextDecoder();

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a file the computer sealed for the phone", () => {
  test("opens to the bytes the computer sealed", async () => {
    const plain = await openFileDown(
      fromB64(vectors.fileDown.key),
      fromB64(vectors.fileDown.sealed),
    );
    expect(decode.decode(plain)).toBe(vectors.fileDown.plain);
  });

  test("a file sealed for the computer does not open as one for the phone", async () => {
    // Same key, the other way: the label inside the seal tells them apart.
    await expect(
      openFileDown(fromB64(vectors.file.key), fromB64(vectors.file.sealed)),
    ).rejects.toBeInstanceOf(SealError);
  });
});

describe("what the page shows itself", () => {
  test("pictures, sounds and videos; a page or a drawing is kept as plain bytes", () => {
    expect(shownAs("image/png")).toBe("image");
    expect(shownAs("audio/mpeg")).toBe("audio");
    expect(shownAs("video/mp4")).toBe("video");
    expect(shownAs("image/svg+xml")).toBeNull();
    expect(shownAs("application/pdf")).toBeNull();
    expect(keptType("application/pdf")).toBe("application/pdf");
    expect(keptType("image/svg+xml")).toBe("application/octet-stream");
    expect(keptType("text/html")).toBe("application/octet-stream");
    expect(keptType("image/jpeg")).toBe("image/jpeg");
  });
});

const sealedChart = fromB64(vectors.fileDown.sealed);
const chart: PhoneFile = {
  id: "fil_chart",
  key: vectors.fileDown.key,
  name: "chart.png",
  mediaType: "image/png",
  size: sealedChart.length,
};

/** A server that hands out `body` with `sha`, and keeps what it is asked. */
function server(body: Uint8Array, sha: string | Promise<string>) {
  const asked: { url: string; method: string }[] = [];
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(url), method: init?.method ?? "GET" });
    return new Response(new Uint8Array(body), { headers: { "x-botloft-sha256": await sha } });
  }) as unknown as typeof globalThis.fetch;
  return { asked, on: { origin: "https://cloud.example.org", fetch, token: "tok_phone" } };
}

describe("taking a file from the server", () => {
  test("checks it, opens it and has the server forget it", async () => {
    const { asked, on } = server(sealedChart, sha256Hex(sealedChart));
    const blob = await takeFromServer(on, chart);
    expect(decode.decode(new Uint8Array(await blob.arrayBuffer()))).toBe(vectors.fileDown.plain);
    expect(blob.type).toBe("image/png");
    await vi.waitFor(() =>
      expect(asked).toEqual([
        { url: "https://cloud.example.org/v1/files/fil_chart", method: "GET" },
        { url: "https://cloud.example.org/v1/files/fil_chart", method: "DELETE" },
      ]),
    );
  });

  test("a file that changed on the way is not opened, and stays", async () => {
    const { asked, on } = server(sealedChart, "00".repeat(32));
    await expect(takeFromServer(on, chart)).rejects.toThrow();
    expect(asked.map((one) => one.method)).toEqual(["GET"]);
  });

  test("an id that is not the server's is not asked for", async () => {
    const { asked, on } = server(sealedChart, sha256Hex(sealedChart));
    await expect(takeFromServer(on, { ...chart, id: "../v1/phones" })).rejects.toThrow();
    expect(asked).toEqual([]);
  });
});

const picture: PhoneFileRef = { kind: "bot_file", botId: "bot_1", path: "out/chart.png" };
const receipt: PhoneFileRef = { kind: "attachment", attachmentId: "att_1" };

/** A `FileTalk` over a made-up page: what it sends, and the addresses it makes. */
function harness(download = async (_file: PhoneFile): Promise<Blob> => new Blob(["x"])) {
  let state: FilesPart = { ...noFiles };
  const sent: FromPhone[] = [];
  const dropped: string[] = [];
  let made = 0;
  let online = true;
  const urls: BlobUrls = {
    make: () => {
      made += 1;
      return `blob:${made}`;
    },
    drop: (url) => dropped.push(url),
  };
  const files = new FileTalk(
    () => state,
    (change) => {
      state = { ...state, ...change };
    },
    async (message) => {
      sent.push(message);
      return online;
    },
    download,
    urls,
  );
  const lastReq = () => {
    const ask = sent.at(-1);
    return ask?.t === "file.get" ? ask.req : 0;
  };
  const whole = (name: string, size = 1): PhoneFile => ({
    id: "fil_1",
    key: "k",
    name,
    mediaType: "image/png",
    size,
  });
  return {
    files,
    sent,
    dropped,
    lastReq,
    whole,
    state: () => state,
    offline: () => {
      online = false;
    },
  };
}

describe("a picture's small version", () => {
  test("is asked once, and only a picture address is kept", async () => {
    const h = harness();
    h.files.thumbOf(picture);
    h.files.thumbOf(picture);
    await vi.waitFor(() => expect(h.sent).toHaveLength(1));
    expect(h.sent[0]).toEqual({ t: "file.get", req: 1, file: picture, thumb: true });
    h.files.handle({ t: "file", req: 1, ok: true, thumb: "data:image/jpeg;base64,AAAA" });
    expect(h.state().thumbs[fileKey(picture)]).toBe("data:image/jpeg;base64,AAAA");
    h.files.thumbOf(picture);
    expect(h.sent).toHaveLength(1);

    h.files.thumbOf(receipt);
    await vi.waitFor(() => expect(h.sent).toHaveLength(2));
    h.files.handle({ t: "file", req: 2, ok: true, thumb: "javascript:alert(1)" });
    expect(h.state().thumbs[fileKey(receipt)]).toBeNull();
  });
});

describe("opening a file", () => {
  test("asks for it whole, and it is ready once it came down", async () => {
    const download = vi.fn(async () => new Blob(["chart"], { type: "image/png" }));
    const h = harness(download);
    await h.files.open(picture);
    expect(h.state().opened[fileKey(picture)]).toEqual({ status: "asking" });
    expect(h.sent[0]).toEqual({ t: "file.get", req: 1, file: picture });
    await h.files.open(picture);
    expect(h.sent).toHaveLength(1);

    h.files.handle({ t: "file", req: 1, ok: true, file: h.whole("chart.png") });
    await vi.waitFor(() =>
      expect(h.state().opened[fileKey(picture)]).toEqual({
        status: "ready",
        url: "blob:1",
        name: "chart.png",
        mediaType: "image/png",
        size: 5,
      }),
    );
    expect(download).toHaveBeenCalledOnce();
  });

  test("says why it did not come, and is asked again", async () => {
    const h = harness();
    await h.files.open(receipt);
    h.files.handle({ t: "file", req: 1, ok: false, reason: "not_found" });
    expect(h.state().opened[fileKey(receipt)]).toEqual({ status: "failed", reason: "not_found" });
    await h.files.open(receipt);
    expect(h.sent).toHaveLength(2);
  });

  test("with no connection, it fails at once", async () => {
    const h = harness();
    h.offline();
    await h.files.open(receipt);
    expect(h.state().opened[fileKey(receipt)]).toEqual({ status: "failed", reason: "offline" });
  });

  test("a computer that never answers ends in a failure", async () => {
    vi.useFakeTimers();
    const h = harness();
    await h.files.open(receipt);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(h.state().opened[fileKey(receipt)]).toEqual({ status: "failed", reason: "failed" });
  });

  test("the oldest open file goes when the newest does not fit", async () => {
    // Only the size counts here: no real bytes are kept.
    const big = { size: KEPT_MAX / 2 + 1, type: "image/png" } as Blob;
    const h = harness(async () => big);
    await h.files.open(picture);
    h.files.handle({ t: "file", req: 1, ok: true, file: h.whole("chart.png") });
    await vi.waitFor(() => expect(h.state().opened[fileKey(picture)]?.status).toBe("ready"));
    await h.files.open(receipt);
    h.files.handle({ t: "file", req: 2, ok: true, file: h.whole("receipt.png") });
    await vi.waitFor(() => expect(h.state().opened[fileKey(receipt)]?.status).toBe("ready"));
    expect(h.state().opened[fileKey(picture)]).toBeUndefined();
    expect(h.dropped).toEqual(["blob:1"]);
  });
});

describe("handing a file to another app", () => {
  test("shares the open file by its name, and nothing before it is open", async () => {
    const share = vi.fn(async () => {});
    vi.stubGlobal("navigator", { share, canShare: () => true });
    const h = harness(async () => new Blob(["chart"], { type: "image/png" }));
    expect(await h.files.share(picture)).toBe(false);
    await h.files.open(picture);
    h.files.handle({ t: "file", req: 1, ok: true, file: h.whole("chart.png") });
    await vi.waitFor(() => expect(h.state().opened[fileKey(picture)]?.status).toBe("ready"));
    expect(await h.files.share(picture)).toBe(true);
    const shared = (share.mock.calls[0] as unknown as [{ files: File[] }])[0].files[0];
    expect(shared?.name).toBe("chart.png");
  });
});

describe("locking or leaving", () => {
  test("lets every open file go, and a late answer opens nothing", async () => {
    let finish: (blob: Blob) => void = () => {};
    const late = new Promise<Blob>((done) => {
      finish = done;
    });
    const h = harness(async (file) => (file.name === "late.png" ? late : new Blob(["x"])));
    await h.files.open(picture);
    h.files.handle({ t: "file", req: 1, ok: true, file: h.whole("chart.png") });
    await vi.waitFor(() => expect(h.state().opened[fileKey(picture)]?.status).toBe("ready"));
    await h.files.open(receipt);
    h.files.handle({ t: "file", req: 2, ok: true, file: h.whole("late.png") });

    h.files.dispose();
    expect(h.dropped).toEqual(["blob:1"]);
    expect(h.state()).toEqual(noFiles);
    finish(new Blob(["late"]));
    await late;
    await Promise.resolve();
    expect(h.state()).toEqual(noFiles);
    h.files.handle({ t: "file", req: 2, ok: true, file: h.whole("again.png") });
    expect(h.state()).toEqual(noFiles);
  });
});

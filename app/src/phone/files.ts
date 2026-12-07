// The files of a conversation on the phone (spec 28.14): a file the owner
// sent, or one an agent shared. A picture's small version comes inside a
// sealed answer. The file itself waits on the server, sealed for this phone;
// it is brought down, checked, opened in memory only, and taken off the
// server. What was opened goes when the page locks or the phone leaves.

import type { FromPhone, PhoneFile, PhoneFileRef, ToPhone } from "../lib/protocol.gen";
import { fromB64, openFileDown, sha256Hex } from "./crypto";
import type { FileServer } from "./outgoing";

/** How much of the computer's files stays open here at once; the oldest go first. */
export const KEPT_MAX = 60 * 1024 * 1024;
/** How long an answer may take: a whole file goes up to the server first. */
const WAIT_THUMB = 30_000;
const WAIT_FILE = 120_000;

/** A file asked for whole. */
export type OpenFile =
  | { status: "asking" }
  | { status: "ready"; url: string; name: string; mediaType: string; size: number }
  | { status: "failed"; reason: string };

export interface FilesPart {
  /** Small pictures by `fileKey`; `null` for a file that has none. */
  thumbs: Record<string, string | null>;
  opened: Record<string, OpenFile>;
}

export const noFiles: FilesPart = { thumbs: {}, opened: {} };

/** One name for a file, for the maps. */
export function fileKey(file: PhoneFileRef): string {
  return file.kind === "attachment" ? `a:${file.attachmentId}` : `b:${file.botId}:${file.path}`;
}

/** What the page shows itself: pictures, sounds and videos. */
export function shownAs(mediaType: string): "image" | "audio" | "video" | null {
  if (/^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(mediaType)) {
    return "image";
  }
  const kind = /^(audio|video)\/[\w.+-]+$/.exec(mediaType)?.[1];
  return kind === "audio" || kind === "video" ? kind : null;
}

/**
 * The type the file is kept as here. A page (HTML, SVG and the like) is kept
 * as plain bytes, so nothing can open it as a page of this one, with its keys.
 */
export function keptType(mediaType: string): string {
  return shownAs(mediaType) || mediaType === "application/pdf"
    ? mediaType
    : "application/octet-stream";
}

/** Brings a file down, opened: the server's for the client, made up for the fake. */
export type Download = (file: PhoneFile) => Promise<Blob>;

/** Takes a file from the server: checked against its hash, opened, and removed there. */
export async function takeFromServer(server: FileServer, file: PhoneFile): Promise<Blob> {
  if (!/^fil_[\w-]{1,36}$/.test(file.id)) {
    throw new Error("not a file of the server");
  }
  const url = `${server.origin}/v1/files/${file.id}`;
  const auth = { Authorization: `Bearer ${server.token}` };
  const answer = await server.fetch(url, { headers: auth });
  if (!answer.ok) {
    throw new Error("the file is not on the server");
  }
  const sealed = new Uint8Array(await answer.arrayBuffer());
  if (answer.headers.get("x-botloft-sha256") !== (await sha256Hex(sealed))) {
    throw new Error("the file changed on the way");
  }
  const plain = await openFileDown(fromB64(file.key), sealed);
  // Taken: the server forgets it (it goes on its own in half an hour anyway).
  void server.fetch(url, { method: "DELETE", headers: auth }).catch(() => {});
  return new Blob([plain], { type: keptType(file.mediaType) });
}

interface Asked {
  key: string;
  thumb: boolean;
  timer: ReturnType<typeof setTimeout>;
}

interface Kept {
  url: string;
  blob: Blob;
  name: string;
  mediaType: string;
}

/** Makes and drops the page's addresses for the files (none in a test's DOM). */
export interface BlobUrls {
  make(blob: Blob): string;
  drop(url: string): void;
}

const pageUrls: BlobUrls = {
  make: (blob) => (typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : ""),
  drop: (url) => {
    if (url && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(url);
    }
  },
};

export class FileTalk {
  private req = 0;
  private readonly asked = new Map<number, Asked>();
  private readonly thumbsAsked = new Set<string>();
  /** The files open here, oldest first. */
  private readonly kept = new Map<string, Kept>();

  constructor(
    private readonly get: () => FilesPart,
    private readonly set: (change: Partial<FilesPart>) => void,
    private readonly send: (message: FromPhone) => Promise<boolean>,
    private readonly download: Download,
    private readonly urls: BlobUrls = pageUrls,
  ) {}

  /** Asks for the file's small picture, once. */
  thumbOf(file: PhoneFileRef): void {
    const key = fileKey(file);
    if (key in this.get().thumbs || this.thumbsAsked.has(key)) {
      return;
    }
    this.thumbsAsked.add(key);
    void this.ask(key, file, true).then((sent) => {
      if (!sent) {
        this.thumbsAsked.delete(key);
      }
    });
  }

  /** Asks for the file itself, unless it is open or on its way. */
  async open(file: PhoneFileRef): Promise<void> {
    const key = fileKey(file);
    const now = this.get().opened[key]?.status;
    if (now === "asking" || now === "ready") {
      return;
    }
    this.mark(key, { status: "asking" });
    if (!(await this.ask(key, file, false))) {
      this.mark(key, { status: "failed", reason: "offline" });
    }
  }

  /** Hands the open file to another app of the phone. False if it cannot. */
  async share(file: PhoneFileRef): Promise<boolean> {
    const kept = this.kept.get(fileKey(file));
    if (!kept || typeof navigator === "undefined" || typeof navigator.share !== "function") {
      return false;
    }
    const shared = new File([kept.blob], kept.name, { type: kept.mediaType });
    if (navigator.canShare && !navigator.canShare({ files: [shared] })) {
      return false;
    }
    try {
      await navigator.share({ files: [shared] });
      return true;
    } catch {
      return false;
    }
  }

  private async ask(key: string, file: PhoneFileRef, thumb: boolean): Promise<boolean> {
    this.req += 1;
    const req = this.req;
    const timer = setTimeout(
      () => this.answer({ t: "file", req, ok: false, reason: "failed" }),
      thumb ? WAIT_THUMB : WAIT_FILE,
    );
    this.asked.set(req, { key, thumb, timer });
    const sent = await this.send(
      thumb ? { t: "file.get", req, file, thumb: true } : { t: "file.get", req, file },
    );
    if (!sent) {
      clearTimeout(timer);
      this.asked.delete(req);
    }
    return sent;
  }

  handle(message: ToPhone): boolean {
    if (message.t !== "file") {
      return false;
    }
    this.answer(message);
    return true;
  }

  private answer(message: Extract<ToPhone, { t: "file" }>): void {
    const asked = this.asked.get(message.req);
    if (!asked) {
      return;
    }
    this.asked.delete(message.req);
    clearTimeout(asked.timer);
    if (asked.thumb) {
      this.thumbsAsked.delete(asked.key);
      const thumb = message.ok && message.thumb?.startsWith("data:image/") ? message.thumb : null;
      this.set({ thumbs: { ...this.get().thumbs, [asked.key]: thumb } });
    } else if (message.ok && message.file) {
      void this.take(asked.key, message.file);
    } else {
      this.mark(asked.key, { status: "failed", reason: message.reason ?? "failed" });
    }
  }

  private async take(key: string, file: PhoneFile): Promise<void> {
    let blob: Blob;
    try {
      blob = await this.download(file);
    } catch {
      this.mark(key, { status: "failed", reason: "failed" });
      return;
    }
    // The page locked or left meanwhile.
    if (this.get().opened[key]?.status !== "asking") {
      return;
    }
    const url = this.urls.make(blob);
    this.kept.set(key, { url, blob, name: file.name, mediaType: file.mediaType });
    this.mark(key, {
      status: "ready",
      url,
      name: file.name,
      mediaType: file.mediaType,
      size: blob.size,
    });
    this.makeRoom(key);
  }

  /** The oldest open files go until what is open fits; the newest stays. */
  private makeRoom(newest: string): void {
    let total = 0;
    for (const kept of this.kept.values()) {
      total += kept.blob.size;
    }
    const opened = { ...this.get().opened };
    for (const [key, kept] of this.kept) {
      if (total <= KEPT_MAX || key === newest) {
        break;
      }
      this.urls.drop(kept.url);
      this.kept.delete(key);
      delete opened[key];
      total -= kept.blob.size;
    }
    this.set({ opened });
  }

  private mark(key: string, file: OpenFile): void {
    this.set({ opened: { ...this.get().opened, [key]: file } });
  }

  /** The page locks or the phone leaves: every file opened here goes. */
  dispose(): void {
    for (const kept of this.kept.values()) {
      this.urls.drop(kept.url);
    }
    this.kept.clear();
    for (const asked of this.asked.values()) {
      clearTimeout(asked.timer);
    }
    this.asked.clear();
    this.thumbsAsked.clear();
    this.set({ ...noFiles });
  }
}

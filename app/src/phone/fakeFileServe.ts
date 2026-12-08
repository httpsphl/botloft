// The made-up computer's answer to `file.get` (spec 28.14), for the tests
// and the preview: the files it has come at once.

import type { PhoneFileRef, ToPhone } from "../lib/protocol.gen";
import { fileKey } from "./files";

/** The files on the made-up computer, by `fileKey`, and the downloads by the server's id. */
export type ComputerFiles = Record<string, { thumb?: string; blob?: Blob }>;

/** The answer to `file.get`; `null` for a file it does not have, which a test answers. */
export function servedFile(
  files: ComputerFiles,
  req: number,
  file: PhoneFileRef,
  thumb: boolean,
): ToPhone | null {
  const key = fileKey(file);
  const there = files[key];
  if (!there) {
    return null;
  }
  if (thumb) {
    return there.thumb
      ? { t: "file", req, ok: true, thumb: there.thumb }
      : { t: "file", req, ok: false, reason: "no_thumb" };
  }
  const blob = there.blob ?? new Blob([key]);
  // The download finds the bytes by the server's id.
  const id = `fil_${req}`;
  files[id] = { blob };
  const name = file.kind === "bot_file" ? (file.path.split("/").at(-1) ?? "") : key;
  return {
    t: "file",
    req,
    ok: true,
    file: { id, key: "fake", name, mediaType: blob.type, size: blob.size },
  };
}

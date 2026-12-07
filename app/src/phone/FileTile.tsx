// A file in a conversation on the phone (spec 28.14): a picture shows its
// small version, any other file its kind's mark, with its name, kind and
// size. A tap opens it in a sheet.

import { useEffect, useRef, useState } from "react";
import { fileKind, kindIcon } from "../features/files/kinds";
import { useT } from "../i18n";
import { fileSize } from "../lib/format";
import type { PhoneChatFile } from "../lib/protocol.gen";
import { FileSheet } from "./FileSheet";
import { fileKey, shownAs } from "./files";
import type { PhoneApi, PhoneState } from "./phoneApi";

/** Asks for `file`'s small picture once it comes near the screen. */
function useThumb(file: PhoneChatFile, api: PhoneApi, wanted: boolean) {
  const node = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = node.current;
    if (!wanted || !element) {
      return;
    }
    if (typeof IntersectionObserver !== "function") {
      api.thumbOf(file.file);
      return;
    }
    const watch = new IntersectionObserver(
      (seen) => {
        if (seen.some((one) => one.isIntersecting)) {
          api.thumbOf(file.file);
          watch.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, [wanted, api, file.file]);
  return node;
}

export function FileTile({
  file,
  api,
  state,
}: {
  file: PhoneChatFile;
  api: PhoneApi;
  state: PhoneState;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const picture = shownAs(file.mediaType) === "image";
  const thumb = state.thumbs[fileKey(file.file)];
  const node = useThumb(file, api, picture && thumb === undefined);
  const kind = fileKind(file.mediaType, file.name);
  const Icon = kindIcon(kind);
  const about = `${t.files.kinds[kind]} · ${fileSize(file.size)}`;
  return (
    <>
      <button
        ref={node}
        type="button"
        aria-label={t.phone.files.open(file.name)}
        onClick={() => setOpen(true)}
        className="flex w-full max-w-72 flex-col overflow-hidden rounded-xl border border-line bg-panel text-left active:scale-[0.99]"
      >
        {picture && thumb !== null && (
          <span className="block h-40 w-full bg-line/40">
            {thumb && <img src={thumb} alt="" className="h-full w-full object-cover" />}
          </span>
        )}
        <span className="flex min-h-11 items-center gap-2.5 px-3 py-2">
          <Icon aria-hidden size={20} className="flex-none text-ink-soft" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm">{file.name}</span>
            <span className="text-muted text-xs">{about}</span>
          </span>
        </span>
      </button>
      {open && <FileSheet file={file} api={api} state={state} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The files the agent shared, or the owner sent, one tile each. */
export function FileTiles({
  files,
  label,
  api,
  state,
  mine = false,
}: {
  files: PhoneChatFile[];
  label: string;
  api: PhoneApi;
  state: PhoneState;
  mine?: boolean;
}) {
  return (
    <ul
      aria-label={label}
      className={`flex w-full flex-col gap-2 ${mine ? "items-end" : "items-start"}`}
    >
      {files.map((file) => (
        <li key={fileKey(file.file)} className="flex w-full max-w-72 flex-col">
          <FileTile file={file} api={api} state={state} />
        </li>
      ))}
    </ul>
  );
}

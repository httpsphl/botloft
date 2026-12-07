// A file of a conversation, opened on the phone (spec 28.14): it comes down
// from the computer, sealed, and opens here in memory only. Pictures,
// sounds and videos show in the sheet; any file can be saved, or handed to
// another app of the phone where the browser lets it.

import { Download, Share2 } from "lucide-react";
import { useEffect } from "react";
import { AudioPlayer } from "../features/files/AudioPlayer";
import { fileKind, kindIcon } from "../features/files/kinds";
import { useT } from "../i18n";
import { fileSize } from "../lib/format";
import type { PhoneChatFile } from "../lib/protocol.gen";
import { Callout } from "../ui/Callout";
import { fileKey, shownAs } from "./files";
import { PhoneButton, phoneButtonClass } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { Sheet } from "./shell/Sheet";

/** Whether this browser can hand a file to another app. */
const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

export function FileSheet({
  file,
  api,
  state,
  onClose,
}: {
  file: PhoneChatFile;
  api: PhoneApi;
  state: PhoneState;
  onClose(): void;
}) {
  const t = useT();
  const f = t.phone.files;
  const opened = state.opened[fileKey(file.file)];
  const missing = opened === undefined;
  useEffect(() => {
    // Asked when the sheet opens, and again if it was let go meanwhile.
    if (missing) {
      void api.openFile(file.file);
    }
  }, [missing, api, file.file]);

  const kind = fileKind(file.mediaType, file.name);
  const Icon = kindIcon(kind);
  const about = `${t.files.kinds[kind]} · ${fileSize(file.size)}`;
  const ready = opened?.status === "ready" ? opened : null;
  const footer = ready && (
    <>
      <a href={ready.url} download={file.name} className={phoneButtonClass()}>
        <Download aria-hidden size={18} />
        {f.save}
      </a>
      {canShare() && (
        <PhoneButton onClick={() => void api.shareFile(file.file)}>
          <Share2 aria-hidden size={18} />
          {f.share}
        </PhoneButton>
      )}
    </>
  );

  let body: React.ReactNode;
  if (opened?.status === "failed") {
    body = (
      <div className="flex flex-col gap-3">
        <Callout tone="warn" title={f.reasons[opened.reason] ?? f.reasons.failed ?? ""} />
        <PhoneButton onClick={() => void api.openFile(file.file)}>{f.retry}</PhoneButton>
      </div>
    );
  } else if (!ready) {
    body = (
      <div role="status" className="flex flex-col gap-3">
        <span
          aria-hidden
          className="block h-40 w-full rounded-xl bg-bubble motion-safe:animate-pulse [animation-duration:1.6s]"
        />
        <p className="text-ink-soft">{f.bringing}</p>
      </div>
    );
  } else {
    const shown = shownAs(ready.mediaType);
    body =
      shown === "image" ? (
        <img
          src={ready.url}
          alt={file.name}
          className="max-h-[60vh] w-full rounded-xl bg-panel object-contain"
        />
      ) : shown === "audio" ? (
        <div className="rounded-xl border border-line">
          <AudioPlayer src={ready.url} name={file.name} onFail={() => {}} />
        </div>
      ) : shown === "video" ? (
        // biome-ignore lint/a11y/useMediaCaption: the agent's own videos have no captions
        <video
          src={ready.url}
          controls
          playsInline
          className="max-h-[60vh] w-full rounded-xl bg-black"
        />
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-line p-4">
          <Icon aria-hidden size={32} className="flex-none text-ink-soft" />
          <p className="text-ink-soft">{f.saveOrShare}</p>
        </div>
      );
  }

  return (
    <Sheet title={file.name} onClose={onClose} footer={footer || undefined}>
      <div className="flex flex-col gap-3">
        <p className="text-muted text-sm">{about}</p>
        {body}
      </div>
    </Sheet>
  );
}

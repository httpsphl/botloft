// What a card of a file says under its picture or player (FileCard.tsx,
// PictureFrame.tsx): its name, kind and size, and buttons to open it and
// save a copy anywhere. The card is the `@container` it fits in.

import { Download, ExternalLink } from "lucide-react";
import { useContext } from "react";
import { useT } from "../../i18n";
import { fileSize } from "../../lib/format";
import type { BotFile } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { attempt } from "../../ui/toast";
import { useFileActions } from "../files/fileActions";
import { fileKind, kindIcon } from "../files/kinds";
import { ShowFile } from "../files/showFile";

/** "PDF" from report.pdf; nothing for a name without one. */
function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase() : "";
}

export function FileBar({
  botId,
  file,
  title = file.name,
}: {
  botId: string;
  file: BotFile;
  /** What to call it, in place of the name of the file. */
  title?: string;
}) {
  const t = useT().files;
  const files = useFileActions();
  const showFile = useContext(ShowFile);
  const kind = fileKind(file.mediaType, file.name);
  const Icon = kindIcon(kind);
  const what = [extension(file.name), fileSize(file.size)].filter(Boolean).join(" · ");
  const about = (
    <>
      <span aria-hidden className="file-tile" data-kind={kind}>
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-sm" title={file.path}>
          {title}
        </span>
        <span className="block truncate text-muted text-xs">{what}</span>
      </span>
    </>
  );
  return (
    <div className="flex items-center gap-1 p-1.5">
      {/* Where there is a files panel, the file itself opens its preview. */}
      {showFile ? (
        <button
          type="button"
          aria-label={`${t.previewOne}: ${title}`}
          title={t.previewOne}
          onClick={() => showFile(file.path, file)}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 text-left transition-colors hover:bg-sunken"
        >
          {about}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2.5 p-1">{about}</div>
      )}
      <Button
        variant="ghost"
        size="sm"
        icon={ExternalLink}
        label={t.open}
        onClick={() => attempt(t.failed.open, () => files.open(botId, file))}
      />
      {/* A narrow card keeps the name and drops the words on the button. */}
      <Button
        size="sm"
        icon={Download}
        aria-label={t.save}
        title={t.saveOne(title)}
        onClick={() => attempt(t.failed.save, () => files.save(botId, file))}
      >
        <span className="hidden @[22rem]:inline">{t.save}</span>
      </Button>
    </div>
  );
}

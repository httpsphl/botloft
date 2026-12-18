// One line of the library (spec 51): what it is, its name, and who made it,
// with the agent's face; a click opens it in the page.

import { useT } from "../../i18n";
import { clock, fileSize } from "../../lib/format";
import { placeName } from "../../store/assistants";
import { Badge } from "../../ui/Badge";
import { IconBadge } from "../../ui/ChatCard";
import { TONES } from "../../ui/tone";
import { PlaceMark } from "../assistants/PlaceMark";
import { BotAvatar } from "../bots/BotAvatar";
import { asksForAnswer, KINDS } from "../documents/kinds";
import { useKindLabel } from "../files/FileRow";
import { FileThumb } from "../files/FileThumb";
import { fileKind } from "../files/kinds";
import type { DocumentEntry, Entry, FileEntry } from "./entries";

export function LibraryRow({ entry, onOpen }: { entry: Entry; onOpen(entry: Entry): void }) {
  return (
    <li>
      <button
        type="button"
        data-entry={entry.id}
        onClick={() => onOpen(entry)}
        title={entry.kind === "file" ? entry.file.path : undefined}
        className="flex w-full min-w-0 items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-bubble"
      >
        {entry.kind === "file" ? <FileParts entry={entry} /> : <DocumentParts entry={entry} />}
        <Maker entry={entry} />
      </button>
    </li>
  );
}

function FileParts({ entry: { bot, file, at } }: { entry: FileEntry }) {
  const kind = fileKind(file.mediaType, file.name);
  const label = useKindLabel()(file);
  return (
    <>
      <FileThumb botId={bot.id} file={file} kind={kind} size="row" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-sm">{file.name}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-muted text-xs">
          <span className="file-kind shrink-0 font-medium" data-kind={kind}>
            {label}
          </span>
          <span aria-hidden>·</span>
          <span className="truncate">
            {fileSize(file.size)} · {clock(at)}
          </span>
        </span>
      </span>
    </>
  );
}

function DocumentParts({ entry: { card, doc, at } }: { entry: DocumentEntry }) {
  const t = useT().documents;
  const kind = KINDS[doc.kind];
  const waiting = card.answer?.version !== card.version && asksForAnswer(card);
  return (
    <>
      {/* As wide as a file's tile, so the names line up. */}
      <span className="grid w-9 shrink-0 place-items-center">
        <IconBadge icon={kind.icon} tone={kind.tone} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium text-sm">{card.title}</span>
          {waiting && <Badge tone="warn">{t.awaiting}</Badge>}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-muted text-xs">
          <span className={`shrink-0 font-medium ${TONES[kind.tone].word}`}>
            {t.kinds[doc.kind]}
          </span>
          <span aria-hidden>·</span>
          <span className="truncate">
            {clock(at)} · {doc.summary}
          </span>
        </span>
      </span>
    </>
  );
}

/** The agent who made it and its crew; or the crew's folder it is in. */
function Maker({ entry: { bot, crew, own } }: { entry: Entry }) {
  const t = useT();
  const name = own ? bot.name : t.library.crewFolder(crew.name);
  // The Maker's crew is no place of the owner's (spec 36.2).
  const place = own && crew.system !== "maker" ? placeName(t, crew) : "";
  return (
    <span
      title={place ? `${name} · ${place}` : name}
      className="flex shrink-0 items-center gap-2 text-xs @xl:w-44"
    >
      {own ? (
        <BotAvatar color={bot.color} botId={bot.id} size={24} still />
      ) : (
        <span className="grid size-6 shrink-0 place-items-center">
          <PlaceMark crew={crew} size={20} />
        </span>
      )}
      {/* With little room, the face or the mark says it. */}
      <span className="sr-only min-w-0 @xl:not-sr-only">
        <span className="block truncate text-ink-soft">{name}</span>
        {place && <span className="block truncate text-muted">{place}</span>}
      </span>
    </span>
  );
}

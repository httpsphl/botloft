// Pictures an agent makes (spec 8.4, 15.1): while its engine works on one,
// a frame in the shape it asked for, with dots lit in the agent's color
// (picture-making.css), what is being drawn and for how long; then the
// picture itself, in the same place. Several asked for together stand side
// by side.

import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { useT } from "../../i18n";
import { duration } from "../../lib/format";
import type { Bot, BotFile, ChatItem, ToolItem } from "../../lib/protocol.gen";
import { useArrival } from "../../ui/motion";
import { BotAvatar, moodOf } from "../bots/BotAvatar";
import { OpenBig } from "../files/OpenBig";
import { FileBar } from "./FileBar";
import { FileCard } from "./FileCard";
import { useFileImage } from "./images";
import { pictureAsked, pictureTitle } from "./picture";
import { sharedFiles } from "./shared";

/** The longer side of a picture (rem), alone and beside others. */
const ALONE = 24;
const TOGETHER = 16;
/** Narrower than this, the words under it have no room. */
const NARROWEST = 13;

export function PictureFrames({
  items,
  bot,
  working,
}: {
  items: ChatItem[];
  bot: Bot;
  /** The agent is still in the turn that asked for them. */
  working: boolean;
}) {
  const t = useT().files.picture;
  return (
    <ul aria-label={t.made(bot.name)} className="flex flex-wrap items-start gap-2">
      {items.map((item) =>
        item.body.kind === "tool" ? (
          <Frame
            key={item.id}
            tool={item.body}
            at={item.createdAt}
            bot={bot}
            working={working}
            side={items.length > 1 ? TOGETHER : ALONE}
          />
        ) : null,
      )}
    </ul>
  );
}

function Frame({
  tool,
  at,
  bot,
  working,
  side,
}: {
  tool: ToolItem;
  at: number;
  bot: Bot;
  working: boolean;
  side: number;
}) {
  const arrival = useArrival(at);
  const asked = useMemo(() => pictureAsked(tool), [tool]);
  const file = tool.status === "done" ? sharedFiles(tool)[0] : undefined;
  // Who saw it being made sees it come through; later it is just there.
  const [watched] = useState(file === undefined);
  const [ratio, setRatio] = useState<number | null>(null);
  const [there, setThere] = useState(false);
  const [unseen, setUnseen] = useState(false);
  if (file && unseen) {
    // Too big to show here, or gone since.
    return (
      <li className="max-w-full">
        <FileCard botId={bot.id} file={file} />
      </li>
    );
  }
  const shape = ratio ?? asked.ratio;
  const width = Math.max(NARROWEST, side * Math.min(1, shape));
  return (
    <li
      className={`picture-frame @container flex max-w-full flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-sm ${arrival}`}
      style={{ width: `${width}rem` }}
    >
      <div
        className="picture-stage"
        style={{ aspectRatio: shape, "--bot": bot.color } as CSSProperties}
      >
        {!there && (
          <div aria-hidden className="picture-field" data-still={file || working ? undefined : ""}>
            <div className="picture-lights">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
        {file && (
          <Finished
            botId={bot.id}
            file={file}
            develops={watched}
            onShape={setRatio}
            onThere={() => setThere(true)}
            onUnseen={() => setUnseen(true)}
          />
        )}
      </div>
      {file ? (
        <FileBar botId={bot.id} file={file} title={pictureTitle(file.name)} />
      ) : (
        <Making prompt={asked.prompt} since={at} bot={bot} working={working} />
      )}
    </li>
  );
}

function Finished({
  botId,
  file,
  develops,
  onShape,
  onThere,
  onUnseen,
}: {
  botId: string;
  file: BotFile;
  develops: boolean;
  /** The picture's own shape, once it is known. */
  onShape(ratio: number): void;
  /** It covers the whole frame. */
  onThere(): void;
  onUnseen(): void;
}) {
  const source = useFileImage(botId, file);
  const [developing, setDeveloping] = useState(develops);
  const hidden = source.kind === "none" || source.kind === "missing";
  // biome-ignore lint/correctness/useExhaustiveDependencies: said once
  useEffect(() => {
    if (hidden) {
      onUnseen();
    }
  }, [hidden]);
  if (source.kind !== "ready") {
    return null;
  }
  const title = pictureTitle(file.name);
  return (
    <OpenBig src={source.url} name={title} className="absolute inset-0 block size-full">
      <img
        src={source.url}
        alt={title}
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
          if (naturalWidth && naturalHeight) {
            onShape(naturalWidth / naturalHeight);
          }
          if (!develops) {
            onThere();
          }
        }}
        onAnimationEnd={() => {
          setDeveloping(false);
          onThere();
        }}
        className={`block size-full object-cover ${developing ? "picture-develop" : ""}`}
      />
    </OpenBig>
  );
}

/** What is being drawn, where the finished picture says its name. */
function Making({
  prompt,
  since,
  bot,
  working,
}: {
  prompt: string;
  since: number;
  bot: Bot;
  working: boolean;
}) {
  const t = useT().files.picture;
  return (
    <div className="flex items-center gap-2.5 p-2.5">
      <span className="grid size-8 shrink-0 place-items-center">
        <BotAvatar color={bot.color} botId={bot.id} size={28} mood={moodOf(bot)} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          role="status"
          className={`block w-fit max-w-full truncate font-medium text-sm ${working ? "activity-shine" : ""}`}
        >
          {working ? t.making : t.unfinished}
        </span>
        <span className="block truncate text-muted text-xs" title={prompt}>
          {prompt}
        </span>
      </span>
      {working && <Elapsed since={since} />}
    </div>
  );
}

/** Whole seconds since `since`, counting. */
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <span aria-hidden className="shrink-0 text-muted text-xs tabular-nums">
      {seconds < 60 ? `${seconds} s` : duration(seconds * 1000)}
    </span>
  );
}

// One file of the bot's as a card in its chat (spec 15.1): a picture that
// opens big, a sound or a video that plays right there, or the tile of its
// kind; then its name and what can be done with it (FileBar.tsx). Shared
// files (`share_file`) and what the bot made in a turn use the same card.

import type { BotFile } from "../../lib/protocol.gen";
import { MediaPlayer } from "../files/MediaPlayer";
import { mediaKind } from "../files/media";
import { OpenBig } from "../files/OpenBig";
import { FileBar } from "./FileBar";
import { useFileImage } from "./images";

function Picture({ botId, file }: { botId: string; file: BotFile }) {
  const source = useFileImage(botId, file);
  if (source.kind !== "ready") {
    return null;
  }
  return (
    <OpenBig src={source.url} name={file.name} className="block w-full bg-sunken">
      <img src={source.url} alt={file.name} className="block max-h-56 w-full object-contain" />
    </OpenBig>
  );
}

export function FileCard({ botId, file }: { botId: string; file: BotFile }) {
  const plays = mediaKind(file);
  return (
    <div className="@container flex w-96 max-w-full flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-sm">
      {plays === "video" && <MediaPlayer botId={botId} file={file} kind="video" />}
      {!plays && <Picture botId={botId} file={file} />}
      <FileBar botId={botId} file={file} />
      {plays === "audio" && (
        <div className="border-line border-t">
          <MediaPlayer botId={botId} file={file} kind="audio" />
        </div>
      )}
    </div>
  );
}

// A picture in a card or document (spec 48.3): the bot's file, read when
// the block shows, with its caption under it. One that cannot be read any
// more says so, with its name.

import { ImageOff } from "lucide-react";
import { useContext, useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { BotFile } from "../../lib/protocol.gen";
import { OpenBig } from "../files/OpenBig";
import { ImageSource } from "./imageSource";

type Shown = { kind: "loading" } | { kind: "shown"; src: string } | { kind: "gone" };

export function DocImage({
  path,
  caption,
  file,
}: {
  path: string;
  caption?: string | undefined;
  file?: BotFile | undefined;
}) {
  const t = useT().documents;
  const source = useContext(ImageSource);
  const ready = source && "images" in source ? source.images[path] : undefined;
  const [shown, setShown] = useState<Shown>(
    ready
      ? { kind: "shown", src: ready }
      : source && "images" in source
        ? { kind: "gone" }
        : { kind: "loading" },
  );

  useEffect(() => {
    if (!source || "images" in source || !file) {
      if (!source || !file) {
        setShown({ kind: "gone" });
      }
      return;
    }
    let alive = true;
    source.read(path).then(
      (src) => alive && setShown({ kind: "shown", src }),
      () => alive && setShown({ kind: "gone" }),
    );
    return () => {
      alive = false;
    };
  }, [source, path, file]);

  const name = file?.name ?? path.split(/[\\/]/).pop() ?? path;
  return (
    <figure className="m-0 flex flex-col gap-1.5">
      {shown.kind === "shown" ? (
        <OpenBig src={shown.src} name={name} className="w-full rounded-xl">
          <img
            src={shown.src}
            alt={caption ?? name}
            className="max-h-[32rem] w-full rounded-xl border border-line bg-canvas object-contain"
          />
        </OpenBig>
      ) : shown.kind === "gone" ? (
        <div className="flex items-center gap-2 rounded-xl border border-line border-dashed px-3.5 py-3 text-muted text-sm">
          <ImageOff aria-hidden size={16} className="shrink-0" />
          <span>{t.imageGone(name)}</span>
        </div>
      ) : (
        <div aria-hidden className="h-40 animate-pulse rounded-xl bg-sunken" />
      )}
      {caption && <figcaption className="text-center text-muted text-xs">{caption}</figcaption>}
    </figure>
  );
}

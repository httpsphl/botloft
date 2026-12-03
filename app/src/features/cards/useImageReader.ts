// Reading a bot's pictures for its cards and documents (spec 48.3): the
// same `files.read` the files panel uses, as a data URL.

import { useMemo } from "react";
import type { BotloftApi } from "../../lib/api";
import type { BotId } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import type { ImageSource } from "./imageSource";

/** The picture at `path`, as a data URL. */
export async function readPicture(api: BotloftApi, botId: BotId, path: string): Promise<string> {
  const read = await api.call("files.read", { botId, path });
  return `data:${read.mediaType};base64,${read.data}`;
}

export function useImageReader(botId: BotId): ImageSource {
  const api = useApi();
  return useMemo(() => ({ read: (path: string) => readPicture(api, botId, path) }), [api, botId]);
}

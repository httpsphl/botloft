// Where a card's or document's pictures come from (spec 48.3): read from
// the bot's files in the chat and the reading panel, or already inside the
// saved page (spec 48.6), keyed by the file's path.

import { createContext } from "react";

export type ImageSource =
  | { read(path: string): Promise<string> }
  | { images: Readonly<Record<string, string>> };

export const ImageSource = createContext<ImageSource | null>(null);

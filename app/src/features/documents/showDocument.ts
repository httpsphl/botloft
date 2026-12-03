// How a document's card in the chat opens it in the reading panel (spec
// 48.5). Absent where there is no panel: the document shows whole in the
// chat instead.

import { createContext } from "react";
import type { ChatItem } from "../../lib/protocol.gen";

export const ShowDocument = createContext<((item: ChatItem) => void) | null>(null);

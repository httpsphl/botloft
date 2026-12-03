// A card item in the chat (spec 8.11, 48.5): a document shows as its compact
// card where a reading panel can open it, and whole otherwise; a card
// shows as itself.

import { useContext } from "react";
import type { CardItem, ChatItem } from "../../lib/protocol.gen";
import { AgentCard } from "../cards/AgentCard";
import { DocumentCard } from "./DocumentCard";
import { ShowDocument } from "./showDocument";

export function CardInChat({ item, card, bot }: { item: ChatItem; card: CardItem; bot: string }) {
  const open = useContext(ShowDocument);
  if (card.document && open) {
    return <DocumentCard item={item} card={card} document={card.document} bot={bot} open={open} />;
  }
  return (
    <AgentCard id={item.id} botId={item.botId} card={card} bot={bot} updatedAt={item.updatedAt} />
  );
}

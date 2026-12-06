// The main assistant's own line at the top of the list (spec 49.1), above
// the Maker, whatever the filter: the one the owner talks to most.

import { mainAssistant } from "../../store/assistants";
import { useApp } from "../../store/context";
import { Conversation } from "../crews/SidebarConversation";

export function MainEntry() {
  const main = useApp(mainAssistant);
  const crew = useApp((state) => (main ? state.crews[main.crewId] : undefined));
  if (!main || !crew) {
    return null;
  }
  return (
    <li className="mt-1">
      <ul>
        <Conversation bot={main} crew={crew} />
      </ul>
    </li>
  );
}

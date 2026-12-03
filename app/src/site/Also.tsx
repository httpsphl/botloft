// What else Botloft does, under the cards (spec 39.1): the newer things
// in a few words each, with an icon, as the privacy section shows its own.

import {
  ListChecks,
  type LucideIcon,
  MessagesSquare,
  Network,
  Server,
  UserRound,
  Wand2,
} from "lucide-react";
import type { SiteMessages } from "../i18n/en/site";
import { SectionHead } from "./Sections";

type AlsoKey = keyof SiteMessages["also"]["items"];

const ALSO: readonly { key: AlsoKey; icon: LucideIcon }[] = [
  { key: "conversations", icon: MessagesSquare },
  { key: "tasks", icon: ListChecks },
  { key: "assistants", icon: UserRound },
  { key: "connections", icon: Network },
  { key: "setup", icon: Wand2 },
  { key: "server", icon: Server },
];

export function Also({ t }: { t: SiteMessages }) {
  return (
    <section id="more" className="site-section site-band">
      <div className="site-wrap">
        <SectionHead title={t.also.title} lead={t.also.lead} />
        <ul className="mx-auto grid max-w-5xl gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {ALSO.map(({ key, icon: Icon }) => (
            <li key={key} className="flex gap-4">
              <span className="site-icon shrink-0">
                <Icon size={20} aria-hidden />
              </span>
              <div>
                <h3 className="site-card-title mt-0">{t.also.items[key].title}</h3>
                <p className="site-card-body">{t.also.items[key].body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

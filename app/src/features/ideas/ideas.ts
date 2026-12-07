// The catalog of ideas (spec 49.3): what an agent of Botloft really does,
// as things to ask for. The words live in i18n (`ideas.items`), one entry
// per id; here is what does not change with the language.

import {
  AppWindow,
  BellRing,
  BookOpenText,
  CalendarRange,
  FileSearch,
  FileText,
  FolderCheck,
  FolderSync,
  GraduationCap,
  Inbox,
  Languages,
  type LucideIcon,
  NotebookPen,
  PlaneTakeoff,
  Presentation,
  Radar,
  ReceiptText,
  Repeat2,
  Scale,
  ScrollText,
  Search,
  SquarePen,
  Sunrise,
  Tag,
  TextCursorInput,
  Wallet,
} from "lucide-react";
import type { Messages } from "../../i18n";

export type IdeaId = keyof Messages["ideas"]["items"];
export type IdeaGroup = keyof Messages["ideas"]["groups"];
/** Done once, a routine, or something watched from time to time. */
export type IdeaKind = keyof Messages["ideas"]["kinds"];
/** What the assistant uses for it, told to the owner before it starts. */
export type IdeaNeed = keyof Messages["ideas"]["needs"];

export interface Idea {
  id: IdeaId;
  group: IdeaGroup;
  icon: LucideIcon;
  kind: IdeaKind;
  needs: IdeaNeed[];
}

type Entry = Omit<Idea, "id">;

const CATALOG: Record<IdeaId, Entry> = {
  morningBrief: { group: "day", icon: Sunrise, kind: "routine", needs: ["tools"] },
  inboxSort: { group: "day", icon: Inbox, kind: "routine", needs: ["tools"] },
  meetingPrep: { group: "day", icon: Presentation, kind: "ask", needs: ["tools", "browser"] },
  weekPlan: { group: "day", icon: CalendarRange, kind: "routine", needs: [] },
  remindMe: { group: "day", icon: BellRing, kind: "ask", needs: [] },
  tidyFolder: { group: "computer", icon: FolderSync, kind: "ask", needs: ["files"] },
  findFile: { group: "computer", icon: FileSearch, kind: "ask", needs: ["files"] },
  renameBatch: { group: "computer", icon: TextCursorInput, kind: "ask", needs: ["files"] },
  folderCheck: { group: "computer", icon: FolderCheck, kind: "routine", needs: ["files"] },
  appChore: { group: "computer", icon: AppWindow, kind: "ask", needs: ["desktop"] },
  research: { group: "web", icon: Search, kind: "ask", needs: ["browser"] },
  priceWatch: { group: "web", icon: Tag, kind: "watch", needs: ["browser"] },
  pageWatch: { group: "web", icon: Radar, kind: "watch", needs: ["browser"] },
  compare: { group: "web", icon: Scale, kind: "ask", needs: ["browser"] },
  tripPlan: { group: "web", icon: PlaneTakeoff, kind: "ask", needs: ["browser"] },
  invoices: { group: "money", icon: ReceiptText, kind: "routine", needs: ["files", "tools"] },
  billsDue: { group: "money", icon: Wallet, kind: "routine", needs: ["tools"] },
  statement: { group: "money", icon: ScrollText, kind: "ask", needs: ["files"] },
  subscriptions: { group: "money", icon: Repeat2, kind: "ask", needs: ["files"] },
  formFill: { group: "money", icon: SquarePen, kind: "ask", needs: ["chrome"] },
  language: { group: "learn", icon: Languages, kind: "routine", needs: [] },
  studyPlan: { group: "learn", icon: GraduationCap, kind: "ask", needs: [] },
  summarize: { group: "learn", icon: BookOpenText, kind: "ask", needs: [] },
  habit: { group: "learn", icon: NotebookPen, kind: "routine", needs: [] },
  draft: { group: "learn", icon: FileText, kind: "ask", needs: [] },
};

/** The groups, in the order the page shows them. */
export const GROUPS: IdeaGroup[] = ["day", "computer", "web", "money", "learn"];

/** Every idea, in the catalog's order. */
export const IDEAS: Idea[] = (Object.keys(CATALOG) as IdeaId[]).map((id) => ({
  id,
  ...CATALOG[id],
}));

/** The four offered in an assistant's empty chat: one of each kind of work. */
export const STARTERS: IdeaId[] = ["morningBrief", "tidyFolder", "research", "priceWatch"];

export function ideaOf(id: IdeaId): Idea {
  return { id, ...CATALOG[id] };
}

/** What goes to the chat: the idea in the owner's words, then "ask me first". */
export function startOf(words: Messages["ideas"], id: IdeaId): string {
  return `${words.items[id].start} ${words.before}`;
}

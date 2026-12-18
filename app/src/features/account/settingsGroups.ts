// The parts of Settings (spec 15.1), in the column's four groups with
// their icons, and the name each part shows. Settings and the search's
// "Go to" (spec 8.8) both read them from here, so a new part is one line.

import {
  Archive,
  Bell,
  Bot,
  CircleUserRound,
  DatabaseBackup,
  Gauge,
  HardDrive,
  Info,
  KeyRound,
  KeySquare,
  LifeBuoy,
  LockKeyhole,
  type LucideIcon,
  Palette,
  Plug,
  Puzzle,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import type { Messages } from "../../i18n";
import type { Page } from "./settingsIndex";

export type GroupId = "groupApp" | "groupAgents" | "groupSafety" | "groupAccount";

export interface SettingsGroup {
  id: GroupId;
  pages: { id: Page; icon: LucideIcon }[];
}

const GROUPS: SettingsGroup[] = [
  {
    id: "groupApp",
    pages: [
      { id: "general", icon: SlidersHorizontal },
      { id: "appearance", icon: Palette },
      { id: "alerts", icon: Bell },
    ],
  },
  {
    id: "groupAgents",
    pages: [
      { id: "agents", icon: Bot },
      { id: "maker", icon: WandSparkles },
      { id: "tools", icon: Plug },
      { id: "logins", icon: KeyRound },
      { id: "skills", icon: Sparkles },
      { id: "plugins", icon: Puzzle },
      { id: "keys", icon: KeySquare },
    ],
  },
  {
    id: "groupSafety",
    pages: [
      { id: "permissions", icon: LockKeyhole },
      { id: "security", icon: ShieldCheck },
      { id: "usage", icon: Gauge },
      { id: "backup", icon: DatabaseBackup },
      { id: "storage", icon: HardDrive },
      { id: "archived", icon: Archive },
    ],
  },
  {
    id: "groupAccount",
    pages: [
      { id: "account", icon: CircleUserRound },
      { id: "phone", icon: Smartphone },
      { id: "server", icon: Server },
      { id: "support", icon: LifeBuoy },
      { id: "about", icon: Info },
    ],
  },
];

/**
 * The groups shown. A site login opens a window on the screen where
 * Botloft runs, and a server has none (spec 42.2).
 */
export function settingsGroups(onServer: boolean): SettingsGroup[] {
  return onServer
    ? GROUPS.map((group) => ({
        ...group,
        pages: group.pages.filter((each) => each.id !== "logins"),
      }))
    : GROUPS;
}

/** The icon of a part. */
export function settingsIcon(page: Page): LucideIcon {
  for (const group of GROUPS) {
    const found = group.pages.find((each) => each.id === page);
    if (found) {
      return found.icon;
    }
  }
  return SlidersHorizontal;
}

/** What each part is called, in the current language. */
export function settingsNames(t: Messages, hasMain: boolean): Record<Page, string> {
  const s = t.settings;
  return {
    general: s.general,
    appearance: s.appearance,
    alerts: s.alerts,
    agents: s.agents,
    // Once the main assistant builds the crews, it is no part about the Maker (spec 49.9).
    maker: hasMain ? t.maker.settings.building : t.maker.settings.title,
    account: s.account,
    phone: s.phone,
    server: s.server,
    support: s.support,
    usage: s.usage,
    tools: s.tools,
    logins: s.logins,
    skills: s.skills,
    plugins: s.plugins,
    keys: s.keys,
    permissions: s.permissions,
    backup: s.backup,
    storage: s.storage,
    security: s.security,
    archived: s.archived,
    about: s.about,
  };
}

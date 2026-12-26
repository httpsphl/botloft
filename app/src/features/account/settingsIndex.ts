// What the search in Settings looks through: each setting's name and the
// page it is on, in the words of the current language. Every option of
// every part is here, so the search finds what the owner remembers.

import type { useT } from "../../i18n";
import { SYSTEM } from "../../lib/system";

export type Page =
  | "general"
  | "appearance"
  | "alerts"
  | "agents"
  | "maker"
  | "tools"
  | "logins"
  | "skills"
  | "plugins"
  | "keys"
  | "permissions"
  | "security"
  | "usage"
  | "backup"
  | "storage"
  | "archived"
  | "account"
  | "phone"
  | "server"
  | "support"
  | "about";

export interface Entry {
  page: Page;
  label: string;
}

/** Accents and case do not matter when looking. */
export const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function settingsIndex(t: ReturnType<typeof useT>): Entry[] {
  const s = t.settings;
  const entry = (page: Page, ...labels: string[]): Entry[] =>
    labels.map((label) => ({ page, label }));
  return [
    ...entry(
      "general",
      s.language,
      s.enterSends,
      s.background,
      s.keepWorking,
      s.tray,
      s.startWithSystem(SYSTEM),
      s.openAtSignIn(SYSTEM),
      s.keepAwake,
    ),
    ...entry("appearance", s.theme, s.size, s.lessMotion),
    ...entry(
      "alerts",
      s.notifyNeeds,
      s.notifyDone,
      s.notifyRoutineFailed,
      s.markReplies,
      s.sound,
      s.appSounds,
    ),
    ...entry(
      "agents",
      t.instructions.page,
      t.instructions.label,
      s.followBot,
      s.sleepAfter,
      t.engines.title,
      ...Object.values(t.bots.dialog.agent.engine),
      t.models.updates.label,
      t.models.codexUpdates.label,
      s.defaultAgent,
    ),
    ...entry(
      "maker",
      t.maker.settings.show,
      t.maker.settings.withoutAsking(t.maker.who),
      t.maker.history.open,
      t.maker.claudeAi.open,
    ),
    ...entry("tools", s.tools),
    ...entry("logins", s.logins, t.logins.title, t.logins.signIn),
    ...entry("skills", s.skills, t.skills.title, t.skills.everyone.all),
    ...entry("plugins", s.plugins, t.plugins.title, t.plugins.everyone.all),
    ...entry("keys", s.keys, t.keys.details.title, t.keys.details.add),
    ...entry(
      "permissions",
      s.permissions,
      s.approvalWait,
      t.permissions.tabs.desktop,
      t.permissions.tabs.sites,
      t.permissions.tabs.rules,
      t.permissions.tabs.crews,
      t.chrome.tab,
      t.desktop.grants.real,
      t.desktop.grants.away,
      t.permissions.stopAll,
    ),
    ...entry("security", t.keys.scan.title, t.keys.scan.run),
    ...entry("usage", t.account.usage.title, t.account.usage.costs.title),
    ...entry(
      "backup",
      s.history,
      s.historyKeep,
      t.account.backup.exportTitle,
      t.account.backup.importTitle,
      s.copiesTitle,
      t.account.cloud.auto.title,
    ),
    ...entry(
      "storage",
      t.storage.partsTitle,
      t.storage.browsers.clear,
      t.storage.database.tidy,
      t.storage.byAgent,
      t.storage.leftovers.title,
    ),
    ...entry("archived", s.archived),
    ...entry(
      "account",
      t.account.cloud.title,
      t.account.profile.title,
      t.account.profile.name,
      t.account.profile.photo,
      t.account.cloud.key.title,
    ),
    ...entry("phone", t.account.mobile.title, t.account.mobile.connect),
    ...entry(
      "server",
      t.server.where.title,
      t.server.form.title,
      t.server.devices.title,
      t.server.limits.title,
      t.server.limits.agents,
    ),
    ...entry(
      "support",
      s.support,
      t.support.settings.title,
      t.support.box.noteMessage,
      t.support.box.includeDetails,
      ...s.supportWords,
    ),
    ...entry("about", s.about, s.checkUpdates, t.whatsNew.open, t.engines.marks.title),
  ];
}

/** The entries that match `query`, the page's own name counting too. */
export function search(entries: Entry[], query: string, names: Record<Page, string>): Entry[] {
  const wanted = plain(query);
  if (wanted === "") {
    return [];
  }
  return entries.filter(
    (entry) => plain(entry.label).includes(wanted) || plain(names[entry.page]).includes(wanted),
  );
}

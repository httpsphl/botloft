// Settings (spec 15.1) as a page of its own, the whole window wide: a
// search on top, the parts on the left in four groups (the app, the agents,
// safety and data, the account) and the part open on the right.

import {
  Archive,
  Bell,
  Bot,
  CircleUserRound,
  DatabaseBackup,
  Gauge,
  Info,
  KeyRound,
  KeySquare,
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
import { useEffect, useId, useMemo, useState } from "react";
import { useT } from "../../i18n";
import { mainAssistant } from "../../store/assistants";
import { useApp } from "../../store/context";
import { SearchField } from "../../ui/SearchField";
import { ToolsPage } from "../connections/ToolsPage";
import { KeysSettings } from "../keys/KeysSettings";
import { PastedKeys } from "../keys/PastedKeys";
import { LoginsPage } from "../logins/LoginsPage";
import { MakerSettings } from "../maker/MakerSettings";
import { PermissionsSettings } from "../permissions/PermissionsSettings";
import { PluginsPage } from "../plugins/PluginsPage";
import { SkillsPage } from "../skills/SkillsPage";
import { AboutSettings } from "./AboutSettings";
import { AccountSettings } from "./AccountSettings";
import { AgentsSettings } from "./AgentsSettings";
import { AlertsSettings } from "./AlertsSettings";
import { AppearanceSettings } from "./AppearanceSettings";
import { ApprovalWait } from "./ApprovalWait";
import { ArchivedSettings } from "./ArchivedSettings";
import { BackupSettings } from "./BackupSettings";
import { GeneralSettings } from "./GeneralSettings";
import { HistorySettings } from "./HistorySettings";
import { PhoneSettings } from "./PhoneSettings";
import { ServerSettings } from "./ServerSettings";
import { type Page, plain, search, settingsIndex } from "./settingsIndex";
import { settingsTabKeys, settingsTabs } from "./settingsTabs";
import { UsageSettings } from "./UsageSettings";

type GroupId = "groupApp" | "groupAgents" | "groupSafety" | "groupAccount";

const GROUPS: { id: GroupId; pages: { id: Page; icon: LucideIcon }[] }[] = [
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
      { id: "archived", icon: Archive },
    ],
  },
  {
    id: "groupAccount",
    pages: [
      { id: "account", icon: CircleUserRound },
      { id: "phone", icon: Smartphone },
      { id: "server", icon: Server },
      { id: "about", icon: Info },
    ],
  },
];

export function SettingsPage() {
  const t = useT();
  const s = t.settings;
  // Opened on the Permissions page from an agent's details or panel.
  const permissionsAt = useApp((state) => state.permissionsAt);
  // Or on another part, from elsewhere in the app (an agent's tools, keys).
  const settingsPart = useApp((state) => state.settingsPart);
  const clearSettingsPart = useApp((state) => state.clearSettingsPart);
  const hasMain = useApp((state) => mainAssistant(state) !== undefined);
  const [page, setPage] = useState<Page>(
    permissionsAt ? "permissions" : (settingsPart ?? "general"),
  );
  const [query, setQuery] = useState("");
  const id = useId();
  const names: Record<Page, string> = {
    general: s.general,
    appearance: s.appearance,
    alerts: s.alerts,
    agents: s.agents,
    // Once the main assistant builds the crews, it is no part about the Maker (spec 49.9).
    maker: hasMain ? t.maker.settings.building : t.maker.settings.title,
    account: s.account,
    phone: s.phone,
    server: s.server,
    usage: s.usage,
    tools: s.tools,
    logins: s.logins,
    skills: s.skills,
    plugins: s.plugins,
    keys: s.keys,
    permissions: s.permissions,
    backup: s.backup,
    security: s.security,
    archived: s.archived,
    about: s.about,
  };
  const entries = useMemo(() => settingsIndex(t), [t]);
  const found = search(entries, query, names);
  const searching = plain(query) !== "";
  // A site login opens a window on the screen where Botloft runs, and a
  // server has none (spec 42.2).
  const onServer = useApp((state) => state.system?.server ?? false);
  const shown = onServer
    ? GROUPS.map((group) => ({
        ...group,
        pages: group.pages.filter((each) => each.id !== "logins"),
      }))
    : GROUPS;
  const { pages, stop } = settingsTabs(shown, page);

  useEffect(() => {
    if (permissionsAt) {
      setPage("permissions");
      setQuery("");
    }
  }, [permissionsAt]);
  useEffect(() => {
    if (settingsPart) {
      setPage(settingsPart);
      setQuery("");
      clearSettingsPart();
    }
  }, [settingsPart, clearSettingsPart]);

  const open = (to: Page) => {
    setPage(to);
    setQuery("");
  };

  return (
    <section aria-label={s.title} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 px-5 py-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-semibold text-xl">{s.title}</h1>
          <SearchField
            label={s.search}
            value={query}
            onChange={setQuery}
            className="w-full max-w-xs"
          />
        </header>

        <div className="flex gap-6">
          <nav aria-label={s.pages} className="flex w-48 shrink-0 flex-col gap-0.5 self-start">
            <div
              role="tablist"
              aria-orientation="vertical"
              onKeyDown={(event) => settingsTabKeys(event, pages, open)}
              className="flex flex-col gap-0.5"
            >
              {shown.map((group) => (
                <div
                  key={group.id}
                  role="presentation"
                  className="flex flex-col gap-0.5 pt-4 first:pt-0"
                >
                  <p className="px-2.5 pb-1 font-medium text-muted text-xs">{s[group.id]}</p>
                  {group.pages.map(({ id: each, icon: Icon }) => {
                    const selected = each === page && !searching;
                    return (
                      <button
                        key={each}
                        id={`${id}-${each}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls={`${id}-panel`}
                        tabIndex={each === stop ? 0 : -1}
                        onClick={() => open(each)}
                        className={`flex min-h-9 items-center gap-2.5 rounded-xl px-2.5 py-1 text-left font-medium text-sm transition-colors ${
                          selected
                            ? "bg-bubble text-ink"
                            : "text-ink-soft hover:bg-bubble hover:text-ink"
                        }`}
                      >
                        <Icon aria-hidden size={15} className="shrink-0" />
                        {names[each]}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>

          <div
            id={`${id}-panel`}
            role="tabpanel"
            aria-labelledby={`${id}-${page}`}
            className="flex min-w-0 flex-1 flex-col gap-6"
          >
            {searching ? (
              <Results found={found} query={query} names={names} open={open} />
            ) : (
              <>
                <h2 className="font-semibold text-lg">{names[page]}</h2>
                {page === "general" && <GeneralSettings />}
                {page === "appearance" && <AppearanceSettings />}
                {page === "alerts" && <AlertsSettings />}
                {page === "agents" && <AgentsSettings />}
                {page === "maker" && <MakerSettings />}
                {page === "account" && <AccountSettings />}
                {page === "phone" && <PhoneSettings />}
                {page === "server" && <ServerSettings />}
                {page === "tools" && <ToolsPage />}
                {page === "logins" && <LoginsPage />}
                {page === "skills" && <SkillsPage />}
                {page === "plugins" && <PluginsPage />}
                {page === "keys" && <KeysSettings />}
                {page === "permissions" && (
                  <>
                    <ApprovalWait />
                    <PermissionsSettings />
                  </>
                )}
                {page === "usage" && <UsageSettings />}
                {page === "backup" && (
                  <>
                    <HistorySettings />
                    <BackupSettings goToAccount={() => open("account")} />
                  </>
                )}
                {page === "security" && <PastedKeys />}
                {page === "archived" && <ArchivedSettings />}
                {page === "about" && <AboutSettings />}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Results({
  found,
  query,
  names,
  open,
}: {
  found: ReturnType<typeof search>;
  query: string;
  names: Record<Page, string>;
  open(page: Page): void;
}) {
  const s = useT().settings;
  if (found.length === 0) {
    return <p className="text-muted text-sm">{s.searchNone(query.trim())}</p>;
  }
  return (
    <ul aria-label={s.search} className="flex flex-col divide-y divide-line">
      {found.map((entry) => (
        <li key={`${entry.page}/${entry.label}`}>
          <button
            type="button"
            onClick={() => open(entry.page)}
            className="flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left hover:bg-sunken"
          >
            <span className="font-medium text-sm">{entry.label}</span>
            <span className="text-muted text-xs">{s.searchIn(names[entry.page])}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

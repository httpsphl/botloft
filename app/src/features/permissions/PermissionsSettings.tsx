// Everything the owner let each agent do, in one place (spec 15.1): a part
// of Settings with four tabs (the desktop, the browsers' sites, "Always
// allow" and other crews), every agent or one, each item with its X.

import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { BotId } from "../../lib/protocol.gen";
import type { PermissionsTab } from "../../store/app";
import { placeName } from "../../store/assistants";
import { useApp } from "../../store/context";
import { LoadError } from "../../ui/LoadError";
import { Select } from "../../ui/Select";
import { Tabs, tabId } from "../../ui/Tabs";
import { ChromeTab } from "../chrome/ChromeTab";
import { LinksElsewhere } from "../links/LinksElsewhere";
import { AgentGroups, counted, groupByAgent } from "./AgentGroups";
import { DesktopTab } from "./DesktopTab";
import { CrewAccessRow, RuleRow, SiteRow } from "./rows";
import { usePermissions } from "./usePermissions";

const EVERYONE = "";
/** What needs someone at the screen where Botloft runs (spec 42.2). */
const SCREEN_TABS: readonly PermissionsTab[] = ["desktop", "chrome"];

export function PermissionsSettings() {
  const t = useT();
  const words = t.permissions;
  const { value: all, error, retry } = usePermissions();
  const bots = useApp((state) => state.bots);
  const crews = useApp((state) => state.crews);
  const at = useApp((state) => state.permissionsAt);
  const clearAt = useApp((state) => state.clearPermissionsAt);
  const [chosenTab, setTab] = useState<PermissionsTab>(at?.tab ?? "desktop");
  const [only, setOnly] = useState<BotId | null>(at?.botId ?? null);
  // A server has no screen and no Chrome of the owner's (spec 42.2).
  const onServer = useApp((state) => state.system?.server ?? false);
  const tab = onServer && SCREEN_TABS.includes(chosenTab) ? "sites" : chosenTab;
  // Opened from an agent's details or its desktop panel: there, then done.
  useEffect(() => {
    if (at) {
      setTab(at.tab);
      setOnly(at.botId);
      clearAt();
    }
  }, [at, clearAt]);

  const crewName = (botId: BotId) => placeName(t, crews[bots[botId]?.crewId ?? ""]);
  const agents = Object.values(bots)
    .filter((bot) => bot.archivedAt === null)
    .sort((a, b) => crewName(a.id).localeCompare(crewName(b.id)) || a.name.localeCompare(b.name));
  const desktop = groupByAgent(all?.desktop ?? [], bots, crews, only);
  const sites = groupByAgent(all?.sites ?? [], bots, crews, only);
  const rules = groupByAgent(all?.rules ?? [], bots, crews, only);
  const access = groupByAgent(all?.crewAccess ?? [], bots, crews, only);
  const chrome = groupByAgent(all?.chrome ?? [], bots, crews, only);
  const label = (name: string, count: number) => (count > 0 ? `${name} (${count})` : name);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-soft text-sm leading-relaxed">{words.intro}</p>
      <div className="w-full max-w-xs">
        <Select<BotId>
          label={words.agent}
          value={only ?? EVERYONE}
          options={[
            { value: EVERYONE, label: words.everyone },
            ...agents.map((bot) => ({
              value: bot.id,
              label: [bot.name, crewName(bot.id)].filter(Boolean).join(" · "),
            })),
          ]}
          onChange={(value) => setOnly(value === EVERYONE ? null : value)}
        />
      </div>
      <Tabs<PermissionsTab>
        label={t.settings.permissions}
        tabs={[
          { id: "desktop" as const, label: label(words.tabs.desktop, counted(desktop)) },
          { id: "sites" as const, label: label(words.tabs.sites, counted(sites)) },
          { id: "rules" as const, label: label(words.tabs.rules, counted(rules)) },
          { id: "crews" as const, label: label(words.tabs.crews, counted(access)) },
          { id: "chrome" as const, label: label(t.chrome.short, counted(chrome)) },
        ].filter((each) => !onServer || !SCREEN_TABS.includes(each.id))}
        value={tab}
        onChange={setTab}
      />
      <div role="tabpanel" aria-labelledby={tabId(tab)} className="flex flex-col gap-3">
        {all === null && error !== null && (
          <LoadError title={words.loadFailed} error={error} onRetry={retry} />
        )}
        {all !== null && tab === "desktop" && (
          <DesktopTab groups={desktop} agents={agents} only={only} />
        )}
        {all !== null && tab === "sites" && (
          <>
            <AgentGroups
              groups={sites}
              empty={words.empty.sites}
              keyOf={(site) => site.site}
              row={(_, site) => <SiteRow site={site} />}
            />
            <p className="text-muted text-xs leading-relaxed">{words.sitesModes}</p>
          </>
        )}
        {all !== null && tab === "rules" && (
          <AgentGroups
            groups={rules}
            empty={words.empty.rules}
            keyOf={(rule) => rule.id}
            row={(_, rule) => <RuleRow rule={rule} />}
          />
        )}
        {all !== null && tab === "chrome" && (
          <ChromeTab groups={chrome} grants={all.chrome} agents={agents} only={only} />
        )}
        {all !== null && tab === "crews" && (
          <>
            <AgentGroups
              groups={access}
              empty={words.empty.crews}
              keyOf={(each) => each.id}
              row={(_, each) => <CrewAccessRow access={each} />}
            />
            <LinksElsewhere />
          </>
        )}
      </div>
    </div>
  );
}

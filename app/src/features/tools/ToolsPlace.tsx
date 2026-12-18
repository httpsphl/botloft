// The agents' tools as a place of its own, on the rail (spec 15.1): what
// they can use besides the computer, a tab per kind. Each tab is the same
// page as its part in Settings, which keeps them all.

import { useState } from "react";
import { useT } from "../../i18n";
import { useApp } from "../../store/context";
import { Tabs, tabId } from "../../ui/Tabs";
import { ToolsPage } from "../connections/ToolsPage";
import { LoginsPage } from "../logins/LoginsPage";
import { PluginsPage } from "../plugins/PluginsPage";
import { SkillsPage } from "../skills/SkillsPage";

type Kind = "tools" | "logins" | "skills" | "plugins";

export function ToolsPlace() {
  const t = useT();
  // A site login opens a window on the screen where Botloft runs, and a
  // server has none (spec 42.2).
  const onServer = useApp((state) => state.system?.server ?? false);
  const [kind, setKind] = useState<Kind>("tools");
  const kinds: Kind[] = onServer
    ? ["tools", "skills", "plugins"]
    : ["tools", "logins", "skills", "plugins"];
  const tabs = kinds.map((id) => ({ id, label: t.settings[id] }));
  const shown = kinds.includes(kind) ? kind : "tools";
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="mx-auto w-full max-w-4xl px-5 pt-6 pb-3">
        <h1 className="font-semibold text-xl">{t.settings.tools}</h1>
        <p className="text-muted text-sm">{t.places.tools.lead}</p>
      </header>
      <div className="mx-auto w-full max-w-4xl px-2.5">
        <Tabs
          label={t.places.tools.kinds}
          tabs={tabs}
          value={shown}
          onChange={(next) => setKind(next)}
        />
      </div>
      <div
        key={shown}
        role="tabpanel"
        aria-labelledby={tabId(shown)}
        className="tab-in min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto max-w-4xl px-5 py-5">
          {shown === "tools" && <ToolsPage />}
          {shown === "logins" && <LoginsPage />}
          {shown === "skills" && <SkillsPage />}
          {shown === "plugins" && <PluginsPage />}
        </div>
      </div>
    </div>
  );
}

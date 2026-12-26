// What the owner should know before giving a plugin (spec 41.5): that it
// goes without its downloaded packages or without its mod, runs commands by
// itself, brings programs, leaves its connected tools out and asks for
// settings Botloft does not pass on.

import { TriangleAlert } from "lucide-react";
import { useT } from "../../i18n";
import type { Plugin } from "../../lib/protocol.gen";

type Words = ReturnType<typeof useT>["plugins"]["warnings"];

/** What it runs by itself in the owner's Claude Code: hooks and language
 *  servers. */
function alone(plugin: Plugin): string[] {
  return [...plugin.hooks, ...plugin.languageServers];
}

/** It runs commands by itself in an agent. Without its packages it does not
 *  (spec 41.3). */
export function runsByItself(plugin: Plugin): boolean {
  return !plugin.withoutPackages && alone(plugin).length > 0;
}

interface Warning {
  text: string;
  /** The technical names, in small print. */
  detail?: string;
}

export function warningsOf(plugin: Plugin, words: Words): Warning[] {
  // It is not given to anyone: the dialog says why.
  if (plugin.onlyMods) {
    return [];
  }
  const found: Warning[] = [];
  if (plugin.withoutPackages) {
    found.push({ text: words.packages });
  }
  if (plugin.mods) {
    found.push({ text: words.mods });
  }
  if (alone(plugin).length > 0) {
    found.push({
      text: runsByItself(plugin) ? words.runs : words.quiet,
      detail: words.detail(alone(plugin).join(", ")),
    });
  }
  if (plugin.programs) {
    found.push({ text: words.programs });
  }
  if (plugin.mcpServers.length > 0) {
    found.push({ text: words.tools(plugin.mcpServers.join(", ")) });
  }
  if (plugin.needsSettings) {
    found.push({ text: words.settings });
  }
  return found;
}

export function PluginWarnings({ plugin }: { plugin: Plugin }) {
  const words = useT().plugins.warnings;
  const found = warningsOf(plugin, words);
  if (found.length === 0) {
    return null;
  }
  return (
    <section className="flex flex-col gap-1.5 rounded-xl bg-bubble px-3 py-2">
      <h3 className="flex items-center gap-1.5 font-semibold text-xs">
        <TriangleAlert aria-hidden size={13} className="text-warn" />
        {words.title}
      </h3>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-xs">
        {found.map((each) => (
          <li key={each.text} className="break-words" data-selectable>
            {each.text}
            {each.detail && <span className="block text-muted">{each.detail}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

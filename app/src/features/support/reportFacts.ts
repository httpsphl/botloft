// Gathers what `buildReportText` needs from the app (spec 52.3). It works
// with no store and no daemon connection: the screen of a whole window that
// broke has neither, and then the page and Claude Code's version are just
// absent.

import { useMemo } from "react";
import packageJson from "../../../package.json";
import { currentLocale } from "../../i18n";
import { SYSTEM } from "../../lib/system";
import type { AppState } from "../../store/app";
import { useOptionalApp } from "../../store/storeContext";
import { problems } from "../../ui/problems";
import { buildReportText, type ReportFacts } from "./reportText";

/**
 * The kind of page the owner is on, never a name or an id: `home`, `crew`,
 * `chat`, or the rail's page (`settings`, `library`...). `part` is the part
 * of Settings, which only Settings itself knows (`settings/about`).
 */
export function pageKindOf(
  state: Pick<AppState, "page" | "selectedCrewId" | "selectedBotId">,
  part?: string,
): string {
  if (state.page !== null) {
    return part && state.page === "settings" ? `settings/${part}` : state.page;
  }
  if (state.selectedBotId !== null) {
    return "chat";
  }
  return state.selectedCrewId !== null ? "crew" : "home";
}

/** The theme on screen: `light`, `dark` or `black`. */
function themeNow(): string {
  if (typeof document === "undefined") {
    return "unknown";
  }
  const { theme, shade } = document.documentElement.dataset;
  return shade === "black" ? "black" : (theme ?? "unknown");
}

/** The facts as they are now. `state` is the app store's state, when there is one. */
export function gatherFacts(state: AppState | null = null, part?: string): ReportFacts {
  return {
    version: packageJson.version,
    system: SYSTEM,
    language: currentLocale(),
    theme: themeNow(),
    claude: state?.system?.claudeVersion ?? null,
    page: state ? pageKindOf(state, part) : null,
    problems: problems(),
    at: Date.now(),
  };
}

/**
 * The text of a report as it is when the part opens: the same text is shown
 * and sent, so it does not change under the owner's eyes. Inside the app it
 * knows the page and Claude Code's version; outside, it does not. `part` is
 * the part of Settings the owner is on, when the caller is Settings.
 */
export function useReportText(part?: string): string {
  const page = useOptionalApp<string | null>((state) => pageKindOf(state, part), null);
  const claude = useOptionalApp<string | null>(
    (state) => state.system?.claudeVersion ?? null,
    null,
  );
  return useMemo(() => buildReportText({ ...gatherFacts(), page, claude }), [page, claude]);
}

// The rail at the far left (spec 15.1): the places of the app as icons,
// home, search, routines and the links between crews, then Settings and
// the owner's account at the foot. It stays while the list of crews and
// bots is hidden; Home carries the count of what waits for the owner, the
// same number the home lists.

import { AlarmClock, House, type LucideIcon, Search, Settings, Waypoints } from "lucide-react";
import { AccountArea } from "../features/account/AccountArea";
import { usePendingCount } from "../features/home/pending";
import { useT } from "../i18n";
import type { Page } from "../store/app";
import { useApp } from "../store/context";
import { CountBadge } from "../ui/Badge";
import { prefs } from "./prefs";

function RailButton({
  icon: Icon,
  label,
  hint = label,
  active,
  count = 0,
  countLabel,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  /** The tooltip, when it says more than the name. */
  hint?: string;
  active: boolean;
  count?: number;
  countLabel?: string;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      title={hint}
      onClick={onClick}
      className={`relative grid size-10 place-items-center rounded-xl transition-colors ${
        active ? "bg-sunken text-ink" : "text-muted hover:bg-sunken hover:text-ink"
      }`}
    >
      <Icon aria-hidden size={19} strokeWidth={active ? 2.25 : 1.9} />
      {count > 0 && (
        <span className="absolute -top-1 -right-1">
          <CountBadge tone="warn" count={count} label={countLabel ?? String(count)} />
        </span>
      )}
    </button>
  );
}

export function Rail() {
  const t = useT();
  const words = t.shell.rail;
  const page = useApp((state) => state.page);
  const home = useApp((state) => state.page === null && state.selectedCrewId === null);
  const selectCrew = useApp((state) => state.selectCrew);
  const openPage = useApp((state) => state.openPage);
  const waiting = usePendingCount();
  const go = (to: Exclude<Page, null>) => () => openPage(to);
  return (
    <nav
      aria-label={words.label}
      className="flex w-14 shrink-0 flex-col items-center gap-1 border-line border-r bg-canvas pt-2"
    >
      <RailButton
        icon={House}
        label={words.home}
        hint={waiting > 0 ? words.waiting(waiting) : words.home}
        active={home}
        count={waiting}
        countLabel={words.waiting(waiting)}
        onClick={() => {
          // Home brings the list back too, if it was hidden.
          prefs.sidebar.set(true);
          selectCrew(null);
        }}
      />
      <RailButton
        icon={Search}
        label={t.search.label}
        hint={t.search.open}
        active={page === "search"}
        onClick={go("search")}
      />
      <RailButton
        icon={AlarmClock}
        label={t.routines.page.title}
        active={page === "routines"}
        onClick={go("routines")}
      />
      <RailButton
        icon={Waypoints}
        label={t.links.title}
        active={page === "links"}
        onClick={go("links")}
      />
      <div className="mt-auto flex w-full flex-col items-center gap-1">
        <RailButton
          icon={Settings}
          label={t.settings.title}
          hint={t.settings.open}
          active={page === "settings"}
          onClick={go("settings")}
        />
        <AccountArea />
      </div>
    </nav>
  );
}

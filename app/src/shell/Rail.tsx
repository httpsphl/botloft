// The rail at the far left (spec 15.1): the places of the app as icons.
// Home and Create on top, then the search, the library, routines, the links
// between crews, the agency and the tools, and Settings with the owner's
// account at the foot. It stays while the list of crews and bots is hidden;
// Home carries the count of what waits for the owner, the same number the
// home lists. In a short window they sit closer, and in one too short even
// for that the ones in the middle scroll.

import {
  AlarmClock,
  House,
  LibraryBig,
  type LucideIcon,
  Plug,
  Search,
  Settings,
  Store,
  Waypoints,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { AccountArea } from "../features/account/AccountArea";
import { usePendingCount } from "../features/home/pending";
import { useT } from "../i18n";
import type { Page } from "../store/app";
import { useApp } from "../store/context";
import { CreateMenu } from "./CreateMenu";
import { prefs } from "./prefs";
import { RailButton } from "./RailButton";

interface Place {
  page: Exclude<Page, null>;
  icon: LucideIcon;
  label: string;
  hint?: string;
}

export function Rail() {
  const t = useT();
  const words = t.shell.rail;
  const page = useApp((state) => state.page);
  const home = useApp((state) => state.page === null && state.selectedCrewId === null);
  const selectCrew = useApp((state) => state.selectCrew);
  const openPage = useApp((state) => state.openPage);
  const waiting = usePendingCount();
  const middle = useRef<HTMLDivElement>(null);
  // Opened from elsewhere (Ctrl+K), its icon may be scrolled away.
  useEffect(() => {
    if (page !== null) {
      // jsdom has no scrollIntoView.
      middle.current?.querySelector("[aria-current]")?.scrollIntoView?.({ block: "nearest" });
    }
  }, [page]);
  const places: Place[] = [
    { page: "search", icon: Search, label: t.search.label, hint: t.search.open },
    { page: "library", icon: LibraryBig, label: t.library.title },
    { page: "routines", icon: AlarmClock, label: t.routines.page.title },
    { page: "links", icon: Waypoints, label: t.links.title },
    { page: "agency", icon: Store, label: t.catalog.title },
    { page: "tools", icon: Plug, label: t.settings.tools },
  ];
  return (
    <nav
      aria-label={words.label}
      className="flex w-14 shrink-0 flex-col items-center gap-1 border-line border-r bg-canvas pt-2 short:gap-0"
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
      <CreateMenu />
      <div
        ref={middle}
        className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto overflow-x-hidden [scrollbar-width:none] short:gap-0 [&::-webkit-scrollbar]:hidden"
      >
        {places.map((place) => (
          <RailButton
            key={place.page}
            icon={place.icon}
            label={place.label}
            {...(place.hint && { hint: place.hint })}
            active={page === place.page}
            onClick={() => openPage(place.page)}
          />
        ))}
      </div>
      <RailButton
        icon={Settings}
        label={t.settings.title}
        hint={t.settings.open}
        active={page === "settings"}
        onClick={() => openPage("settings")}
      />
      <AccountArea />
    </nav>
  );
}

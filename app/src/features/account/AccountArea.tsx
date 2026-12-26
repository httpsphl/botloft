// The owner at the foot of the rail, like the account corner of a chat
// app: their initial, and a menu with their name and Claude plan, usage,
// settings, language, what's new and help (spec 15.1).

import {
  ChartColumn,
  Check,
  ChevronRight,
  CircleHelp,
  Languages,
  Settings,
  Sparkles,
} from "lucide-react";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { LOCALES, setLocaleChoice, systemLocale, useLocale, useT } from "../../i18n";
import type { ClaudeAccount } from "../../lib/protocol.gen";
import { useApp, useHost } from "../../store/context";
import { POPOVER, POPOVER_ITEM } from "../../ui/surface";
import { attempt } from "../../ui/toast";
import { useDismiss } from "../../ui/useDismiss";
import { useAccountPhoto } from "./useAccountPhoto";

const RELEASES = "https://github.com/httpsphl/botloft/releases";
const HELP = "https://github.com/httpsphl/botloft#readme";

/** "max" reads "Max"; an unknown plan keeps its words. */
function planName(plan: string): string {
  const words = plan.replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function AccountArea() {
  const a = useT().account;
  const account = useApp((state) => state.system?.account ?? null);
  // Only where agents may run on it: it is Claude's plan the line shows.
  const signedOut = useApp(
    (state) =>
      state.system?.claudeSignedIn === false && state.system.enabledAgents.includes("claude"),
  );
  const [open, setOpen] = useState(false);
  const openPage = useApp((state) => state.openPage);
  const openSettingsPart = useApp((state) => state.openSettingsPart);
  const root = useRef<HTMLDivElement>(null);
  // The account's picture, on every computer of the account (spec 47.6).
  const photo = useAccountPhoto();

  useDismiss(
    open,
    root,
    useCallback(() => setOpen(false), []),
  );

  const name = account?.name.trim() || "Botloft";
  const detail = describe(account?.claude ?? null, signedOut, a);
  // Usage and costs is a part of Settings (spec 15.1).
  const show = (which: "usage" | "settings") => {
    setOpen(false);
    if (which === "settings") {
      openPage("settings");
    } else {
      openSettingsPart("usage");
    }
  };

  return (
    <div ref={root} className="relative flex shrink-0 justify-center py-2">
      {open && (
        <AccountMenu
          name={name}
          detail={detail}
          email={account?.claude?.email ?? null}
          onShow={show}
          onClose={() => setOpen(false)}
        />
      )}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={a.open(name)}
        title={detail ? `${name} · ${detail}` : name}
        onClick={() => setOpen(!open)}
        className={`grid size-10 place-items-center rounded-xl hover:bg-sunken ${open ? "bg-sunken" : ""}`}
      >
        {photo.url ? (
          <img
            src={photo.url}
            alt=""
            aria-hidden
            className="h-8 w-8 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-semibold text-canvas text-sm"
          >
            {Array.from(name)[0]?.toUpperCase()}
          </span>
        )}
      </button>
    </div>
  );
}

function describe(
  claude: ClaudeAccount | null,
  signedOut: boolean,
  a: ReturnType<typeof useT>["account"],
): string {
  if (claude?.plan) {
    return a.plan(planName(claude.plan));
  }
  return claude?.organization ?? claude?.email ?? (signedOut ? a.notSignedIn : "");
}

function AccountMenu({
  name,
  detail,
  email,
  onShow,
  onClose,
}: {
  name: string;
  detail: string;
  email: string | null;
  onShow(which: "usage" | "settings"): void;
  onClose(): void;
}) {
  const t = useT();
  const m = t.account.menu;
  const host = useHost();
  const { choice } = useLocale();
  const [languages, setLanguages] = useState(false);
  const systemName = LOCALES.find((entry) => entry.id === systemLocale())?.name ?? "English";
  const open = (url: string) => {
    onClose();
    return attempt(m.openFailed, () => host.openUrl(url));
  };

  return (
    <div
      role="menu"
      aria-label={name}
      className={`absolute bottom-2 left-full ml-1 w-64 origin-bottom-left ${POPOVER}`}
    >
      <div className="px-2.5 pt-1.5 pb-2">
        <p className="truncate font-medium text-sm">{name}</p>
        {detail && <p className="truncate text-muted text-xs">{detail}</p>}
        {email && (
          <p className="truncate text-muted text-xs" data-selectable>
            {email}
          </p>
        )}
      </div>
      <Item icon={ChartColumn} onClick={() => onShow("usage")}>
        {m.usage}
      </Item>
      <Item icon={Settings} onClick={() => onShow("settings")}>
        {m.settings}
      </Item>
      <div className="relative">
        <Item
          icon={Languages}
          onClick={() => setLanguages(!languages)}
          expanded={languages}
          trailing={<ChevronRight aria-hidden size={14} className="text-muted" />}
        >
          {m.language}
        </Item>
        {languages && (
          <div
            role="menu"
            aria-label={m.language}
            className={`absolute bottom-0 left-full ml-2 min-w-56 origin-bottom-left ${POPOVER}`}
          >
            {[{ id: "system" as const, name: t.shell.language.system(systemName) }, ...LOCALES].map(
              (entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={choice === entry.id}
                  onClick={() => setLocaleChoice(entry.id)}
                  className={`h-8 whitespace-nowrap ${POPOVER_ITEM}`}
                >
                  <Check aria-hidden size={14} className={choice === entry.id ? "" : "invisible"} />
                  {entry.name}
                </button>
              ),
            )}
          </div>
        )}
      </div>
      <div className="mx-1 my-1 border-line border-t" />
      <Item icon={Sparkles} onClick={() => open(RELEASES)}>
        {m.whatsNew}
      </Item>
      <Item icon={CircleHelp} onClick={() => open(HELP)}>
        {m.help}
      </Item>
    </div>
  );
}

function Item({
  icon: Icon,
  onClick,
  expanded,
  trailing,
  children,
}: {
  icon: typeof Settings;
  onClick(): void;
  expanded?: boolean;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      aria-haspopup={expanded === undefined ? undefined : "menu"}
      aria-expanded={expanded}
      onClick={onClick}
      className={`h-8 text-ink ${POPOVER_ITEM}`}
    >
      <Icon aria-hidden size={14} className="text-ink-soft" />
      <span className="flex-1">{children}</span>
      {trailing}
    </button>
  );
}

import {
  Archive,
  Hand,
  Hourglass,
  KeyRound,
  LoaderCircle,
  Moon,
  Pause,
  Power,
  RotateCw,
} from "lucide-react";
import { useState } from "react";
import { type Messages, t, useT } from "../../i18n";
import type { BotState } from "../../lib/protocol.gen";
import { TONES, type Tone as ToneName } from "../../ui/tone";
import { type StateIcon, WorkingIcon } from "./StateIcons";
import { standbyOf, type Waits } from "./standby";

type Tone = Exclude<ToneName, "accent">;

export interface StateView {
  label: string;
  tone: Tone;
  /** None for idle: a bot doing nothing is free, which needs no badge. */
  icon: StateIcon | null;
  spin?: boolean;
  /** One sentence on what the state means for the owner. */
  hint: string;
}

/** How a state looks; its words come from the current language. */
type Look = Omit<StateView, "label" | "hint">;

const looks: Record<BotState, Look> = {
  offline: { tone: "quiet", icon: Power },
  launching: { tone: "work", icon: LoaderCircle, spin: true },
  idle: { tone: "ok", icon: null },
  // Asleep reads as free in the lists; the chat's header says it (spec 7.7).
  sleeping: { tone: "quiet", icon: null },
  busy: { tone: "work", icon: WorkingIcon },
  needs_approval: { tone: "warn", icon: Hand },
  rate_limited: { tone: "warn", icon: Hourglass },
  auth_error: { tone: "danger", icon: KeyRound },
  backoff: { tone: "warn", icon: RotateCw },
  archived: { tone: "quiet", icon: Archive },
};

const pausedLook: Look = { tone: "quiet", icon: Pause };
/** Free, but a wait of a known length brings it back by itself (spec 7.11). */
const standbyLook: Look = { tone: "work", icon: Hourglass };

/**
 * How a bot's state reads in the UI. Paused and stopped reads as paused.
 * Components pass the messages from `useT()` so they follow a language
 * change; other callers get the current language.
 */
export function stateView(bot: Waits, crewPaused = false, messages: Messages = t()): StateView {
  const words = messages.bots.states;
  if ((bot.paused || crewPaused) && bot.state === "offline") {
    return { ...pausedLook, ...words.paused };
  }
  if (standbyOf(bot, crewPaused)?.until != null) {
    return { ...standbyLook, ...messages.standby.state };
  }
  return { ...looks[bot.state], ...words[bot.state] };
}

export function BotStateBadge({
  bot,
  crewPaused,
  compact = false,
  sleep = false,
}: {
  bot: Waits;
  crewPaused?: boolean;
  /**
   * For a line in a list: small, its words gray like the rest of the line,
   * with color only on the sign of what waits or is held, and all of it red
   * when something is wrong.
   */
  compact?: boolean;
  /** Says a sleeping bot sleeps, where the lists leave it quiet. */
  sleep?: boolean;
}) {
  const messages = useT();
  const view = stateView(bot, crewPaused, messages);
  const Icon = view.icon ?? (sleep && bot.state === "sleeping" ? Moon : null);
  // The badge fades in when a bot leaves idle in front of the owner; one
  // that was already there when the list opened shows still.
  const [wasShown, setWasShown] = useState(Icon !== null);
  const [entering, setEntering] = useState(false);
  if ((Icon !== null) !== wasShown) {
    setWasShown(Icon !== null);
    setEntering(Icon !== null);
  }
  if (!Icon) return null;
  const tone = TONES[view.tone].text;
  const gray = compact && view.tone !== "danger";
  return (
    <span
      title={view.hint}
      className={`inline-flex shrink-0 items-center gap-1 font-medium transition-colors duration-300 ${compact ? "text-xs" : "text-sm"} ${gray ? "text-muted" : tone} ${entering ? "animate-fade" : ""}`}
    >
      <Icon
        aria-hidden
        size={compact ? 12 : 14}
        className={`${gray && view.tone === "warn" ? tone : ""} ${
          view.spin ? "animate-spin" : bot.state === "needs_approval" ? "animate-wave" : ""
        }`}
      />
      {view.label}
    </span>
  );
}

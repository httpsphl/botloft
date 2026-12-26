// The versions whose news the app tells (spec 15.8): how each line looks and
// where "Show me" goes. The words are in `i18n/<locale>/releases.ts`; a line
// written there without its look here does not compile.

import {
  AppWindow,
  Brain,
  Cpu,
  Gauge,
  ImagePlus,
  KeyRound,
  Library,
  LifeBuoy,
  type LucideIcon,
  MessageCircleQuestion,
  Palette,
  Rocket,
  Smartphone,
  Sparkles,
} from "lucide-react";
import type { Messages } from "../../i18n";
import type { SettingsPart } from "../../store/app";

type News = Messages["releases"];
export type Version = keyof News;

export type Place = { settings: SettingsPart } | { page: "library" };

export interface Look {
  icon: LucideIcon;
  /** Where the owner sees it; absent when it shows by itself. */
  place?: Place;
}

const LOOKS: { [V in Version]: Record<keyof News[V], Look> } = {
  "0.28.0": {
    engines: { icon: Cpu, place: { settings: "agents" } },
    otherEngines: { icon: Rocket },
    logins: { icon: KeyRound, place: { settings: "logins" } },
    pictures: { icon: ImagePlus },
    models: { icon: Sparkles },
    phone: { icon: Smartphone },
    usage: { icon: Gauge, place: { settings: "usage" } },
    memory: { icon: Brain },
    why: { icon: AppWindow },
  },
  "0.27.0": {
    questions: { icon: MessageCircleQuestion },
    look: { icon: Palette, place: { settings: "appearance" } },
    library: { icon: Library, place: { page: "library" } },
    support: { icon: LifeBuoy, place: { settings: "support" } },
  },
};

export interface Line extends Look {
  id: string;
  title: string;
  body: string;
}

/** What `version` brought, in the words of `news`. */
export function linesOf(version: Version, news: News): Line[] {
  const looks: Record<string, Look> = LOOKS[version];
  return Object.entries(news[version]).map(([id, words]) => ({
    id,
    ...words,
    ...(looks[id] as Look),
  }));
}

/** Below zero when `a` came out before `b`. */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) => version.split(/[.+-]/).slice(0, 3).map(Number);
  const [left, right] = [parts(a), parts(b)];
  for (let at = 0; at < 3; at++) {
    const apart = (left[at] || 0) - (right[at] || 0);
    if (apart !== 0) {
      return apart;
    }
  }
  return 0;
}

/**
 * The versions with news up to `now`, newest first: the next one's may be
 * written already. All of them for a build that is no release.
 */
export function versionsUpTo(now: string | null): Version[] {
  return (Object.keys(LOOKS) as Version[])
    .filter((version) => now === null || compareVersions(version, now) <= 0)
    .sort((a, b) => compareVersions(b, a));
}

/**
 * What the owner has not been told yet on version `now`. `seen` is the last
 * version they were told of; without one they come from before this screen,
 * and hear only of the newest.
 */
export function unseenNews(now: string, seen: string | null): Version[] {
  const all = versionsUpTo(now);
  return seen === null
    ? all.slice(0, 1)
    : all.filter((version) => compareVersions(version, seen) > 0);
}

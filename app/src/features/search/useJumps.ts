// The search's "Go to" (spec 8.8) from the store: the agents, crews and
// parts of Settings the owner can see elsewhere, never a hidden crew of
// Botloft's, and the ones that match what was typed.

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { type Messages, useT } from "../../i18n";
import type { Bot, BotId, Crew } from "../../lib/protocol.gen";
import { prefs, usePref } from "../../shell/prefs";
import { type AppState, crewList, makerBot } from "../../store/app";
import { assistantList, mainAssistant } from "../../store/assistants";
import { useApp } from "../../store/context";
import { settingsGroups, settingsNames } from "../account/settingsGroups";
import { orderedCrews } from "../crews/crewOrder";
import { type Jump, jumpsFor, type Places } from "./jumps";

/** What a place needs of an agent: nothing that changes while it works. */
export type PlaceBot = Pick<Bot, "id" | "name" | "crewId" | "createdAt">;

export interface PlacesInput {
  bots: Record<BotId, PlaceBot>;
  /** The owner's crews, in their order. */
  crews: Crew[];
  assistants: PlaceBot[];
  /** The Maker, when the list on the left shows it (spec 36.3, 49.9). */
  maker: PlaceBot | null;
  onServer: boolean;
  hasMain: boolean;
}

const byCreation = (a: PlaceBot, b: PlaceBot) =>
  a.createdAt - b.createdAt || a.id.localeCompare(b.id);

function botJump(bot: PlaceBot, detail: string): Jump {
  return { kind: "bot", id: bot.id, name: bot.name, detail };
}

/** The crew's agents, oldest first, as the list shows them. */
function crewBots(bots: Record<BotId, PlaceBot>, crew: Crew): Jump[] {
  return Object.values(bots)
    .filter((bot) => bot.crewId === crew.id)
    .sort(byCreation)
    .map((bot) => botJump(bot, crew.name));
}

function crewJump(crew: Crew, detail: string): Jump {
  return { kind: "crew", id: crew.id, name: crew.name, detail };
}

/** Every place, in the order of the list on the left and of Settings. */
export function placesOf(t: Messages, input: PlacesInput): Places {
  const bots = [
    ...(input.maker ? [botJump(input.maker, "")] : []),
    ...input.assistants.map((bot) => botJump(bot, t.assistants.place)),
    ...input.crews.flatMap((crew) => crewBots(input.bots, crew)),
  ];
  const crews = input.crews.map((crew) => crewJump(crew, t.search.jumpCrew));
  const names = settingsNames(t, input.hasMain);
  const detail = t.settings.title;
  const settings: Jump[] = [];
  for (const group of settingsGroups(input.onServer)) {
    for (const page of group.pages) {
      settings.push({ kind: "settings", id: page.id, name: names[page.id], detail });
    }
  }
  return { bots, crews, settings };
}

/**
 * Each agent's id, name, crew and creation time, one after the other: a
 * flat list of plain values that stays equal while agents work, so the
 * search does not draw again on each of their events.
 */
function botFields(state: AppState): (string | number)[] {
  return Object.values(state.bots).flatMap((bot) => [bot.id, bot.name, bot.crewId, bot.createdAt]);
}

function botsFrom(fields: readonly (string | number)[]): Record<BotId, PlaceBot> {
  const bots: Record<BotId, PlaceBot> = {};
  for (let at = 0; at + 4 <= fields.length; at += 4) {
    const id = String(fields[at]);
    bots[id] = {
      id,
      name: String(fields[at + 1]),
      crewId: String(fields[at + 2]),
      createdAt: Number(fields[at + 3]),
    };
  }
  return bots;
}

/**
 * When each agent was last opened, in any of its conversations: opening
 * one other than the main one marks that conversation seen, not the agent
 * (spec 40.7). Flat as `botFields`, only for the agents ever opened.
 */
function openedFields(state: AppState): (string | number)[] {
  const fields: (string | number)[] = [];
  for (const id of Object.keys(state.bots)) {
    const ids: (string | undefined)[] = [
      id,
      state.openConversations[id],
      ...(state.conversations[id] ?? []).map((conversation) => conversation.id),
    ];
    let last: number | undefined;
    for (const each of ids) {
      const at = each === undefined ? undefined : state.seenAt[each];
      if (at !== undefined && (last === undefined || at > last)) {
        last = at;
      }
    }
    if (last !== undefined) {
      fields.push(id, last);
    }
  }
  return fields;
}

function openedFrom(fields: readonly (string | number)[]): Record<BotId, number> {
  const opened: Record<BotId, number> = {};
  for (let at = 0; at + 2 <= fields.length; at += 2) {
    opened[String(fields[at])] = Number(fields[at + 1]);
  }
  return opened;
}

export function useJumps(query: string): Jump[] {
  const t = useT();
  const showMaker = usePref(prefs.showMaker);
  const hasMain = useApp((state) => mainAssistant(state) !== undefined);
  const makerId = useApp((state) => makerBot(state)?.id ?? null);
  const crews = useApp(useShallow(crewList));
  const order = useApp((state) => state.crewOrder);
  const assistantIds = useApp(
    useShallow((state: AppState) => assistantList(state).map((bot) => bot.id)),
  );
  const fields = useApp(useShallow(botFields));
  const opened = useApp(useShallow(openedFields));
  const onServer = useApp((state) => state.system?.server ?? false);
  const places = useMemo(() => {
    const bots = botsFrom(fields);
    const shown = showMaker && !hasMain && makerId ? bots[makerId] : undefined;
    const maker = shown ?? null;
    const assistants = assistantIds.flatMap((id) => {
      const bot = bots[id];
      return bot ? [bot] : [];
    });
    return placesOf(t, {
      bots,
      crews: orderedCrews(crews, order),
      assistants,
      maker,
      onServer,
      hasMain,
    });
  }, [t, fields, crews, order, assistantIds, makerId, showMaker, hasMain, onServer]);
  const openedAt = useMemo(() => openedFrom(opened), [opened]);
  const word = t.settings.title;
  return useMemo(() => jumpsFor(places, query, openedAt, word), [places, query, openedAt, word]);
}

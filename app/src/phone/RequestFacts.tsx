// What a request of Botloft's own tools asks, in words, on the phone's card
// (spec 28.5, 28.7): the agent a chief suggests, the routine an agent wants,
// the crew it wants to reach, the app it wants to see, and a plan as text
// to read. They are read from the request's input, as the computer's cards
// do; a cut request, or one of another tool, shows its text as it is.

import type { ReactNode } from "react";
import { engineNamed } from "../features/bots/useEngines";
import { describeSchedule } from "../features/routines/describe";
import { useT } from "../i18n";
import type { ApprovalCard, Schedule } from "../lib/protocol.gen";
import { PhoneMarkdown } from "./parts";

// The tools' names, as the computer's cards know them.
const SUGGEST = "mcp__botloft__suggest_bot";
const ROUTINE = "mcp__botloft__schedule_routine";
const CREW_ACCESS = "mcp__botloft__ask_crew_access";
const DESKTOP = "mcp__botloft__desktop";
const PLANS = ["ExitPlanMode", "mcp__botloft__show_plan"];

/** The request's input as an object; `null` when it is not one. */
function inputOf(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <p className="text-muted text-sm">{label}</p>
      <p className="whitespace-pre-wrap break-words text-base">{children}</p>
    </div>
  );
}

function Facts({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2 rounded-xl bg-panel px-3 py-2.5">{children}</div>;
}

/** Whether the card shows the request in words, so its raw text can stay folded. */
export function hasFacts(card: ApprovalCard): boolean {
  if (card.cut) {
    return false;
  }
  return (
    PLANS.includes(card.toolName) || (factTools.has(card.toolName) && inputOf(card.text) !== null)
  );
}

const factTools = new Set([SUGGEST, ROUTINE, CREW_ACCESS, DESKTOP]);

export function RequestFacts({ card }: { card: ApprovalCard }) {
  const t = useT();
  if (!hasFacts(card)) {
    return null;
  }
  if (PLANS.includes(card.toolName)) {
    return (
      <div className="max-h-96 overflow-auto rounded-xl bg-panel px-3 py-2.5">
        <PhoneMarkdown>{card.text}</PhoneMarkdown>
      </div>
    );
  }
  const input = inputOf(card.text) ?? {};
  const bot = card.bot.name;
  switch (card.toolName) {
    case SUGGEST: {
      const s = t.chat.suggestion;
      const engine = engineNamed(input.runs_on);
      return (
        <Facts>
          {textOf(input.name) && <Fact label={s.name}>{textOf(input.name)}</Fact>}
          {textOf(input.role) && <Fact label={s.role}>{textOf(input.role)}</Fact>}
          {engine && (
            <Fact label={t.bots.dialog.agent.title}>{t.bots.dialog.agent.engine[engine]}</Fact>
          )}
          {textOf(input.reason) && <Fact label={s.why}>{textOf(input.reason)}</Fact>}
          {textOf(input.instructions) && (
            <Fact label={s.instructions}>{textOf(input.instructions)}</Fact>
          )}
        </Facts>
      );
    }
    case ROUTINE: {
      const d = t.routines.dialog;
      const runner = textOf(input.bot) || bot;
      const schedule = input.schedule as Schedule | undefined;
      let when = "";
      try {
        when = schedule ? describeSchedule(schedule, t.routines.when) : "";
      } catch {
        when = "";
      }
      return (
        <Facts>
          {textOf(input.name) && <Fact label={d.name}>{textOf(input.name)}</Fact>}
          {when && <Fact label={d.when}>{when}</Fact>}
          {textOf(input.prompt) && <Fact label={d.prompt(runner)}>{textOf(input.prompt)}</Fact>}
        </Facts>
      );
    }
    case CREW_ACCESS: {
      const w = t.chat.crewAccess;
      const crew = textOf(input.crew);
      const other = textOf(input.bot);
      const whom = other || crew;
      const access = Array.isArray(input.access) ? input.access : [];
      const lines = [
        access.includes("talk") && w.talk(whom),
        access.includes("read") && w.read(whom),
        access.includes("edit") && w.edit(whom),
      ].filter((line): line is string => typeof line === "string");
      return (
        <Facts>
          <p className="font-medium">
            {other ? w.titleBot(bot, other, crew) : w.titleCrew(bot, crew)}
          </p>
          {lines.length > 0 && (
            <ul className="list-disc pl-5 text-base">
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          {textOf(input.why) && <Fact label={w.why(bot)}>{textOf(input.why)}</Fact>}
          <p className="text-muted text-sm">{w.explain}</p>
        </Facts>
      );
    }
    default: {
      const d = t.desktop.card;
      const app = textOf(input.path);
      const use = input.level === "act";
      return (
        <Facts>
          {app && <p className="font-medium">{use ? d.asksUse(bot, app) : d.asks(bot, app)}</p>}
          {textOf(input.why) && <Fact label={d.because(bot)}>{textOf(input.why)}</Fact>}
          <p className="text-muted text-sm">{use ? d.meansUse(bot) : d.means(bot)}</p>
        </Facts>
      );
    }
  }
}

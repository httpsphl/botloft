// A question an agent asked, or a note it left, on the home (spec 23.5):
// who asked, from which crew and when, with its card to answer right here.

import { MessageSquare } from "lucide-react";
import { useT } from "../../i18n";
import { when } from "../../lib/format";
import type { Question } from "../../lib/protocol.gen";
import { isSolo } from "../../store/assistants";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { BotAvatar } from "../bots/BotAvatar";
import { QuestionCard } from "./QuestionCard";

export function QuestionEntry({ question }: { question: Question }) {
  const t = useT();
  const words = t.questions.entry;
  const bot = useApp((state) => state.bots[question.botId]);
  const crew = useApp((state) => state.crews[question.crewId]);
  const selectBot = useApp((state) => state.selectBot);
  if (!bot) {
    return null;
  }
  return (
    <li className="flex gap-3">
      <BotAvatar color={bot.color} botId={bot.id} size={28} still />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-semibold">{bot.name}</span>
          {crew && (
            <span className="truncate text-muted text-xs">
              {isSolo(crew) ? t.assistants.place : words.inCrew(crew.name)}
            </span>
          )}
          <time
            className="text-muted text-xs"
            dateTime={new Date(question.createdAt).toISOString()}
          >
            {when(question.createdAt)}
          </time>
          <Button
            variant="ghost"
            size="sm"
            icon={MessageSquare}
            label={words.openChat(bot.name)}
            className="ml-auto"
            onClick={() => selectBot(bot.id)}
          />
        </div>
        {/* The name is on the line above: the card does not say it again. */}
        <QuestionCard
          question={question}
          bot={bot.name}
          title={question.kind === "note" ? t.questions.card.note : t.questions.card.question}
        />
      </div>
    </li>
  );
}

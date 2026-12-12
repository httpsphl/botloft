import { CircleX, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { when } from "../../lib/format";
import type { Delivery, Message, MessageId } from "../../lib/protocol.gen";
import { isUnknownMethod } from "../../lib/rpcErrors";
import type { AppState } from "../../store/app";
import { deadDeliveries } from "../../store/app";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { LoadError } from "../../ui/LoadError";
import { attempt } from "../../ui/toast";
import { BotAvatar } from "../bots/BotAvatar";

/**
 * Dead deliveries the owner can still act on: those to an archived bot
 * were given up on purpose (spec 9.1).
 */
export function actionableDead(state: AppState): Delivery[] {
  // Asked on every change to the store; the answer changes only with these.
  const { deliveries, bots } = state;
  if (lastDead?.deliveries !== deliveries || lastDead.bots !== bots) {
    const dead = deadDeliveries(state).filter((delivery) => bots[delivery.botId]);
    lastDead = { deliveries, bots, dead };
  }
  return lastDead.dead;
}

let lastDead: {
  deliveries: AppState["deliveries"];
  bots: AppState["bots"];
  dead: Delivery[];
} | null = null;

/**
 * Title-bar button for messages that were not delivered, with a list to
 * retry them. It says so in red until the owner opens the list; then it
 * stays as a quiet count, until another one fails.
 */
export function FailedDeliveries() {
  const t = useT();
  const dead = useApp(useShallow(actionableDead));
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  if (dead.length === 0) {
    return null;
  }
  const label = t.messages.failed.button(dead.length);
  const fresh = dead.some((delivery) => !seen.has(delivery.id));
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => {
          setSeen(new Set(dead.map((delivery) => delivery.id)));
          setOpen(true);
        }}
        className={`mr-1 flex h-7 items-center gap-1.5 px-2 font-medium text-xs tabular-nums hover:bg-sunken ${fresh ? "text-danger" : "text-muted hover:text-ink"}`}
      >
        <CircleX aria-hidden size={13} />
        <span aria-hidden>{fresh ? label : dead.length}</span>
      </button>
      {open && <FailedDialog dead={dead} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The list of messages not delivered, to retry them; also opened from the home. */
export function FailedDialog({ dead, onClose }: { dead: Delivery[]; onClose(): void }) {
  const api = useApi();
  const t = useT();
  const text = t.messages.failed;
  const bots = useApp((state) => state.bots);
  const putDelivery = useApp((state) => state.putDelivery);
  const [bodies, setBodies] = useState<Record<MessageId, Message>>({});
  const botIds = [...new Set(dead.map((delivery) => delivery.botId))].sort().join(",");
  // Why the text of the messages could not be read; the rows still retry without it.
  const [readError, setReadError] = useState<unknown | null>(null);
  const [again, setAgain] = useState(0);

  // The messages themselves, fetched per bot when the list opens.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `again` reads them again
  useEffect(() => {
    let alive = true;
    setReadError(null);
    for (const botId of botIds.split(",")) {
      api.call("messages.list", { botId, limit: 200 }).then(
        (messages) =>
          alive &&
          setBodies((current) => ({
            ...current,
            ...Object.fromEntries(messages.map((message) => [message.id, message])),
          })),
        (failure: unknown) => {
          // A Botloft without the list has no text to show: the rows stay plain.
          if (alive && !isUnknownMethod(failure)) {
            setReadError(failure);
          }
        },
      );
    }
    return () => {
      alive = false;
    };
  }, [api, botIds, again]);

  const retry = (delivery: Delivery) =>
    attempt(t.messages.delivery.retryFailed, async () =>
      putDelivery(await api.call("deliveries.retry", { deliveryId: delivery.id })),
    );

  return (
    <Dialog
      title={text.title}
      onClose={onClose}
      width="lg"
      footer={
        <>
          <Button onClick={onClose}>{t.common.close}</Button>
          <Button
            variant="primary"
            icon={RotateCw}
            onClick={async () => {
              for (const delivery of dead) {
                await retry(delivery);
              }
            }}
          >
            {text.retryAll}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-ink-soft text-sm">{text.explanation}</p>
      {readError !== null && (
        <div className="mb-3">
          <LoadError
            title={text.bodiesFailed}
            error={readError}
            onRetry={() => setAgain((n) => n + 1)}
          />
        </div>
      )}
      <ul className="flex flex-col overflow-hidden rounded-xl border border-line">
        {dead.map((delivery) => {
          const bot = bots[delivery.botId];
          const message = bodies[delivery.messageId];
          return (
            <li key={delivery.id} className="border-line border-b p-3 last:border-b-0">
              <div className="flex items-center gap-2 text-sm">
                {bot && <BotAvatar color={bot.color} botId={bot.id} size={14} />}
                <span className="font-medium">{text.to(bot?.name ?? "")}</span>
                <span className="text-muted text-xs">
                  {when(delivery.updatedAt)} · {text.tries(delivery.attempts)}
                </span>
                <Button
                  size="sm"
                  icon={RotateCw}
                  className="ml-auto"
                  onClick={() => retry(delivery)}
                >
                  {t.messages.delivery.retry}
                </Button>
              </div>
              {delivery.lastError && (
                <p className="mt-1 text-danger text-xs" data-selectable>
                  {delivery.lastError}
                </p>
              )}
              {message && (
                <p
                  className="mt-1 line-clamp-3 whitespace-pre-wrap text-ink-soft text-sm"
                  data-selectable
                >
                  {message.body}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

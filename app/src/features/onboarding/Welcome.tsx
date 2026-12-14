import { CircleCheck, CircleX, LoaderCircle, Minus, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useT } from "../../i18n";
import type { AgentCheck } from "../../lib/protocol.gen";
import { SYSTEM } from "../../lib/system";
import { prefs, usePref } from "../../shell/prefs";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { useDaemonSettings } from "../account/useDaemonSettings";
import { MainInvite } from "../assistants/MainHome";
import { BotAvatar } from "../bots/BotAvatar";
import { BrandMark } from "../bots/BrandMark";
import { CrewDialog } from "../crews/CrewDialog";
import { CREW_TEMPLATES, type CrewTemplate } from "../crews/crewTemplates";
import { useShownMaker } from "../maker/useShownMaker";
import { ClaudeCodeHelp } from "./ClaudeCodeHelp";
import { SignInButton } from "./SignIn";

const NO_CHECKS: AgentCheck[] = [];

/** Templates shown as ideas on the first screen. */
const IDEAS = 4;

/**
 * With nothing of the owner's (no crew, no assistant): the main assistant to
 * create, what is ready, what is not, and the first crew (spec 49.1).
 */
export function Welcome() {
  const t = useT();
  const w = t.onboarding.welcome;
  const ideas = t.crewTemplates.items;
  const system = useApp((state) => state.system);
  const [creating, setCreating] = useState(false);
  const [idea, setIdea] = useState<CrewTemplate | undefined>(undefined);
  const checks = useApp((state) => state.system?.agentChecks ?? NO_CHECKS);
  // The same rule as the sidebar's Maker entry.
  const maker = useShownMaker()?.maker;
  // An older Botloft knows no main assistant: offering one would fail.
  const knowsMain = useApp((state) => state.knowsMain);
  const selectBot = useApp((state) => state.selectBot);
  const otherReady = checks.some((check) => check.path !== null);
  const whenClosed = usePref(prefs.whenClosed);
  const { settings } = useDaemonSettings();
  const running =
    whenClosed === "stop"
      ? w.runningWhileOpen
      : settings?.startWithWindows === false
        ? w.runningNotAtStart
        : w.running(SYSTEM);

  let claude: ReactNode;
  if (!system || (system.claudeVersion === null && system.runtimeError === null)) {
    claude = <Check state="pending" title={w.claudeCode} detail={w.checking} />;
  } else if (system.runtimeError && otherReady) {
    // Another agent is ready: Claude Code is only for the bots that use it.
    claude = <Check state="skipped" title={w.claudeCode} detail={w.claudeOptional} />;
  } else if (system.runtimeError) {
    claude = (
      <Check
        state="bad"
        title={w.claudeCode}
        detail={<ClaudeCodeHelp error={system.runtimeError} />}
      />
    );
  } else {
    claude = (
      <Check state="ok" title={w.claudeCode} detail={w.version(system.claudeVersion ?? "")} />
    );
  }

  const agents = checks.map((check) => (
    <Check
      key={check.agent}
      state={check.path === null ? "bad" : "ok"}
      title={t.bots.dialog.agent.names[check.agent]}
      detail={
        check.version !== null
          ? w.version(check.version)
          : check.path !== null
            ? check.path
            : w.agentMissing
      }
    />
  ));

  // Only once Claude Code is there: signing in needs it.
  let account: ReactNode = null;
  if (system && !system.runtimeError && system.claudeVersion !== null) {
    if (system.claudeSignedIn === true) {
      account = <Check state="ok" title={w.account} detail={w.signedIn} />;
    } else if (system.claudeSignedIn === false) {
      account = (
        <Check
          state="bad"
          title={w.account}
          detail={
            <>
              <p>{w.signedOut}</p>
              <SignInButton />
            </>
          }
        />
      );
    } else {
      account = <Check state="pending" title={w.account} detail={w.checking} />;
    }
  }

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-panel p-8">
      <div className="mx-auto max-w-xl">
        <span className="mb-3 inline-block animate-float">
          <BrandMark size={56} />
        </span>
        <h1 className="font-semibold text-2xl tracking-tight">{w.title}</h1>
        <p className="mt-1 text-ink-soft leading-relaxed">{knowsMain ? w.intro : w.introCrews}</p>
        {knowsMain && (
          <div className="mt-6">
            <MainInvite title={w.mainTitle} body={w.mainBody} />
          </div>
        )}
        <ul className="mt-6 flex flex-col gap-0.5 rounded-2xl bg-bubble p-1.5">
          <Check state="ok" title={w.botloft} detail={running} />
          {claude}
          {account}
          {agents}
        </ul>
        <div className="mt-4 rounded-2xl bg-bubble p-4 text-sm leading-relaxed">
          <p className="font-semibold">{w.askFirstTitle}</p>
          <p className="mt-1 text-ink-soft">{w.askFirstBody}</p>
        </div>
        {maker && (
          <button
            type="button"
            onClick={() => selectBot(maker.id)}
            className="mt-6 flex w-full items-center gap-3 rounded-2xl bg-bubble p-4 text-left transition-[background-color,transform] duration-150 hover:-translate-y-0.5 hover:bg-line/60"
          >
            <BotAvatar color={maker.color} size={40} mood="awake" maker />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold text-sm">{t.maker.startHere}</span>
              <span className="text-ink-soft text-sm">{t.maker.startHereHint}</span>
            </span>
          </button>
        )}
        <section aria-label={w.ideasTitle} className="mt-6">
          <h2 className="font-semibold text-base">{w.ideasTitle}</h2>
          <ul className="m-0 mt-3 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
            {CREW_TEMPLATES.slice(0, IDEAS).map((template) => {
              const item = ideas[template.id];
              return (
                <li key={template.id} className="flex">
                  <button
                    type="button"
                    onClick={() => {
                      setIdea(template);
                      setCreating(true);
                    }}
                    className="flex w-full flex-col gap-0.5 rounded-2xl bg-bubble p-4 text-left transition-[background-color,transform] duration-150 hover:-translate-y-0.5 hover:bg-line/60"
                  >
                    <span className="font-semibold text-sm">{item.name}</span>
                    <span className="line-clamp-2 text-ink-soft text-sm">{item.summary}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <Button
          className="mt-4"
          variant="primary"
          icon={Plus}
          onClick={() => {
            setIdea(undefined);
            setCreating(true);
          }}
        >
          {w.createCrew}
        </Button>
      </div>
      {creating && <CrewDialog start={idea} onClose={() => setCreating(false)} />}
    </main>
  );
}

function Check({
  state,
  title,
  detail,
}: {
  state: "ok" | "bad" | "pending" | "skipped";
  title: string;
  detail: ReactNode;
}) {
  const w = useT().onboarding.welcome;
  const Icon =
    state === "ok"
      ? CircleCheck
      : state === "bad"
        ? CircleX
        : state === "skipped"
          ? Minus
          : LoaderCircle;
  const tone = state === "ok" ? "text-ok" : state === "bad" ? "text-danger" : "text-muted";
  return (
    <li className="flex items-start gap-3 rounded-xl px-3 py-2.5">
      <Icon
        aria-hidden
        size={18}
        className={`mt-0.5 shrink-0 ${tone} ${state === "pending" ? "animate-spin" : ""}`}
      />
      <div className="text-sm">
        <p className="font-semibold">
          {title}
          <span className="sr-only">
            :{" "}
            {state === "ok"
              ? w.ready
              : state === "bad"
                ? w.notReady
                : state === "skipped"
                  ? w.notNeeded
                  : w.stillChecking}
          </span>
        </p>
        <div className="text-ink-soft" data-selectable>
          {detail}
        </div>
      </div>
    </li>
  );
}

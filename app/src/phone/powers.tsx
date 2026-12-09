// What a phone with its PIN on may do more (spec 28.5): allow for good, and
// allow what otherwise waits for the computer. The computer says whether
// that is on. Before an answer that uses it, the phone asks for the PIN
// again when it was last typed more than five minutes ago (spec 28.13); a
// wrong one counts like at the lock.

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";
import { useT } from "../i18n";
import { Callout } from "../ui/Callout";
import type { ComputerApp } from "./hello";
import type { LockApi, PinCheck } from "./PinSettings";
import { PhoneButton } from "./parts";
import { Sheet } from "./shell/Sheet";

export interface Powers {
  /** The computer lets this phone use them now. */
  on: boolean;
  /** This phone's PIN is on. */
  pin: boolean;
  /** True once the PIN is fresh; false if the owner gave up. */
  confirm(): Promise<boolean>;
}

const PowersContext = createContext<Powers>({
  on: false,
  pin: false,
  confirm: async () => false,
});

export const usePowers = (): Powers => useContext(PowersContext);

export function PowersProvider({
  app,
  lock,
  onGone,
  children,
}: {
  app: ComputerApp;
  lock: LockApi | undefined;
  /** Too many wrong PINs: this phone was disconnected. */
  onGone?: (() => void) | undefined;
  children: ReactNode;
}) {
  const on = app !== null && app !== "old" && app.powers === true;
  const [pin, setPin] = useState(false);
  const [asking, setAsking] = useState<{ done(ok: boolean): void } | null>(null);

  // Asked again with each hello: turning the PIN on or off says hello anew.
  useEffect(() => {
    if (app === null || !lock) {
      return;
    }
    let live = true;
    lock
      .state()
      .then((state) => live && setPin(state === "on"))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [lock, app]);

  const confirm = useCallback(
    (): Promise<boolean> =>
      !lock
        ? Promise.resolve(false)
        : lock.recent()
          ? Promise.resolve(true)
          : new Promise((done) => setAsking({ done })),
    [lock],
  );
  const powers = useMemo(() => ({ on, pin, confirm }), [on, pin, confirm]);

  return (
    <PowersContext.Provider value={powers}>
      {children}
      {asking && lock && (
        <PinSheet
          check={lock.check}
          onGone={() => onGone?.()}
          onDone={(ok) => {
            asking.done(ok);
            setAsking(null);
          }}
        />
      )}
    </PowersContext.Provider>
  );
}

function PinSheet({
  check,
  onDone,
  onGone,
}: {
  check(pin: string): Promise<PinCheck>;
  onDone(ok: boolean): void;
  onGone(): void;
}) {
  const t = useT();
  const words = t.phonePowers;
  const formId = useId();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<PinCheck | null>(null);
  const [wait, setWait] = useState(0);

  // The wait counts down on screen, as at the lock.
  useEffect(() => {
    if (wait <= 0) {
      return;
    }
    const timer = setInterval(() => setWait((left) => Math.max(0, left - 1000)), 1000);
    return () => clearInterval(timer);
  }, [wait]);

  const submit = async () => {
    setBusy(true);
    const result = await check(pin).catch((): PinCheck | null => null);
    setBusy(false);
    setPin("");
    if (result === "ok") {
      onDone(true);
      return;
    }
    if (result !== null && result !== "wiped" && "waiting" in result) {
      setWait(result.waiting);
      return;
    }
    setSaid(result);
    setWait(result !== null && result !== "wiped" && "wait" in result ? result.wait : 0);
  };

  if (said === "wiped") {
    return (
      <Sheet
        title={words.pinTitle}
        onClose={onGone}
        footer={
          <PhoneButton look="primary" onClick={onGone}>
            OK
          </PhoneButton>
        }
      >
        <Callout tone="danger" title={t.phone.lock.wiped} />
      </Sheet>
    );
  }
  return (
    <Sheet
      title={words.pinTitle}
      onClose={() => onDone(false)}
      busy={busy}
      footer={
        <>
          <PhoneButton disabled={busy} onClick={() => onDone(false)}>
            {t.common.cancel}
          </PhoneButton>
          <PhoneButton
            look="primary"
            type="submit"
            form={formId}
            disabled={busy || pin === "" || wait > 0}
          >
            {busy ? words.checking : words.confirm}
          </PhoneButton>
        </>
      }
    >
      <form
        id={formId}
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (pin !== "" && wait <= 0) {
            void submit();
          }
        }}
      >
        <p className="text-ink-soft">{words.pinWhy}</p>
        <label className="flex flex-col gap-1 text-muted text-sm">
          {t.phone.lock.pinLabel}
          <input
            value={pin}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
            className="h-14 rounded-xl border border-line-strong bg-panel px-3 text-center font-mono text-2xl text-ink tracking-[0.3em]"
          />
        </label>
        {said !== null && typeof said === "object" && "left" in said && wait <= 0 && (
          <p role="alert" className="text-danger text-sm">
            {t.phone.lock.wrong(said.left)}
          </p>
        )}
        {wait > 0 && (
          <p role="alert" className="text-danger text-sm">
            {t.phone.lock.wait(Math.ceil(wait / 1000))}
          </p>
        )}
      </form>
    </Sheet>
  );
}

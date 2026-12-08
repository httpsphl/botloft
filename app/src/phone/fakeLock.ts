// The page's lock in the tests (spec 28.13).

import type { LockApi, PinCheck } from "./PinSettings";

/** The page's lock, for the tests: it keeps the PIN it was given. */
export class FakeLock implements LockApi {
  state_: "off" | "on" | "old" = "off";
  pin: string | null = null;
  dismissed = false;
  /** Whether the PIN was typed lately; a right `check` makes it so. */
  typed = true;
  readonly calls: string[] = [];

  state = async () => this.state_;
  setPin = async (pin: string) => {
    this.calls.push("setPin");
    this.pin = pin;
    this.state_ = "on";
  };
  removePin = async (pin: string) => {
    this.calls.push("removePin");
    if (pin !== this.pin) {
      return false;
    }
    this.pin = null;
    this.state_ = "off";
    return true;
  };
  nudgeDismissed = () => this.dismissed;
  dismissNudge = () => {
    this.calls.push("dismissNudge");
    this.dismissed = true;
  };
  recent = () => this.typed;
  check = async (pin: string): Promise<PinCheck> => {
    this.calls.push("check");
    if (pin !== this.pin) {
      return { left: 9, wait: 0 };
    }
    this.typed = true;
    return "ok";
  };
}

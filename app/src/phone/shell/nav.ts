// The phone's steps back (spec 28.7): every screen or sheet opened on top is
// one step of the browser's history, so the phone's own back (the gesture,
// the button, or the browser's) closes only what is on top. Each history
// entry says how many steps were open when it was made; landing on one
// closes whatever is above that.

type HistoryLike = Pick<History, "pushState" | "back" | "go" | "state">;

interface Step {
  id: number;
  close(): void;
  /** Its history entry is made only once a step back of ours has landed. */
  pushed: boolean;
}

/** How long a step back of ours may take before the page stops waiting for it. */
const BACK_WAIT_MS = 400;

/** How many steps were open when this history entry was made; 0 if it is not ours. */
export function depthOf(state: unknown): number {
  if (typeof state !== "object" || state === null) {
    return 0;
  }
  const depth = (state as { botloft?: unknown }).botloft;
  return typeof depth === "number" && depth > 0 ? depth : 0;
}

export class Nav {
  private steps: Step[] = [];
  private next = 1;
  /** Steps back the page took itself, whose landing is still to come. */
  private going = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly history: HistoryLike = window.history) {}

  get depth(): number {
    return this.steps.length;
  }

  /** A page loaded again on top of old steps goes back to where they start. */
  start(): void {
    const stale = depthOf(this.history.state);
    if (stale > 0) {
      this.goBack(stale);
    }
  }

  /** Opens a step; `close` runs when the phone's back takes it. */
  open(close: () => void): number {
    const step = { id: this.next++, close, pushed: false };
    this.steps.push(step);
    if (this.going === 0) {
      this.push(step);
    }
    return step.id;
  }

  /** The page closed the step itself: its history entry, and those above, go back. */
  closed(id: number): void {
    const at = this.steps.findIndex((step) => step.id === id);
    if (at < 0) {
      return;
    }
    const gone = this.steps.slice(at);
    this.steps = this.steps.slice(0, at);
    for (const step of gone.slice(1).reverse()) {
      step.close();
    }
    const entries = gone.filter((step) => step.pushed).length;
    if (entries > 0) {
      this.goBack(entries);
    }
  }

  /** The history landed on an entry: whatever was open above it closes. */
  popped(state: unknown): void {
    if (this.going > 0) {
      this.landed();
      return;
    }
    const depth = depthOf(state);
    while (this.steps.length > depth) {
      this.steps.pop()?.close();
    }
  }

  private push(step: Step): void {
    step.pushed = true;
    this.history.pushState({ botloft: this.steps.indexOf(step) + 1 }, "");
  }

  private goBack(entries: number): void {
    this.going += 1;
    if (entries === 1) {
      this.history.back();
    } else {
      this.history.go(-entries);
    }
    // Some browsers drop a step back taken while another is on its way.
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.going = 0;
      this.flush();
    }, BACK_WAIT_MS);
  }

  private landed(): void {
    this.going -= 1;
    if (this.going === 0) {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      this.flush();
    }
  }

  /** Steps opened while a step back was on its way get their entries now. */
  private flush(): void {
    for (const step of this.steps) {
      if (!step.pushed) {
        this.push(step);
      }
    }
  }
}

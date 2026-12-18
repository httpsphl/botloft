// A part of the screen that breaks while it is drawn shows its fallback in
// its place, and the rest stays (spec 15.3). The only class in the app:
// React catches drawing errors only in a class.

import { Component, type ErrorInfo, Fragment, type ReactNode } from "react";
import { reportCrash } from "./crash";
import type { ProblemLayer } from "./problems";

/** What a fallback gets: the error, and a way to draw the part again. */
export interface Crash {
  error: unknown;
  /** Draws the children again from scratch (a remount). */
  retry(): void;
}

interface Props {
  children: ReactNode;
  fallback: (crash: Crash) => ReactNode;
  /**
   * Which part of the app this boundary guards, for the list of problems
   * (spec 52.2). `null`: this window cannot send a report, so the crash goes
   * to the console only.
   */
  layer: ProblemLayer | null;
  /** When it changes while broken, the part is drawn again (another agent, another page). */
  resetKey?: string | number;
}

interface State {
  crashed: { error: unknown } | null;
  /** The `resetKey` last seen. */
  key: string | number | undefined;
  /** Bumped on each new start, so the children mount afresh. */
  round: number;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { crashed: null, key: this.props.resetKey, round: 0 };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { crashed: { error } };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey === state.key) {
      return null;
    }
    return state.crashed
      ? { key: props.resetKey, crashed: null, round: state.round + 1 }
      : { key: props.resetKey };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    reportCrash(error, info.componentStack ?? "", this.props.layer);
  }

  retry = (): void => {
    this.setState((state) => ({ crashed: null, round: state.round + 1 }));
  };

  override render(): ReactNode {
    const { crashed, round } = this.state;
    if (crashed) {
      return this.props.fallback({ error: crashed.error, retry: this.retry });
    }
    // Keyed by the round, with no element of its own: the layout's flex
    // chains around it stay unbroken.
    return <Fragment key={round}>{this.props.children}</Fragment>;
  }
}

// Errors that happen outside the drawing of the screen: a timer, an event
// handler, a promise nobody waited for (spec 52.2). They go on the list of
// problems as "background" and show nothing on screen: they are only at hand
// if the owner sends a report. A boundary's own errors are not recorded
// twice, and the browser's harmless ResizeObserver notices are not problems.

import { recordProblem, wasRecorded } from "./problems";

/** What browsers say when a resize callback needed another frame; nothing is broken. */
const HARMLESS = /ResizeObserver loop/i;

function textOf(value: unknown): string {
  return value instanceof Error ? value.message : String(value ?? "");
}

function note(error: unknown): void {
  if (wasRecorded(error) || HARMLESS.test(textOf(error))) {
    return;
  }
  recordProblem(error, "", "background");
}

/** Starts listening on the window; returns the function that stops. */
export function watchBackground(target: EventTarget = window): () => void {
  const onError = (raw: Event) => {
    const event = raw as ErrorEvent;
    // A script error with no object: the message is all there is.
    const error: unknown = event.error ?? event.message;
    if (error === "" || error === undefined || error === null) {
      return;
    }
    note(error);
  };
  const onRejection = (event: Event) => note((event as PromiseRejectionEvent).reason);
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onRejection);
  return () => {
    target.removeEventListener("error", onError);
    target.removeEventListener("unhandledrejection", onRejection);
  };
}

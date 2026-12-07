// How a followed thing reads in its row (spec 49.4): the short line under
// its status, built from what applies to it.

import type { Messages } from "../../i18n";
import { fromNow } from "../../lib/format";
import type { Routine, Tracker } from "../../lib/protocol.gen";
import { nextText, systemZone } from "../routines/describe";

/** "Changed 2 hr ago · Checked 10 min ago · Next check today at 14:00". */
export function metaLine(
  tracker: Tracker,
  routine: Routine | undefined,
  words: Messages["trackers"]["row"],
  routines: Messages["routines"],
  now = Date.now(),
): string {
  const parts: string[] = [];
  if (tracker.changedAt !== null) {
    parts.push(words.changed(fromNow(tracker.changedAt, now)));
  }
  if (tracker.checkedAt !== null) {
    parts.push(words.checked(fromNow(tracker.checkedAt, now)));
  }
  if (tracker.state === "active" && tracker.nextCheckAt !== null) {
    const zone = routine?.timezone ?? systemZone();
    parts.push(words.next(nextText(tracker.nextCheckAt, zone, routines, now)));
  }
  if (tracker.state === "paused") {
    parts.push(words.paused);
  }
  if (tracker.state === "done") {
    parts.push(words.done);
  }
  return parts.join(" · ");
}

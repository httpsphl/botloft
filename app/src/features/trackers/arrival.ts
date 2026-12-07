// Which followed thing the Following tab should show opened when it appears
// (a news item points at one). The tab remounts on every switch, so the id
// waits here until that mount has read it.

import type { TrackerId } from "../../lib/protocol.gen";

let waiting: TrackerId | null = null;

export const openTrackerOnArrival = (id: TrackerId) => {
  waiting = id;
};
export const trackerOnArrival = () => waiting;
export const clearTrackerOnArrival = () => {
  waiting = null;
};

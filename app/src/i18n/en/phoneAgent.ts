// An agent's settings from the phone (spec 28.16): pause and resume it, and
// the model and effort it runs on.

export const phoneAgent = {
  /** The button beside the agent's name, and the sheet it opens. */
  open: (bot: string) => `Settings of ${bot}`,
  loading: "Reading the settings…",
  loadFailed: "Could not read the settings.",
  retry: "Try again",
  pause: (bot: string) => `Pause ${bot}`,
  resume: (bot: string) => `Resume ${bot}`,
  running: (bot: string) =>
    `When paused, ${bot} stops and uses nothing until you resume it. What you send waits until then.`,
  paused: (bot: string) => `${bot} is paused. What you send waits until you resume it.`,
  crewPaused: (crew: string) => `The crew ${crew} is paused. Resume it on your computer.`,
  otherEngine: (bot: string) => `${bot}'s model changes on your computer.`,
  failed: {
    failed: "That did not go through. Try again.",
    offline: "The computer did not answer. Try again when it is on.",
    rate_limited: "Too many changes in a row. Wait a minute and try again.",
    not_found: "This agent is no longer there.",
    invalid: "This agent does not take that change.",
    working: "This agent is working. Change it when it is done.",
    needs_pin: "Changing the mode from here needs a PIN on this phone.",
  } as Record<string, string>,
};

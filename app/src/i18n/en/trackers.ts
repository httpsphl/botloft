// "Follow" (spec 49.4): the request the main assistant makes to keep an eye
// on something for the owner, and how it reads once answered.

export const trackers = {
  /** The card's name for screen readers, and its heading. */
  title: (bot: string) => `${bot} wants to follow something for you`,
  kindWatch: "Something that may change",
  kindGoal: "A goal of yours",
  fieldTitle: "What to follow",
  fieldCheck: (bot: string) => `What should ${bot} look at each time?`,
  explain: (bot: string) =>
    `${bot} will check on its own at the times below and tell you when something changes. Each check uses your plan. You can pause or stop it later.`,
  noteLabel: (bot: string) => `What to tell ${bot} if you say no`,
  notePlaceholder: (bot: string) => `If you say no, tell ${bot} why (optional)`,
  follow: "Follow this",
  decline: "Not now",
  followFailed: "Could not start following this",
  declineFailed: "Could not send the answer",
  followed: (title: string) => `You said yes: follow ${title}`,
  declined: (title: string) => `You said no: follow ${title}`,
  expired: (title: string) => `Not answered in time: follow ${title}`,
};

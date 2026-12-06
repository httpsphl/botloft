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

  /** The page's tab (spec 49.4). */
  tab: "Following",
  page: {
    intro: (bot: string) => `${bot} checks these on its own and tells you when something changes.`,
    listLabel: "Things you follow",
    newWatch: "Follow something new",
    newGoal: "Set a goal",
    emptyTitle: "Nothing followed yet",
    emptyBody: (bot: string) =>
      `Ask ${bot} to keep an eye on something for you. It will show up here, with what it found each time.`,
    /** The last one is the goal: on the main assistant's page it opens the goal dialog. */
    examples: [
      "The price of something you want to buy",
      "Where a parcel is on its way to you",
      "A deadline that is coming up",
      "A goal, like saving for a trip",
    ],
  },
  row: {
    noStatus: "Not checked yet",
    attention: "Needs your attention",
    kindWatch: "Something followed",
    kindGoal: "Goal",
    changed: (ago: string) => `Changed ${ago}`,
    checked: (ago: string) => `Checked ${ago}`,
    next: (when: string) => `Next check ${when}`,
    paused: "Paused",
    done: "Ended",
  },
  open: {
    checks: "What it checks",
    often: "How often",
    more: "Show more",
    less: "Show less",
    timeline: "What it found",
    timelineEmpty: "Nothing found yet.",
    timelineFailed: "Could not load what it found",
    older: "See earlier",
    levelChange: "Something changed",
    levelAttention: "Needs your attention",
    levelDone: "Ended",
    levelInfo: "Checked",
  },
  actions: {
    checkNow: "Check now",
    checkStarted: (bot: string) => `${bot} is checking now. What turns up will show here.`,
    checking: (bot: string) => `${bot} is already checking this.`,
    notStarted: "The check did not start just now. Try again in a moment.",
    full: (bot: string, most: number) =>
      `${bot} already follows ${most} things. End one to take this up again.`,
    pause: "Pause",
    resume: "Resume",
    edit: "Edit",
    end: "End",
    remove: "Take off the list",
    talk: "Talk about it",
    removeTitle: (title: string) => `Take “${title}” off the list?`,
    removeBody: "It stops being followed and leaves this list. This cannot be undone.",
    failed: {
      checkNow: "Could not check now",
      state: "Could not change this",
      seen: "Could not mark this as seen",
      remove: "Could not take this off the list",
    },
  },
  start: {
    watch: {
      title: "Follow something new",
      explain: (bot: string) =>
        `First you and ${bot} settle the details in the chat. When you approve, it appears here.`,
      field: "What do you want to follow?",
      placeholder: "The price of the espresso machine I looked at",
      go: (bot: string) => `Talk to ${bot}`,
      phrase: (what: string) =>
        `I want you to follow this for me: ${what}\n\nFirst settle the details with me: what to look at, and how often, at the slowest pace that still serves me. Then ask for my approval to follow it.`,
    },
    goal: {
      title: "Set a goal",
      explain: (bot: string) =>
        `First you and ${bot} settle the details in the chat. When you approve, it appears here.`,
      field: "What is your goal?",
      placeholder: "Save enough for a trip in July",
      go: (bot: string) => `Talk to ${bot}`,
      phrase: (what: string) =>
        `I have a goal: ${what}\n\nFirst settle the details with me: how we will tell how it is going, what to look at, and how often, at the slowest pace that still serves me. Then ask for my approval to follow it, and check in with me from time to time on how it is going.`,
    },
    sendFailed: (bot: string) => `Could not send this to ${bot}`,
  },
};

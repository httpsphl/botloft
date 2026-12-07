// "News" (spec 49.5): what the main assistant leaves for the owner to read
// when they like, and how they ask for it.

export const news = {
  /** The page's tab; the number of unread items follows it. */
  tab: "News",
  page: {
    listLabel: "News",
    showOlder: "Show older",
    loadFailed: "Could not load the news",
    olderFailed: "Could not load older news",
    tryAgain: "Try again",
    loading: "Loading the news…",
  },
  feed: {
    /** The routine's name on the Routines list and in the chat. */
    routineName: "News",
    ask: {
      title: "News, when you want them",
      body: (bot: string) =>
        `${bot} can write here, at a time you choose, what it finds worth your attention.`,
      button: "Ask for news",
    },
    dialog: {
      title: "Ask for news",
      intro: (bot: string) =>
        `Say what you want to see. ${bot} writes it here at the time you pick.`,
      requestLabel: "What do you want to see?",
      request:
        "Write me what is worth my attention: news on my subjects, what changed in the things you look after for me, and what I should not forget today. Leave only what matters, and nothing if nothing does.",
      timeLabel: "Every day at",
      usage: (bot: string) => `Each time ${bot} writes, it uses a little of your plan.`,
      start: "Start",
      cancel: "Cancel",
    },
    block: {
      label: (bot: string) => `News from ${bot}`,
      when: (schedule: string) => `Writes: ${schedule}`,
      off: "Turned off",
      next: (when: string) => `Next: ${when}`,
      request: "What you asked for",
      more: "Show more",
      less: "Show less",
      switchLabel: "Write news",
      change: "Change the request",
      writeNow: "Write now",
      started: (bot: string) => `${bot} is writing now. What it finds will show here.`,
      writing: (bot: string) => `${bot} is already writing.`,
      notStarted: "It did not start just now. Try again in a moment.",
    },
  },
  item: {
    new: "New",
    /** One name, liked or not: the button says which by being pressed. */
    like: "Like",
    talk: "Talk about it",
    about: (title: string) => `About the news “${title}”: `,
    openDocument: "Open the document",
    seeFollowing: "See in Following",
    dismiss: "Take off the list",
    sending: "Sending…",
  },
  failed: {
    like: "Could not save your like",
    dismiss: "Could not take this off the list",
    action: (bot: string) => `Could not send this to ${bot}`,
    feedStart: "Could not ask for news",
    feedSwitch: "Could not change this",
    writeNow: "Could not start writing",
  },
  empty: {
    title: "No news yet",
    body: (bot: string) =>
      `When ${bot} has something for you, it shows up here. Three kinds of things:`,
    found: {
      title: (bot: string) => `What ${bot} finds`,
      body: (bot: string) =>
        `Something worth your time that ${bot} came across: a summary, a tip, a reminder.`,
    },
    changed: {
      title: "What changed",
      body: (bot: string) => `A change in something ${bot} follows for you, without bothering you.`,
    },
    suggestions: {
      title: "Ideas to start with",
      body: "Suggestions with a button: one click and the conversation begins.",
    },
  },
};

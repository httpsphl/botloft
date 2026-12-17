// The home page (spec 15.1): what waits for the owner across the crews,
// then the crews.

export const home = {
  label: "Home",
  title: "Home",
  /** Under the title: what waits and what works, in a few words. */
  summary: (waiting: number, working: number) =>
    [
      waiting > 0 && `${waiting} ${waiting === 1 ? "thing waits" : "things wait"} for you`,
      working > 0 && `${working} working`,
    ]
      .filter(Boolean)
      .join(" · ") || "All quiet",
  needsYou: "Needs you",
  /** The read of what waits failed (spec 15.3). */
  needsYouFailed: "Could not load what waits for you",
  working: "Working now",
  replies: "New replies",
  allRead: "Mark all as read",
  markRead: (bot: string) => `Mark ${bot}'s reply as read`,
  crews: "Crews",
  /** What the crews did since midnight, counted by Botloft (spec 15.1). */
  today: {
    title: "Today",
    nothing: "Nothing done yet today.",
    tasks: "Tasks done",
    failed: (count: number) => `${count} failed`,
    requests: "Requests answered",
    files: "Files edited",
    messages: "Messages between agents",
    busiest: "Worked the most",
  },
  keyRequest: {
    loadFailed: "Could not load the requests from your other computers",
    title: (device: string) => `${device} wants to bring your agents`,
    body: "It asks for the key of your copies. Approve only if it was you and its screen shows this code:",
    approve: "Approve",
    refuse: "It was not me",
    failed: "Could not answer",
  },
  empty: {
    title: "Nothing waits for you",
    body: "When an agent asks for your OK, a decision or a key, it shows up here, from every crew.",
  },
  request: {
    /** At the head of a request, under the agent's name. */
    seeAll: "See the request",
    openChat: (bot: string) => `Open the chat with ${bot}`,
    openInChat: "Open in the chat",
    /** A request too long to show here whole. */
    cut: "Too long to show here whole. To allow it, open it in the chat.",
    /** A request answered at the computer only, with everything it changes. */
    atComputer: "This one changes things for good, so you answer it in the chat.",
    /** Answered elsewhere (in the chat, on the phone) before this click. */
    gone: "It was already answered",
  },
  /** An agent's request for a key (spec 32.5), pasted only in the chat. */
  key: {
    /** At the head of the card, under the agent's name. */
    title: "Needs a key",
    inChat: "You paste the key in the chat, in a card that keeps it out of the conversation.",
  },
  failed: {
    line: (count: number) =>
      count === 1 ? "1 message was not delivered" : `${count} messages were not delivered`,
    show: "See and retry",
  },
  /** After the first five, the rest of what waits (spec 15.1). */
  showAll: (count: number) => `See all (${count})`,
  /** A routine whose last run failed (spec 20), until its agent is opened. */
  routineFailed: {
    line: (routine: string, bot: string) => `${bot}'s routine “${routine}” failed`,
    open: "Open",
  },
  signedOut: {
    line: (bot: string) => `${bot} stopped: its engine is not signed in`,
    /** Claude agent in `auth_error` with a key in the environment (spec 7.4). */
    keyLine: (bot: string) => `${bot} stopped: a key saved in Windows is in the way`,
    open: "Open",
  },
};

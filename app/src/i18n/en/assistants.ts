// Assistants (spec 46): agents in none of the owner's crews, with a section
// of their own in the list and a page.

export const assistants = {
  /** The list's section and the page. */
  title: "Assistants",
  /** Where an assistant sits, said where a crew's name would be. */
  place: "Assistant",
  intro: "Agents just for you, with no crew: each one has its own folder and does one thing well.",
  new: "New assistant",
  /** The Agency's button that makes a role an assistant. */
  add: "Add as an assistant",
  /** Under the colors of a new assistant, none picked. */
  colorUnset: "Left unset, it gets the next color of your assistants.",
  /** Moving an agent between a crew and the assistants (spec 46.8). */
  move: {
    menu: "Move to…",
    title: (name: string) => `Move ${name}`,
    toAssistants: "On its own, just for you",
    agents: (count: number) => (count === 1 ? "1 agent" : `${count} agents`),
    body: (name: string) =>
      `${name}'s folder goes with it, with its memory, and it starts a new conversation: the chat stays here, but it does not remember what came before. While it works, it cannot move.`,
    chief: (crew: string) => `${crew} will be left without a chief.`,
    confirm: "Move",
    failed: "Could not move the agent",
  },
  section: {
    open: "See the assistants",
    collapse: "Fold the assistants",
    expand: "Unfold the assistants",
    waiting: "an assistant needs you",
  },
  page: {
    empty: "No assistants yet",
    emptyBody: "Make one for what needs no crew: your agenda, your bills, a language to practice.",
    roles: "Start from a role in the Agency",
    rolesBody: "Each one becomes an assistant of yours, with its own chat and folder.",
  },
  /** The one assistant the app opens on (spec 49.1). */
  main: {
    badge: "Main",
    hint: "Your main assistant: it stays at the top of the list and on Home",
    make: "Make it my main assistant",
    unmake: "No longer my main assistant",
    failed: "Could not change your main assistant",
    /** Asked before the main role is lost: what stops with it. */
    leave: {
      title: (name: string) => `Stop ${name} being your main assistant?`,
      swapTitle: "Change your main assistant?",
      confirm: "Yes, change it",
      body: (name: string) =>
        `${name} stops being the main assistant. Its news stops and does not start again by itself, its Ideas tab goes away, and it no longer reaches the other crews.`,
    },
    /** One line when archiving, deleting or moving it into a crew would end the role too. */
    losesNote: (name: string) =>
      `${name} will no longer be your main assistant: its news stops and the Ideas tab goes away.`,
    /** The home's part with it. */
    home: "Your main assistant",
    open: (name: string) => `Open the chat with ${name}`,
    /** Under its name while it has no message yet. */
    idle: "No messages yet. Tell it what you need.",
    /** On Home, under its name: what waits in its News and Following tabs. */
    news: (count: number) => (count === 1 ? "1 news item to read" : `${count} news items to read`),
    attention: (count: number) =>
      count === 1
        ? "1 thing it follows needs your attention"
        : `${count} things it follows need your attention`,
    invite: {
      title: "Choose your main assistant",
      body: "The one you talk to most. It stays at the top of the list and here on Home, one click away.",
      pick: (name: string) => `Make ${name} my main assistant`,
      create: "Create my assistant",
      later: "Not now",
    },
  },
  /** The main assistant's first contact, drawn in its chat (spec 49.2). */
  welcome: {
    hello: (owner: string) => (owner ? `Hi, ${owner}!` : "Hi!"),
    intro: "I am your main assistant here in Botloft.",
    ask: "What would you like to call me?",
    other: "Another name",
    confirm: "Use this name",
    failed: "Could not save the name",
    about: [
      "I work wherever your Botloft runs: I browse pages, look after the files in my folder and follow routines at the times you set.",
      "When something needs your permission, I ask before I do it.",
    ],
    tools: "To let me use your e-mail, your calendar and other services, turn them on in Tools.",
    openTools: "Open Tools",
    /** What its page has besides the chat. */
    tabs: "On the tabs above: Ideas of what to ask me, Following for what I keep an eye on for you, and News for what I leave for you to read.",
    /** In the chat once the name is chosen, where the request to the assistant sits. */
    named: "You chose its name.",
    /** Names to choose from; the first one free goes to an assistant made in one click. */
    names: ["Juno", "Milo", "Skye", "Remy", "Nova", "Otis"],
    /** The role and the instructions of an assistant made in one click. */
    role: "Helps me with my day",
    instructions:
      "You are my personal assistant. Keep your answers short and direct. Before you start something big, check what I want.",
  },
  /** A new conversation with the main assistant, by subject (spec 49.9). */
  topics: {
    title: "New conversation",
    intro: (name: string) =>
      `One conversation per subject keeps each one easy to follow. They are all with ${name}.`,
    blank: "Blank conversation",
    blankHint: "Start with anything.",
    list: {
      build: {
        title: "Build crews",
        hint: "Tell it about your work and it puts together crews, agents and routines.",
      },
      agenda: { title: "Agenda", hint: "Appointments, deadlines and reminders." },
      money: {
        title: "Bills and shopping",
        hint: "Bills to pay, prices to compare, purchases to decide.",
      },
      research: { title: "Research", hint: "Subjects to look into, with the sources." },
    },
  },
  /** The Agency's card once a role became an assistant. */
  joined: (name: string) => `${name} is your assistant now`,
  archived: (when: string) => `Assistant · archived ${when}`,
};

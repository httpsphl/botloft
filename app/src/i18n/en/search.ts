// Searching the chats (spec 8.8). What the bots and the owner wrote is
// data and never passes through here.

export const search = {
  label: "Search",
  /** The button on the left. */
  open: "Search, or go to an agent, crew or setting (Ctrl+K)",
  field: "Search the chats",
  placeholder: "Find words in your chats",
  scope: "Where to search",
  allCrews: "All crews",
  /** Places whose name has what was typed, above the chats' results. */
  jumpTo: "Go to",
  /** Where a crew is, beside its name. */
  jumpCrew: "Crew",
  /** What a screen reader says for a place: its name and where it is. */
  jumpLabel: (name: string, where: string) => (where ? `${name}, ${where}` : name),
  jumpCount: (n: number) => (n === 0 ? "No places" : n === 1 ? "1 place" : `${n} places`),
  hintJump:
    "Type the name of an agent, a crew or a part of Settings to go there. Use the arrow keys to choose and Enter to open.",
  hint: "Finds words in what you, other agents and Botloft wrote to your agents, in what they replied and in their questions.",
  tooShort: "Type at least 2 letters",
  results: "Results",
  nothing: (query: string) => `Nothing found for “${query}”`,
  more: "Show more",
  failed: "Could not search",
  searching: "Searching…",
  inCrew: (crew: string) => `in ${crew}`,
  /** Who wrote what was found. */
  you: "You",
  botloft: "Botloft",
  goneBot: "An agent no longer in the crew",
  openHere: (bot: string) => `Open the chat with ${bot} here`,
};

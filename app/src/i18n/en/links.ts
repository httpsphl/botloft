// The Connections page (spec 10.4): which crews and agents talk to which.

export const links = {
  title: "Connections",
  intro: "Who talks to whom, and since when. Drag from one crew to another to link them.",
  loadFailed: "Could not load the connections",
  map: "Map of the crews and their links",
  agents: (count: number) => (count === 1 ? "1 agent" : `${count} agents`),
  /** On a line drawn by agents' own links only. */
  agentsOnly: (count: number) => (count === 1 ? "1 agent" : `${count} agents`),
  line: (a: string, b: string) => `Links between ${a} and ${b}`,
  way: (from: string, to: string) => `${from} → ${to}`,
  kinds: {
    talk: "Talk",
    read: "Read the files",
    edit: "Change the files",
  },
  hints: {
    talk: (to: string) => `See the agents of ${to} and send them messages and tasks`,
    read: (to: string) => `Read the files of ${to} and its work folder`,
    edit: (to: string) => `Also change and add files of ${to}`,
  },
  since: (date: string) => `since ${date}`,
  whole: (crew: string) => `Counts for every agent of ${crew}, also those who join later.`,
  answers: (who: string, whom: string) =>
    `Even so, ${who} answers the agents of ${whom} that write to it.`,
  oneAgent: (agent: string, crew: string) => `${agent}, of ${crew}`,
  agentLinks: "Agents linked on their own",
  agentLinkRemove: (what: string) => `Remove the link of ${what}`,
  talksTo: "Talks to",
  heardBy: "Reached by",
  nobody: "Nobody yet.",
  /** The crew's agents, each of which can be linked alone. */
  /** The band of the map where the assistants are (spec 46). */
  assistants: "Assistants",
  members: "Its agents",
  linkTo: "Link to…",
  /** The choice of what to link to, and the button that opens it for one agent. */
  pickTitle: (what: string) => `Link ${what} to…`,
  search: "Search for a crew or an agent",
  wholeCrew: (crew: string) => `The whole ${crew} crew`,
  noMatch: "Nothing by that name.",
  unlink: "Unlink",
  unlinked: (a: string, b: string) => `${a} and ${b} no longer talk`,
  failed: "Could not change the link",
  all: (count: number) => (count > 0 ? `All links (${count})` : "All links"),
  empty:
    "No crew talks to another yet. Drag from one crew to another, or choose a crew and use Link to….",
  pick: "Choose a crew or a line to see its links.",
  close: "Back to all links",
  /** In a crew's menu: the page, with the crew chosen. */
  open: "Connections…",
  /** Where an agent's own links are listed, about the crews'. */
  elsewhere: "Links of whole crews are on the Connections page.",
  openPage: "Open Connections",
};

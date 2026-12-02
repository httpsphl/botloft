// The Connections page (spec 10.4): which crews and agents talk to which.

export const links = {
  title: "Connections",
  intro: "Who talks to whom, and since when. Choose a crew to link it to another.",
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
  linkTo: "Link to…",
  linkToLabel: (crew: string) => `Link ${crew} to another crew`,
  unlink: "Unlink",
  unlinked: (a: string, b: string) => `${a} and ${b} no longer talk`,
  failed: "Could not change the link",
  all: (count: number) => (count > 0 ? `All links (${count})` : "All links"),
  empty: "No crew talks to another yet. Choose a crew and link it to another.",
  pick: "Choose a crew or a line to see its links.",
  close: "Back to all links",
};

// The line on a request that says what the agent was working on when it
// asked (spec 10.7). Botloft found it; the agent did not write it.

/** `name` is absent when the agent or the routine is gone. */
export const requestOrigin = {
  owner: "Working on your message",
  note: (name?: string) => `Working on a message from ${name ?? "another agent"}`,
  task: (name?: string) => `Working on a task from ${name ?? "another agent"}`,
  result: (name?: string) => `Working on a reply from ${name ?? "another agent"}`,
  routine: (name?: string) => (name ? `Working on the routine ${name}` : "Working on a routine"),
  botloft: "Working on a Botloft notice",
  /** On hover, under the whole line. */
  hint: (bot: string) =>
    `Botloft saw that ${bot} was working on this when it asked. Check that the request fits.`,
};

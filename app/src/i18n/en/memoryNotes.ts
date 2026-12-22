// The notes of an agent's memory, one by one (spec 8.14): who said each,
// the message the agent was working on when it wrote it, and Forget.

export const memoryNotes = {
  list: (bot: string) => `${bot}'s notes`,
  loading: "Reading the memory…",
  failed: "Could not read the memory",
  unreadable: (bot: string) =>
    `${bot}'s memory is too big to show here. The history has all of it.`,
  none: (bot: string) => `${bot} has not kept any notes yet.`,
  from: {
    owner: "You said it",
    me: (bot: string) => `${bot} found it`,
    agent: (handle: string) => `@${handle} told it`,
    page: "From a page or a file",
    other: "From somewhere else",
  },
  until: (day: string) => `Holds until ${day}`,
  ended: (day: string) => `Ended on ${day}`,
  cameHint: (bot: string) => `Botloft saw that ${bot} was working on this when it wrote the note.`,
  otherLines: (count: number) =>
    count === 1 ? "1 more line outside the notes" : `${count} more lines outside the notes`,
  showAll: (count: number) => `Show all (${count})`,
  showFewer: "Show fewer",
  forgetLabel: (bot: string, text: string) => `Make ${bot} forget: ${text}`,
  forgotten: (bot: string) => `${bot} forgot the note. The memory history still has it.`,
  failedForget: "Could not forget the note",
};

// What an agent does in a turn, on the phone (spec 28.12): a tool call and
// what it was given and gave back, and Stop (9.2).

export const phoneTurn = {
  /** After a tool call's line, for screen readers: it opens. */
  more: "see what it used and gave back",
  said: "What the agent said it was doing",
  input: "What it was given",
  output: "What came back",
  noOutput: "Nothing came back yet.",
  cut: "Cut to fit the phone. The whole of it is on your computer.",
  loading: "Bringing it from the computer…",
  failed: "Could not bring it. The computer may be off, or this is no longer there.",
  retry: "Try again",
  /** What the owner can do with a message, on a long press. */
  about: (who: string) => `What ${who} wrote`,
  options: (who: string) => `What to do with what ${who} wrote`,
  yours: (emoji: string) => `Your reaction: ${emoji}`,
  copy: "Copy the text",
  copied: "Copied.",
  copyFailed: "Could not copy on this phone.",
  /** After archiving a conversation from the phone (spec 40). */
  archiveBack: "To bring it back, open Archived conversations on your computer.",
  /** The button under the agent's name that lists its conversations. */
  convoPick: (bot: string, title: string) => `Conversations with ${bot}, now in ${title}`,
  stop: "Stop",
  stopLabel: (bot: string) => `Stop what ${bot} is doing`,
  stopping: "Stopping…",
  stopFailed: {
    offline: "No connection to the computer. Try again.",
    not_found: "This agent is not there any more.",
    rate_limited: "Too many at once. Wait a moment and try again.",
    invalid: "Could not stop it. Try again.",
    failed: "Could not stop it. Try again.",
  } as Record<string, string>,
};

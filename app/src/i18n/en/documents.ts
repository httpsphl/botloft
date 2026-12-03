// Documents an agent shows the owner to read (spec 48): a plan, a decision,
// a report, opened in a reading panel. What the agent writes in them is
// data and never passes through here.

export const documents = {
  /** The name of each kind, on top of the document. */
  kinds: {
    plan: "Plan",
    decision: "Decision",
    report: "Report",
    proposal: "Proposal",
    research: "Research",
    form: "Form",
    other: "Document",
  },
  /** The chat card's region, for screen readers. */
  label: (bot: string, title: string) => `${bot}'s document: ${title}`,
  open: "Open document",
  /** On the chat card while a button, an option or the form waits. */
  awaiting: "Waiting for your answer",
  /** The reading panel's region. */
  panel: (bot: string) => `${bot}'s document`,
  close: "Close",
  wide: "Make wider",
  narrow: "Make narrower",
  /** Under the title: who wrote it and when. */
  byline: (bot: string, time: string) => `By ${bot} · ${time}`,
  contents: "In this document",
  /** What a highlight's tone means, for screen readers. */
  tones: {
    info: "Note",
    success: "Good news",
    warning: "Warning",
    danger: "Risk",
  },
  recommended: "Recommended",
  choose: "Choose this",
  pros: "For",
  cons: "Against",
  steps: {
    todo: "To do",
    doing: "In progress",
    done: "Done",
  },
  /** A checklist item, for screen readers. */
  checked: (text: string) => `Done: ${text}`,
  unchecked: (text: string) => `Not done: ${text}`,
  /** The conversation-list line for a document. */
  activity: (title: string) => `Document: ${title}`,
};

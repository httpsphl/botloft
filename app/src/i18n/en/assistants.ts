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
  /** The Agency's card once a role became an assistant. */
  joined: (name: string) => `${name} is your assistant now`,
  archived: (when: string) => `Assistant · archived ${when}`,
};

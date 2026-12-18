// The library (spec 51): what every agent made, in one place.

export const library = {
  title: "Library",
  lead: "Documents, pictures and files from all your agents, newest first.",
  search: "Search the library",
  from: "From",
  anywhere: "Every agent",
  list: "In the library",
  today: "Today",
  yesterday: "Yesterday",
  crewFolder: (crew: string) => `${crew}'s folder`,
  loading: "Looking through your agents' folders…",
  more: "Show more",
  back: "Back to the library",
  openChat: "Open the conversation",
  emptyTitle: "Nothing here yet",
  emptyBody: "Reports, pictures and spreadsheets your agents make show up here by themselves.",
  nothing: "Nothing in the library matches that.",
  loadFailed: "Couldn't open the library",
  tooOld: {
    title: "The library is not available here yet",
    body: "The Botloft your agents run on is an older version. Update it there and the library opens.",
  },
};

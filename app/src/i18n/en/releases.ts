// What each version brought, as the app tells the owner after an update
// (spec 15.8). One line per thing they can see or do, in plain words, most
// useful first; what only developers notice stays in the release's notes on
// GitHub. A version is written here before it goes out: the release stops
// without it. The icons and "Show me" are in features/whatsNew/releases.ts.

export const releases = {
  "0.28.0": {
    engines: {
      title: "Choose what your agents run on",
      body: "Claude Code, Antigravity, Codex or any mix, each with its own switch. Botloft says whether it found each one on your computer and helps when it did not. In a crew, each agent can run on a different one.",
    },
    otherEngines: {
      title: "Antigravity and Codex do much more",
      body: "Agents on them ask you before acting, stop when you say so, hold several conversations and use your skills and plugins. Your main assistant can run on them too.",
    },
    logins: {
      title: "Sign in to a site only once",
      body: "When an agent is signed out of a site, it now offers to save the login in Botloft. After that, no agent you choose has to ask you again.",
    },
    pictures: {
      title: "Watch a picture being made, then look closer",
      body: "An agent on Antigravity that makes pictures now shows a frame that comes alive and turns into the picture. Click any picture to zoom in where you want, with the mouse wheel, by dragging or with two fingers.",
    },
    models: {
      title: "Switch models without leaving the chat",
      body: "The model menu shows the ones of every AI you turned on and what each is good for. When you switch, the agent takes the last messages along. New models join the list by themselves.",
    },
    phone: {
      title: "Pick the AI from your phone",
      body: "An agent's settings on the phone now have the models of every AI you turned on, and how much it thinks.",
    },
    usage: {
      title: "See the limits of every AI",
      body: "Usage, in Settings, reads the plan of each AI you turned on: how much is gone and when it comes back, even before an agent works.",
    },
    memory: {
      title: "See what an agent remembers, and make it forget",
      body: "An agent's details show its memory note by note, with who said each thing. Forget takes one out.",
    },
    why: {
      title: "Know why an agent did something",
      body: "Every request shows the message the agent was working on, and its overview lists what it did outside its own folders.",
    },
  },
  "0.27.0": {
    questions: {
      title: "Fewer questions, easier answers",
      body: "Agents settle more by themselves. When they do ask, the choices come as buttons, and an answer can be kept for next time.",
    },
    look: {
      title: "A calmer look, and a Black theme",
      body: "Neutral grays, with the color coming from your agents. Black joins Light and Dark.",
    },
    library: {
      title: "Create and Library on the left",
      body: "Create makes an agent, a crew or a routine from any screen. The Library finds every file your agents made.",
    },
    support: {
      title: "Tell us when something breaks",
      body: "Support, in Settings, takes a message to us. You read everything before it goes.",
    },
  },
};

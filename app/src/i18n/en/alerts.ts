// The icon near the clock and the Windows notifications (spec 15.1).

export const alerts = {
  tray: {
    tooltip: (status: string) => `Botloft: ${status}`,
    working: (count: number) => (count === 1 ? "1 agent working" : `${count} agents working`),
    needsYou: (bot: string) => `${bot} needs you`,
    waiting: "Something is waiting for you",
    idle: "No agent working",
    open: "Open Botloft",
    pause: "Pause every crew",
    resume: "Resume every crew",
    quit: "Quit Botloft",
  },
  approval: (bot: string) => `${bot} asks for your permission`,
  signIn: (bot: string, account: string) => `${bot} needs you to sign in to ${account}`,
  signInBody: "Open Botloft to sign in.",
  done: (bot: string) => `${bot} finished`,
  routineFailed: (bot: string) => `${bot}'s routine failed`,
  /** It works again after failing (spec 20.9). */
  routineRecovered: (bot: string) => `${bot}'s routine works again`,
  /** A question or a note the agent left (spec 23.10). */
  asks: (bot: string) => `${bot} has a question for you`,
  tells: (bot: string) => `${bot} left you a note`,
  crew: (crew: string) => `Crew ${crew}`,
};

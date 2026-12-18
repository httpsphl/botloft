// Un agente que espera algo que dejó en marcha (spec 7.11).

import type { Messages } from "../en";

export const standby: Messages["standby"] = {
  state: {
    label: "Esperando",
    hint: "Espera un momento por algo. Sigue por su cuenta cuando pase el tiempo.",
  },
  timed: (time) => `Esperando ${time}`,
  due: "Esperando",
  goesOn: (bot) => `${bot} sigue por su cuenta`,
  running: {
    command: "Hay un comando en marcha",
    agent: "Hay un subagente en marcha",
    remote: "Hay un agente remoto en marcha",
    other: "Hay una tarea en marcha",
  },
  since: (time) => `desde ${time}`,
  whenDone: (bot) => `${bot} sigue cuando termine`,
  step: (time) => `Esperando ${time}`,
  stepDone: (time) => `Esperó ${time}`,
};

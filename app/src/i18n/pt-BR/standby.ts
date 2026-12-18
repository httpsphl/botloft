// Um agente que espera algo que deixou rodando (spec 7.11).

import type { Messages } from "../en";

export const standby: Messages["standby"] = {
  state: {
    label: "Aguardando",
    hint: "Aguardando um instante por algo. Continua por conta própria quando o tempo acabar.",
  },
  timed: (time) => `Aguardando ${time}`,
  due: "Aguardando",
  goesOn: (bot) => `${bot} continua por conta própria`,
  running: {
    command: "Um comando está rodando",
    agent: "Um subagente está rodando",
    remote: "Um agente remoto está rodando",
    other: "Uma tarefa está rodando",
  },
  since: (time) => `desde ${time}`,
  whenDone: (bot) => `${bot} continua quando terminar`,
  step: (time) => `Aguardando ${time}`,
  stepDone: (time) => `Aguardou ${time}`,
};

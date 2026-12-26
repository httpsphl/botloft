// El icono junto al reloj y los avisos de Windows (spec 15.1).

import type { Messages } from "../en";

export const alerts: Messages["alerts"] = {
  tray: {
    tooltip: (status) => `Botloft: ${status}`,
    working: (count) => (count === 1 ? "1 agente trabajando" : `${count} agentes trabajando`),
    needsYou: (bot) => `${bot} te necesita`,
    waiting: "Algo te está esperando",
    idle: "Ningún agente trabajando",
    open: "Abrir Botloft",
    pause: "Pausar todos los equipos",
    resume: "Reanudar todos los equipos",
    quit: "Salir de Botloft",
  },
  approval: (bot) => `${bot} pide tu permiso`,
  signIn: (bot, account) => `${bot} necesita que inicies sesión en ${account}`,
  signInBody: "Abre Botloft para iniciar sesión.",
  done: (bot) => `${bot} terminó`,
  routineFailed: (bot) => `La rutina de ${bot} falló`,
  routineRecovered: (bot) => `La rutina de ${bot} vuelve a funcionar`,
  asks: (bot) => `${bot} tiene una pregunta para ti`,
  tells: (bot) => `${bot} te dejó una nota`,
  crew: (crew) => `Equipo ${crew}`,
};

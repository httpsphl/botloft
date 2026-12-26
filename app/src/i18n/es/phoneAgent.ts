import type { Messages } from "../en";

export const phoneAgent: Messages["phoneAgent"] = {
  open: (bot) => `Ajustes de ${bot}`,
  loading: "Leyendo los ajustes…",
  loadFailed: "No se pudieron leer los ajustes.",
  retry: "Reintentar",
  pause: (bot) => `Pausar a ${bot}`,
  resume: (bot) => `Reanudar a ${bot}`,
  running: (bot) =>
    `Al pausar, ${bot} se detiene y no gasta nada hasta que reanudes. Lo que envíes espera hasta entonces.`,
  paused: (bot) => `${bot} está en pausa. Lo que envíes espera hasta que reanudes.`,
  crewPaused: (crew) => `El equipo ${crew} está en pausa. Reanúdalo en tu ordenador.`,
  otherEngine: (bot) => `El modelo de ${bot} se cambia en tu ordenador.`,
  failed: {
    failed: "No salió bien. Inténtalo de nuevo.",
    offline: "El ordenador no respondió. Inténtalo cuando esté encendido.",
    rate_limited: "Demasiados cambios seguidos. Espera un minuto y vuelve a intentarlo.",
    not_found: "Este agente ya no existe.",
    invalid: "Este agente no admite ese cambio.",
    working: "Este agente está trabajando. Cámbialo cuando termine.",
    needs_pin: "Cambiar el modo desde aquí necesita un PIN en este móvil.",
  },
};

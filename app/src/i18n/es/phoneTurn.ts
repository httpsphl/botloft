import type { Messages } from "../en";

export const phoneTurn: Messages["phoneTurn"] = {
  more: "ver qué usó y qué devolvió",
  said: "Lo que el agente dijo que estaba haciendo",
  input: "Lo que recibió",
  output: "Lo que devolvió",
  noOutput: "Todavía no devolvió nada.",
  cut: "Recortado para caber en el móvil. El contenido completo está en el ordenador.",
  loading: "Trayéndolo del ordenador…",
  failed: "No se pudo traer. El ordenador puede estar apagado, o esto ya no existe.",
  retry: "Intentar de nuevo",
  about: (who) => `Lo que escribió ${who}`,
  options: (who) => `Qué hacer con lo que escribió ${who}`,
  yours: (emoji) => `Tu reacción: ${emoji}`,
  copy: "Copiar el texto",
  copied: "Copiado.",
  copyFailed: "No se pudo copiar en este móvil.",
  stop: "Detener",
  stopLabel: (bot) => `Detener lo que está haciendo ${bot}`,
  stopping: "Deteniendo…",
  stopFailed: {
    offline: "Sin conexión con el ordenador. Inténtalo de nuevo.",
    not_found: "Este agente ya no está.",
    rate_limited: "Demasiadas peticiones a la vez. Espera un momento e inténtalo de nuevo.",
    invalid: "No se pudo detener. Inténtalo de nuevo.",
    failed: "No se pudo detener. Inténtalo de nuevo.",
  },
};

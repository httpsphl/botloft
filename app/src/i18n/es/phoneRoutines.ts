import type { Messages } from "../en";

export const phoneRoutines: Messages["phoneRoutines"] = {
  loading: "Leyendo las rutinas…",
  empty:
    "Una rutina hace que un agente trabaje solo a las horas que marcas. Crea una en tu ordenador, o pídesela a un agente en el chat.",
  of: (bot) => `Rutina de ${bot}`,
  asks: "Lo que pide",
  cut: "El resto está en tu ordenador.",
  lastRuns: "Últimas veces",
  loadFailed: "No se pudo leer esta rutina.",
  retry: "Reintentar",
  waits: "Se ejecuta sola cuando pasa lo que espera.",
  failed: {
    failed: "No salió bien. Inténtalo de nuevo.",
    offline: "El ordenador no respondió. Inténtalo de nuevo cuando esté encendido.",
    rate_limited: "Demasiados cambios seguidos. Espera un minuto e inténtalo de nuevo.",
    not_found: "Esta rutina ya no existe.",
    invalid: "Esta rutina no acepta ese cambio.",
  },
};

import type { Messages } from "../en";

export const memoryNotes: Messages["memoryNotes"] = {
  list: (bot) => `Notas de ${bot}`,
  loading: "Leyendo la memoria…",
  failed: "No se pudo leer la memoria",
  unreadable: (bot) =>
    `La memoria de ${bot} es demasiado grande para mostrarla aquí. El historial la tiene entera.`,
  none: (bot) => `${bot} aún no guardó ninguna nota.`,
  from: {
    owner: "Lo dijiste tú",
    me: (bot) => `${bot} lo encontró`,
    agent: (handle) => `@${handle} lo contó`,
    page: "De una página o un archivo",
    other: "De otro lugar",
  },
  until: (day) => `Vale hasta el ${day}`,
  ended: (day) => `Venció el ${day}`,
  cameHint: (bot) => `Botloft vio que ${bot} atendía esto cuando escribió la nota.`,
  otherLines: (count) =>
    count === 1 ? "1 línea más fuera de las notas" : `${count} líneas más fuera de las notas`,
  showAll: (count) => `Mostrar todas (${count})`,
  showFewer: "Mostrar menos",
  forgetLabel: (bot, text) => `Hacer que ${bot} olvide: ${text}`,
  forgotten: (bot) => `${bot} olvidó la nota. El historial de la memoria todavía la guarda.`,
  failedForget: "No se pudo olvidar la nota",
};

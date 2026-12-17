// Preguntas de los bots al dueño (spec 23) y sus notas (23.10).

import type { Messages } from "../en";

export const questions: Messages["questions"] = {
  card: {
    asks: (bot: string) => `${bot} pregunta`,
    question: "Pregunta",
    pick: "Elige una respuesta",
    answerLabel: (bot: string) => `Tu respuesta para ${bot}`,
    placeholder: "Escribe tu respuesta",
    otherPlaceholder: "O escribe otra respuesta",
    send: "Responder",
    meanwhile: "Mientras tanto:",
    recommended: "recomendada",
    recommendedBy: (bot: string) => `${bot} elegiría esta`,
    teach: "No preguntarme esto otra vez",
    teachHint: (bot: string) =>
      `Después, responde: ${bot} lo guarda todo en su memoria y, la próxima vez, decide sin preguntar.`,
    lessonLabel: (bot: string) => `Lo que ${bot} necesita saber para decidir sin preguntar`,
    lessonPlaceholder:
      "¿Algo que necesite saber? Por ejemplo: informal en Instagram, formal por correo",
    sendAndTeach: "Responder y enseñar",
    teachFailed: (bot: string) =>
      `La respuesta se envió, pero no se pudo guardar en la memoria de ${bot}`,
    answeredAndTaught: "Respondiste y enseñaste",
    taught: "Guardado en su memoria, para no preguntar esto otra vez.",
    dismiss: "Descartar",
    dismissHint: (bot: string) =>
      `Cierra la pregunta sin avisar a ${bot}. Para que lo sepa, responde.`,
    dismissHintWaiting: (bot: string) =>
      `Cierra la pregunta sin avisar a ${bot}. El paso de la pregunta queda sin hacer; para que siga, responde.`,
    answered: "Respondiste",
    dismissed: "Descartada sin respuesta",
    answerFailed: "No se pudo enviar la respuesta",
    dismissFailed: "No se pudo descartar la pregunta",
    tells: (bot: string) => `${bot} te dejó una nota`,
    note: "Nota",
    replyLabel: (bot: string) => `Tu respuesta para ${bot}`,
    replyPlaceholder: "Responde, si quieres",
    reply: "Responder",
    seen: "Visto",
    seenHint: (bot: string) => `Cierra la nota. Escribir a ${bot} en su chat también la cierra.`,
    replied: "Respondiste",
    wasSeen: "Vista",
    seenFailed: "No se pudo cerrar la nota",
  },
  /** Who asked and from which crew, on the home (spec 23.5). */
  entry: {
    openChat: (bot: string) => `Abrir el chat con ${bot}`,
    inCrew: (crew: string) => `en ${crew}`,
  },
  activity: (text: string) => `Pregunta: ${text}`,
  noteActivity: (text: string) => `Nota: ${text}`,
};

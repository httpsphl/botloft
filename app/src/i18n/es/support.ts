import type { Messages } from "../en";

export const support: Messages["support"] = {
  sendReport: "Enviar informe",
  title: { problem: "Informar del problema", message: "Mensaje al soporte" },
  problemIntro:
    "Botloft tuvo un problema. Envíalo a quienes lo arreglan. No se envía nada hasta que hagas clic en Enviar.",
  settings: {
    name: "Soporte",
    title: "Hablar con el soporte",
    intro: "Escribe a quienes hacen Botloft.",
    answerAt: (email: string) => `Si hay respuesta, llega por correo, a ${email}.`,
    answerByMail: "Si hay respuesta, llega por correo, a la dirección de tu cuenta.",
  },
  detailsNote: "Texto técnico, en inglés, para quien lo va a arreglar.",
  box: {
    noteProblem: "¿Qué estabas haciendo?",
    noteProblemHint: "Opcional. Unas palabras ayudan a quien lo arregla.",
    noteMessage: "Tu mensaje",
    noteMessageHint: "Una duda, una idea o un problema: escribe lo que necesites.",
    includeDetails: "Incluir datos técnicos",
    whatGoes: "Qué se envía",
    nothingTechnical: "Solo se envían tu mensaje y tu idioma, sin datos técnicos.",
    emailNote:
      "El correo de tu cuenta se envía junto, para que la respuesta te llegue. Botloft no incluye ninguna conversación, archivo ni clave; el texto de un error puede, rara vez, repetir algo que estaba en pantalla, por eso puedes leerlo todo antes de enviar.",
    send: "Enviar",
    sending: "Enviando…",
    copy: "Copiar",
    copied: "Copiado",
    copyFailed: "No se pudo copiar. Selecciona el texto de «Qué se envía» y cópialo tú.",
    copyFailedNote: "No se pudo copiar. Selecciona tu mensaje y cópialo tú.",
    sent: "Enviado. Si hay respuesta, llega al correo de tu cuenta.",
  },
  failures: {
    offline:
      "No se pudo conectar con el servidor de tu cuenta. Revisa internet e inténtalo de nuevo.",
    rate_limited:
      "Demasiados envíos en poco tiempo. Inténtalo de nuevo más tarde; usa Copiar para no perder el texto.",
    mail_failed: "El servidor no pudo reenviar tu mensaje. Inténtalo de nuevo en un momento.",
    no_support:
      "El envío al soporte no está disponible en este Botloft. Usa Copiar para no perder el texto.",
    not_signed_in: "Inicia sesión en tu cuenta de Botloft y vuelve a enviar.",
    signed_out: "Tu cuenta cerró sesión en este equipo. Inicia sesión de nuevo y vuelve a enviar.",
    no_server:
      "Este Botloft no está vinculado a una cuenta, así que no hay adónde enviarlo. Usa Copiar para no perder el texto.",
    cloud_error:
      "El envío no está disponible ahora. Inténtalo de nuevo más tarde; usa Copiar para no perder el texto.",
    too_big: "Es demasiado largo para enviar. Acorta tu nota e inténtalo de nuevo.",
    bad_report: "Todavía no hay nada que enviar. Escribe primero tu mensaje.",
    unreachable:
      "No se pudo conectar con Botloft para enviar. Copia el texto, recarga la ventana e inténtalo de nuevo.",
    other: "No se pudo enviar. Inténtalo de nuevo o copia el texto.",
  },
};

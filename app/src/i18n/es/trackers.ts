import type { Messages } from "../en";

export const trackers: Messages["trackers"] = {
  title: (bot) => `${bot} quiere seguir algo por ti`,
  kindWatch: "Algo que puede cambiar",
  kindGoal: "Una meta tuya",
  fieldTitle: "Qué seguir",
  fieldCheck: (bot) => `¿Qué debe mirar ${bot} cada vez?`,
  explain: (bot) =>
    `${bot} revisará por su cuenta en los horarios de abajo y te avisará cuando algo cambie. Cada revisión usa tu plan. Puedes pausarlo o detenerlo después.`,
  noteLabel: (bot) => `Qué decirle a ${bot} si dices que no`,
  notePlaceholder: (bot) => `Si dices que no, dile a ${bot} por qué (opcional)`,
  follow: "Seguir esto",
  decline: "Ahora no",
  followFailed: "No se pudo empezar a seguirlo",
  declineFailed: "No se pudo enviar la respuesta",
  followed: (title) => `Dijiste que sí: seguir ${title}`,
  declined: (title) => `Dijiste que no: seguir ${title}`,
  expired: (title) => `Sin respuesta a tiempo: seguir ${title}`,
};

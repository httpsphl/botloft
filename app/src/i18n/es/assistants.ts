import type { Messages } from "../en";

export const assistants: Messages["assistants"] = {
  title: "Asistentes",
  place: "Asistente",
  intro: "Agentes solo tuyos, sin equipo: cada uno con su carpeta, bueno en una sola cosa.",
  new: "Nuevo asistente",
  add: "Añadir como asistente",
  colorUnset: "Sin elegir, recibe el siguiente color de tus asistentes.",
  section: {
    open: "Ver los asistentes",
    collapse: "Contraer los asistentes",
    expand: "Expandir los asistentes",
    waiting: "un asistente te necesita",
  },
  page: {
    empty: "Ningún asistente todavía",
    emptyBody:
      "Crea uno para lo que no necesita equipo: tu agenda, las cuentas, un idioma para practicar.",
    roles: "Empieza por un rol de la Agencia",
    rolesBody: "Cada uno se vuelve un asistente tuyo, con su propio chat y carpeta.",
  },
  joined: (name) => `${name} ya es tu asistente`,
  archived: (when) => `Asistente · archivado ${when}`,
};

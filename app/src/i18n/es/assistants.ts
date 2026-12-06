import type { Messages } from "../en";

export const assistants: Messages["assistants"] = {
  title: "Asistentes",
  place: "Asistente",
  intro: "Agentes solo tuyos, sin equipo: cada uno con su carpeta, bueno en una sola cosa.",
  new: "Nuevo asistente",
  add: "Añadir como asistente",
  colorUnset: "Sin elegir, recibe el siguiente color de tus asistentes.",
  move: {
    menu: "Mover a…",
    title: (name) => `Mover a ${name}`,
    toAssistants: "Por su cuenta, solo para ti",
    agents: (count) => (count === 1 ? "1 agente" : `${count} agentes`),
    body: (name) =>
      `La carpeta de ${name} va con él, con su memoria, y empieza una conversación nueva: el chat sigue aquí, pero no recuerda lo anterior. Mientras trabaja, no puede cambiar de lugar.`,
    chief: (crew) => `${crew} se queda sin jefe.`,
    confirm: "Mover",
    failed: "No se pudo mover el agente",
  },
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
  main: {
    badge: "Principal",
    hint: "Tu asistente principal: queda arriba en la lista y en Inicio",
    make: "Hacerlo mi asistente principal",
    unmake: "Dejar de ser el principal",
    failed: "No se pudo cambiar el asistente principal",
    home: "Tu asistente principal",
    open: (name) => `Abrir la conversación con ${name}`,
    idle: "Ningún mensaje aún. Dile qué necesitas.",
    invite: {
      title: "Elige tu asistente principal",
      body: "Aquel con quien más hablas. Queda arriba en la lista y aquí en Inicio, a un clic.",
      pick: (name) => `Hacer de ${name} mi asistente principal`,
      create: "Crear mi asistente",
      later: "Ahora no",
    },
  },
  joined: (name) => `${name} ya es tu asistente`,
  archived: (when) => `Asistente · archivado ${when}`,
};

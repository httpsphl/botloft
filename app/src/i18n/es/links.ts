import type { Messages } from "../en";

export const links: Messages["links"] = {
  title: "Conexiones",
  intro: "Quién habla con quién, y desde cuándo. Arrastra de un equipo a otro para conectarlos.",
  loadFailed: "No se pudieron cargar las conexiones",
  map: "Mapa de los equipos y sus conexiones",
  agents: (count: number) => (count === 1 ? "1 agente" : `${count} agentes`),
  agentsOnly: (count: number) => (count === 1 ? "1 agente" : `${count} agentes`),
  line: (a: string, b: string) => `Conexiones entre ${a} y ${b}`,
  way: (from: string, to: string) => `${from} → ${to}`,
  kinds: {
    talk: "Conversar",
    read: "Leer los archivos",
    edit: "Cambiar los archivos",
  },
  hints: {
    talk: (to: string) => `Ver los agentes de ${to} y mandarles mensajes y tareas`,
    read: (to: string) => `Leer los archivos de ${to} y de su carpeta de trabajo`,
    edit: (to: string) => `También cambiar y crear archivos de ${to}`,
  },
  since: (date: string) => `desde ${date}`,
  whole: (crew: string) =>
    `Vale para todos los agentes de ${crew}, también los que entren después.`,
  answers: (who: string, whom: string) =>
    `Aun así, ${who} responde a los agentes de ${whom} que le escriben.`,
  oneAgent: (agent: string, crew: string) => `${agent}, de ${crew}`,
  agentLinks: "Agentes conectados uno a uno",
  agentLinkRemove: (what: string) => `Quitar la conexión de ${what}`,
  talksTo: "Habla con",
  heardBy: "Lo alcanzan",
  nobody: "Nadie todavía.",
  /** The band of the map where the assistants are (spec 46). */
  assistants: "Asistentes",
  members: "Sus agentes",
  linkTo: "Conectar con…",
  pickTitle: (what: string) => `Conectar ${what} con…`,
  search: "Buscar un equipo o un agente",
  wholeCrew: (crew: string) => `Todo el equipo ${crew}`,
  noMatch: "Nada con ese nombre.",
  unlink: "Desconectar",
  unlinked: (a: string, b: string) => `${a} y ${b} ya no hablan`,
  failed: "No se pudo cambiar la conexión",
  all: (count: number) => (count > 0 ? `Todas las conexiones (${count})` : "Todas las conexiones"),
  empty:
    "Ningún equipo habla con otro todavía. Arrastra de un equipo a otro, o elige uno y usa Conectar con….",
  pick: "Elige un equipo o una línea para ver sus conexiones.",
  close: "Volver a todas las conexiones",
  open: "Conexiones…",
  elsewhere: "Las conexiones de equipos enteros están en la página Conexiones.",
  openPage: "Abrir Conexiones",
};

import type { Messages } from "../en";

export const assistants: Messages["assistants"] = {
  title: "Asistentes",
  place: "Asistente",
  intro: "Agentes solo tuyos, sin equipo: cada uno con su carpeta y una sola cosa que hace bien.",
  new: "Nuevo asistente",
  add: "Añadir como asistente",
  colorUnset: "Sin elegir, recibe el siguiente color de tus asistentes.",
  move: {
    menu: "Mover a…",
    title: (name) => `Mover a ${name}`,
    toAssistants: "Por su cuenta, solo para ti",
    agents: (count) => (count === 1 ? "1 agente" : `${count} agentes`),
    body: (name) =>
      `La carpeta de ${name} se muda con su memoria, y ${name} empieza una conversación nueva: el chat sigue aquí, pero no recuerda lo anterior. Mientras trabaja, no puede cambiar de lugar.`,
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
    make: "Marcar como mi asistente principal",
    unmake: "Dejar de ser el principal",
    failed: "No se pudo cambiar el asistente principal",
    leave: {
      title: (name) => `¿Dejar de usar a ${name} como asistente principal?`,
      swapTitle: "¿Cambiar el asistente principal?",
      confirm: "Sí, cambiar",
      body: (name) =>
        `${name} deja de ser el asistente principal. Las novedades de ${name} se detienen y no vuelven solas, la pestaña Ideas desaparece y ${name} deja de hablar con los otros equipos.`,
    },
    losesNote: (name) =>
      `${name} deja de ser el asistente principal: las novedades se detienen y la pestaña Ideas desaparece.`,
    home: "Tu asistente principal",
    open: (name) => `Abrir la conversación con ${name}`,
    idle: "Ningún mensaje aún. Dile qué necesitas.",
    news: (count) => (count === 1 ? "1 novedad por leer" : `${count} novedades por leer`),
    attention: (count) =>
      count === 1
        ? "1 seguimiento necesita tu atención"
        : `${count} seguimientos necesitan tu atención`,
    invite: {
      title: "Elige tu asistente principal",
      body: "Con quien más hablas. Queda arriba en la lista y aquí en Inicio, a un clic.",
      pick: (name) => `Hacer de ${name} mi asistente principal`,
      create: "Crear mi asistente",
      later: "Ahora no",
    },
  },
  welcome: {
    hello: (owner) => (owner ? `¡Hola, ${owner}!` : "¡Hola!"),
    intro: "Soy tu asistente principal aquí en Botloft.",
    ask: "¿Cómo quieres llamarme?",
    other: "Otro nombre",
    confirm: "Usar este nombre",
    failed: "No se pudo guardar el nombre",
    about: [
      "Trabajo donde corre tu Botloft: navego por páginas, cuido los archivos de mi carpeta y sigo rutinas a las horas que marques.",
      "Cuando algo necesita tu permiso, te lo pido antes de hacerlo.",
    ],
    tools: "Para que use tu correo, tu agenda y otros servicios, actívalos en Herramientas.",
    openTools: "Abrir Herramientas",
    tabs: "En las pestañas de arriba: Ideas de qué pedirme, Seguimiento para lo que vigilo por ti y Novedades para lo que te dejo para leer.",
    named: "Elegiste el nombre.",
    names: ["Lía", "Teo", "Nico", "Sol", "Mar", "Lolo"],
    role: "Me ayuda en el día a día",
    instructions:
      "Eres mi asistente personal. Responde de forma corta y directa. Antes de empezar algo grande, confirma conmigo lo que quiero.",
  },
  topics: {
    title: "Nueva conversación",
    intro: (name) =>
      `Una conversación por tema hace que cada una sea fácil de seguir. Todas son con ${name}.`,
    blank: "Conversación en blanco",
    blankHint: "Empieza con cualquier cosa.",
    list: {
      build: {
        title: "Armar equipos",
        hint: "Cuéntale cómo es tu trabajo y arma equipos, agentes y rutinas.",
      },
      agenda: { title: "Agenda", hint: "Citas, plazos y recordatorios." },
      money: {
        title: "Cuentas y compras",
        hint: "Cuentas por pagar, precios para comparar, compras por decidir.",
      },
      research: { title: "Investigaciones", hint: "Temas para investigar, con las fuentes." },
    },
  },
  joined: (name) => `${name} ya es tu asistente`,
  archived: (when) => `Asistente · archivado ${when}`,
};

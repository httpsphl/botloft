import type { Messages } from "../en";

export const bots: Messages["bots"] = {
  states: {
    offline: { label: "Detenido", hint: "No está en ejecución." },
    launching: { label: "Iniciando", hint: "Claude Code se está iniciando." },
    idle: { label: "Disponible", hint: "Listo para trabajar." },
    sleeping: {
      label: "Durmiendo",
      hint: "No usa memoria y se despierta solo cuando llega un mensaje, una rutina o un aviso. La primera respuesta tarda unos segundos más.",
    },
    busy: { label: "Trabajando", hint: "Trabajando en algo." },
    needs_approval: {
      label: "Necesita aprobación",
      hint: "Esperando a que permitas o deniegues una herramienta en su chat.",
    },
    rate_limited: {
      label: "Límite de uso",
      hint: "Tu plan de Claude alcanzó su límite de uso; los mensajes esperan hasta que se restablezca.",
    },
    auth_error: {
      label: "Necesita iniciar sesión",
      hint: "Claude Code no tiene una sesión iniciada, o la cuenta no se puede usar. Inicia sesión en Claude y el agente vuelve a iniciarse solo. ¿Ya iniciaste sesión? Revisa tu plan de Claude y luego reinicia el agente.",
    },
    backoff: {
      label: "Reiniciando",
      hint: "Se detuvo de forma inesperada; Botloft lo vuelve a iniciar en breve.",
    },
    archived: { label: "Archivado", hint: "Archivado." },
    paused: { label: "En pausa", hint: "En pausa; reanúdalo para iniciarlo." },
  },
  chief: {
    badge: "Jefe",
    hint: (crew: string) => `Dirige ${crew}: planea el trabajo y sugiere agentes nuevos`,
  },
  header: {
    noRole: "Sin rol",
    pause: "Pausar",
    resume: "Reanudar",
    restart: "Reiniciar",
    showDetails: "Mostrar detalles",
    hideDetails: "Ocultar detalles",
    panels: "Paneles",
    more: "Más acciones del agente",
    menuOf: (name: string) => `Acciones de ${name}`,
    edit: "Editar",
    restartFresh: "Reiniciar con una conversación nueva",
    openFolder: "Abrir carpeta",
    makeChief: "Hacer jefe del equipo",
    stopChief: "Dejar de ser jefe",
    markUnread: "Marcar como no leído",
    doneOn: (bot) => `Avisarme cuando ${bot} termine`,
    doneOff: (bot) => `No avisarme cuando ${bot} termine`,
    markRead: "Marcar como leído",
    archive: "Archivar agente",
    delete: "Eliminar agente",
    failed: {
      pause: "No se pudo pausar el agente",
      resume: "No se pudo reanudar el agente",
      restart: "No se pudo reiniciar el agente",
      openFolder: "No se pudo abrir la carpeta",
      chief: "No se pudo cambiar el jefe",
      archive: "No se pudo archivar el agente",
      delete: "No se pudo eliminar el agente",
    },
    fresh: {
      title: "¿Empezar una conversación nueva?",
      confirm: "Reiniciar",
      body: (name: string) =>
        `${name} se reinicia sin su conversación actual. Su carpeta y su CLAUDE.md se quedan como están.`,
    },
    archiveConfirm: {
      title: (name: string) => `¿Archivar ${name}?`,
      confirm: "Archivar agente",
      body: "El agente se detiene y sale del equipo. Los mensajes que aún lo esperan no se entregan.",
    },
    deleteConfirm: {
      title: (name: string) => `¿Eliminar ${name}?`,
      confirm: "Eliminar agente",
      removed: (name: string, running: boolean) =>
        `${name} ${running ? "se detiene ahora y sale" : "sale"} de Botloft para siempre, con su conversación, sus rutinas y las tareas en las que participaba. No se puede deshacer.`,
      chief: (crew: string) => `${crew} se queda sin jefe.`,
      kept: (name: string) =>
        `La carpeta de ${name} sigue en tu ordenador, con todo lo que contiene:`,
      recycle: "Enviar esta carpeta a la Papelera",
      recycled: (name: string) =>
        `La carpeta de ${name} va a la Papelera, de donde todavía puedes recuperarla:`,
    },
  },
  dialog: {
    newTitle: "Nuevo agente",
    editTitle: (name: string) => `Editar ${name}`,
    create: "Crear agente",
    save: "Guardar",
    name: "Nombre",
    namePlaceholder: "Revisor",
    nameHint: "Los otros agentes lo llaman por el @ que se forma con este nombre.",
    role: "Rol",
    rolePlaceholder: "Revisa los pull requests antes de fusionarlos",
    instructions: "Instrucciones",
    instructionsPlaceholder:
      "Cómo trabaja este agente, qué puede hacer por su cuenta y cuándo debe preguntar.",
    instructionsHint:
      "Se guardan ahora en las reglas del agente; el agente las lee la próxima vez que se inicie.",
    newChief: {
      title: "Jefe nuevo",
      instructionsPlaceholder:
        "Para qué es el equipo: el jefe lee esto, planea el trabajo y reparte las tareas.",
      replaces: (name: string) => `${name} deja de ser el jefe y sigue en el equipo.`,
    },
    planFirst: {
      title: "Mostrar el plan antes de tareas largas",
      hint: (bot: string) =>
        `${bot} dice lo que va a hacer antes de un trabajo largo y espera 20 segundos, para que lo cambies o lo canceles.`,
    },
    fullAccess: {
      title: "Ejecutar cualquier comando sin preguntar",
      off: "Desactivado: solo ejecuta los comandos de la lista de abajo.",
      on: "Activado: ejecuta cualquier comando sin preguntarte, y un comando puede leer o cambiar todo lo que tú puedes. Solo para un agente de confianza.",
    },
    commands: {
      title: "Comandos que este agente puede ejecutar",
      placeholder: "git status\nnpm test",
      hint: "Un comando por línea; puede ejecutar estos y lo que empiece con ellos, sin preguntarte. No puede preguntar, así que todo lo demás se rechaza. Un * solo permite ejecutar cualquier cosa. El agente se reinicia para usar la lista.",
    },
    agent: {
      title: "Funciona con",
      names: {
        claude: "Claude Code",
        agy: "Antigravity (experimental)",
        codex: "Codex",
      },
      experimental:
        "Experimental. Este agente no puede preguntarte antes de actuar. Trabaja con archivos de sus propias carpetas y usa las herramientas del equipo, pero no ejecuta comandos, y no tiene medidor de uso ni elección de modelo.",
      experimentalCodex:
        "Experimental. Este agente te pregunta antes de cambiar un archivo o ejecutar un comando, como Claude Code. Todavía puede leer cualquier archivo.",
    },
    color: "Color",
    swatch: (color: string) => `Color ${color}`,
    logoColors: "Colores del logo del equipo",
    colorUnset: "Si no eliges uno, el agente recibe el siguiente color del equipo.",
    custom: "Elegir cualquier color",
    picker: {
      area: "Saturación y brillo",
      areaValue: (saturation: string, brightness: string) =>
        `Saturación ${saturation}, brillo ${brightness}`,
      hue: "Tono",
      hex: "Hex",
      channels: { r: "R", g: "G", b: "B" },
    },
  },
  notices: {
    crewPaused: (crew: string) => `El equipo ${crew} está en pausa`,
    crewPausedBody: "Sus agentes siguen detenidos hasta que reanudes el equipo.",
    programMissing: (name: string) => `${name} no se encontró`,
    programMissingBody: "Instálalo o dile a Botloft dónde está, en Configuración.",
    apiKey: "Una clave guardada en Windows está estorbando",
    apiKeyBody:
      "Tus agentes usan ANTHROPIC_API_KEY, guardada en las variables de entorno de Windows, en lugar de tu cuenta de Claude, y no funciona. Quítala (o corrígela) y reinicia el agente.",
  },
  details: {
    title: (name: string) => `Acerca de ${name}`,
    heading: "Detalles",
    edit: (name) => `Editar ${name}`,
    about: "Acerca de",
    engine: "Motor",
    model: "Modelo",
    showAll: "Ver todo",
    showLess: "Ver menos",
    write: "Escribir instrucciones",
    shortcuts: {
      title: "En Ajustes",
      desktop: "Tu escritorio",
      desktopCount: (count) =>
        count === 0 ? "Ninguna app todavía" : count === 1 ? "1 app" : `${count} apps`,
      chromeOn: "Puede usarlo",
      chromeOff: "No permitido",
      keys: "Claves",
      keysCount: (count) =>
        count === 0 ? "Ninguna todavía" : count === 1 ? "1 clave" : `${count} claves`,
      tools: "Herramientas",
      skills: "Skills",
      none: "Ninguna todavía",
    },
    close: "Cerrar detalles",
    noRole: "Todavía sin rol.",
    folder: "Carpeta",
    process: "Proceso",
    notStarted: "no iniciado",
    generation: (generation: number) => `generación ${generation}`,
    instructions: "Instrucciones",
    noInstructions: "Ninguna todavía.",
    always: "Permitido sin preguntar",
    alwaysNone: (bot: string) =>
      `Nada todavía. Cuando ${bot} pida algo, "Permitir siempre" lo pone aquí.`,
    alwaysRemove: (what: string) => `Volver a preguntar: ${what}`,
    alwaysRemoveFailed: "No se pudo quitar",
    crews: "Otros equipos",
    crewsNone: (bot) =>
      `${bot} solo llega a su propio equipo. Cuando pida otro, "Siempre" lo pone aquí.`,
    crewsWhole: (crew) => `Todo el equipo ${crew}`,
    crewsBot: (bot, crew) => `${bot}, del equipo ${crew}`,
    crewsRemove: (what) => `Quitar el acceso: ${what}`,
    crewsRemoveFailed: "No se pudo quitar el acceso",
    crewsKinds: { talk: "hablar", read: "leer archivos", edit: "editar archivos" },
  },
  wear: {
    title: "Accesorios",
    sameAsCrew: "Los del equipo",
    own: "Propios",
    hat: "Sombrero",
    hats: { none: "Ninguno", beret: "Boina", beanie: "Gorro", party: "De fiesta" },
    glasses: "Gafas",
    glassesKinds: { none: "Ninguna", round: "Redondas", square: "Cuadradas", shades: "De sol" },
    headphones: "Auriculares",
    off: "Sin",
    on: "Con",
    chiefCrown: "Como jefe del equipo, lleva la corona.",
    crewTitle: "Accesorios del equipo",
    crewHint:
      "Todo agente del equipo los lleva, salvo los que tienen los suyos. El jefe lleva la corona.",
    shapeNote: "La forma viene de la función: cada tipo de trabajo tiene la suya.",
  },
};

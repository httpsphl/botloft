import type { Messages } from "../en";

export const crews: Messages["crews"] = {
  newCrew: "Nuevo equipo",
  newBot: "Nuevo agente",
  /** The crew menu's item that opens the crew's name, color and logo. */
  edit: "Editar equipo",
  save: "Guardar",
  /** The crew's automatic mode (spec 7.4): a switch in the new-crew form and in the crew's header. */
  autoMode: {
    label: "Modo automático",
    short: "Automático",
    hint: "Todos los agentes de este equipo trabajan sin preguntar en cada paso, incluidos los que añadas después. Lo que sea arriesgado sigue llegando a ti.",
    failed: "No se pudo cambiar el modo automático",
  },
  paused: "En pausa",
  sidebar: {
    menuOf: (crew) => `Acciones de ${crew}`,
    label: "Equipos",
    noMessages: "Aún no hay mensajes",
    fromOwner: (text: string) => `Tú: ${text}`,
    awaitingApproval: (text: string) => `Esperando aprobación: ${text}`,
    showedPlan: (text: string) => `Plan: ${text}`,
    unread: "sin leer",
    unreadCount: (count: number) => `${count} sin leer`,
    moveUp: "Mover arriba",
    moveDown: "Mover abajo",
    showAll: "Ver todos los equipos",
    collapseAll: "Contraer todos los equipos",
    expandAll: "Expandir todos los equipos",
    collapse: (crew: string) => `Contraer ${crew}`,
    expand: (crew: string) => `Expandir ${crew}`,
    waiting: "un agente te necesita",
    filters: {
      label: "Filtrar conversaciones",
      all: "Todas",
      needs: "Te necesitan",
      working: "Trabajando",
      unread: "Sin leer",
    },
  },
  overview: {
    count: (count: number) => (count === 1 ? "1 equipo" : `${count} equipos`),
    working: (count: number) => (count === 1 ? "1 trabajando" : `${count} trabajando`),
    waiting: (count: number) => (count === 1 ? "1 te necesita" : `${count} te necesitan`),
    calm: "Todo tranquilo",
    noBots: "Ningún agente todavía",
  },
  /** The crew's logo (spec 43), in the crew dialog. */
  logo: {
    label: "Logo",
    hint: "La marca de la empresa o del proyecto, para encontrar este equipo de un vistazo.",
    choose: "Elegir imagen…",
    remove: "Quitar",
    drop: "Arrastra o pega una imagen",
    background: "Fondo",
    backgrounds: {
      auto: "Automático",
      light: "Claro",
      dark: "Oscuro",
      crew: "Color del equipo",
    },
    site: {
      open: "Buscar en el sitio",
      label: "Sitio de la empresa",
      placeholder: "ejemplo.com",
      search: "Buscar",
      searching: "Buscando…",
      found: "Imágenes encontradas en el sitio",
      use: (size: string) => `Usar esta (${size})`,
      errors: {
        logo_site_address: "Escribe la dirección de un sitio, como ejemplo.com.",
        logo_site_unreachable:
          "No se pudo abrir ese sitio. Revisa la dirección e inténtalo de nuevo.",
        logo_site_nothing:
          "No se encontró ningún logo en ese sitio. Guarda la imagen del sitio y elígela aquí.",
      },
    },
    errors: {
      logo_too_big: "Esta imagen pasa de 5 MB.",
      logo_svg: "No se pudo leer este SVG. Guárdalo como PNG e inténtalo de nuevo.",
      logo_not_a_picture:
        "Esto no es una imagen que Botloft lea. Usa PNG, JPEG, WebP, GIF, ICO o SVG.",
      logo_empty: "Esta imagen no tiene nada que mostrar: es toda transparente.",
    },
    failed: "No se pudo guardar el logo",
  },
  agentColors: {
    title: "Colores de los agentes",
    colors: "Colores sacados del logo",
    keep: "Como están",
    logo: "Colores del logo",
    varied: "Colores variados",
    hint: "Los agentes nuevos de este equipo reciben los colores del logo. Los que ya existen solo cambian desde aquí.",
    hintPlain: "Pinta todos los agentes del equipo de una vez.",
    willPaint: "Al guardar, los agentes quedan así.",
    willPaintNew: "Al guardar, los agentes reciben los colores del logo nuevo.",
    none: "Este logo solo tiene blanco, negro o gris: los agentes siguen con los colores de siempre.",
  },
  dialog: {
    color: "Color",
    noColor: "Sin color",
    swatch: (color: string) => `Color ${color}`,
    folder: "Carpeta de trabajo",
    folderHint: "Donde los agentes guardan lo que hacen. Puede ser una carpeta que ya usas.",
    folderDefault: "Una carpeta nueva dentro de Botloft",
    chooseFolder: "Elegir carpeta…",
    pickTitle: "Elige dónde trabaja el equipo",
    useDefault: "Usar una carpeta nueva",
    goal: "¿Para qué es este equipo?",
    goalPlaceholder: "Crear y mantener la web de mi panadería",
    goalHint:
      "El equipo empieza con un jefe, que lee esto, planea el trabajo y sugiere los agentes que necesita.",
    chiefModel: "Modelo del jefe",
    chiefName: "Jefe",
    chiefRole: "Dirige el equipo: planea el trabajo, sugiere agentes nuevos y reparte las tareas",
    editTitle: "Editar equipo",
    create: "Crear equipo",
    name: "Nombre",
    namePlaceholder: "Investigación",
    createHint: "Los agentes de un equipo pueden enviarse mensajes y comparten una carpeta.",
    renameHint: (slug: string) => `La carpeta conserva su nombre (${slug}).`,
  },
  view: {
    bots: (count: number) => (count === 1 ? "1 agente" : `${count} agentes`),
    pausedNote: "en pausa: sus agentes siguen detenidos hasta que lo reanudes",
    pause: "Pausar equipo",
    resume: "Reanudar equipo",
    moreActions: "Más acciones del equipo",
    folder: (path: string) => `Trabaja en ${path}`,
    openFolder: "Abrir carpeta de trabajo",
    openFolderHint: "Haz clic para abrirla",
    changeFolder: "Cambiar carpeta de trabajo…",
    moveTitle: (crew: string) => `¿Mover ${crew} a otra carpeta?`,
    moveBody: (path: string) =>
      `Los agentes trabajarán en ${path}. Cada uno se reinicia cuando termine lo que está haciendo. Lo que ya hicieron se queda donde está.`,
    move: "Mover",
    archive: "Archivar equipo",
    delete: "Eliminar equipo",
    tabs: {
      label: "Vistas del equipo",
      bots: "Agentes",
      timeline: "Línea de tiempo",
      tasks: "Tareas",
    },
    timelineEmpty:
      "Aún no hay mensajes. Escríbele a un agente abajo; lo que los agentes se envían entre sí también aparece aquí.",
    archiveTitle: (crew: string) => `¿Archivar ${crew}?`,
    archiveBody: (bots: number) =>
      bots === 0
        ? "El equipo sale de la app."
        : `El equipo sale de la app. ${bots === 1 ? "Su agente se detiene" : `Sus ${bots} agentes se detienen`}, y los mensajes que aún ${bots === 1 ? "lo" : "los"} esperan no se entregan.`,
    deleteTitle: (crew: string) => `¿Eliminar ${crew}?`,
    deleteBody: (crew: string, bots: number, running: boolean) =>
      bots === 0
        ? `${crew} sale de Botloft para siempre. No se puede deshacer.`
        : `${crew} y ${bots === 1 ? "su agente" : `sus ${bots} agentes`} ${running ? "se detienen ahora y salen" : "salen"} de Botloft para siempre, con sus conversaciones, rutinas y tareas. No se puede deshacer.`,
    deleteKept:
      "Las carpetas siguen en tu ordenador, con todo lo que contienen: la carpeta de cada agente y la carpeta de trabajo del equipo:",
    deleteRecycle: "Enviar las carpetas del equipo a la Papelera",
    deleteRecycled:
      "La carpeta del equipo va a la Papelera, con la carpeta de cada agente y la carpeta de trabajo dentro. Todavía puedes recuperarla de allí:",
    deleteRecycledChosen:
      "La carpeta de cada agente va a la Papelera, de donde todavía puedes recuperarla. La carpeta de trabajo que elegiste se queda donde está:",
    failed: {
      pause: "No se pudo pausar el equipo",
      resume: "No se pudo reanudar el equipo",
      changeFolder: "No se pudo cambiar la carpeta",
      openFolder: "No se pudo abrir la carpeta",
      archive: "No se pudo archivar el equipo",
      delete: "No se pudo eliminar el equipo",
    },
  },
  bots: {
    empty: (crew: string) => `Aún no hay agentes en ${crew}.`,
    emptyHint:
      "Un agente es una sesión de Claude Code que sigue en marcha, con su propia carpeta y su rol.",
    noRole: "Aún sin rol.",
    lastActive: (when: string) => `Última actividad: ${when}`,
    nothingYet: "Nada hecho aún",
  },
  tasks: {
    show: "Mostrar",
    open: "Abiertas",
    all: "Todas",
    list: "Tareas",
    noOpen: "No hay tareas abiertas. Los agentes se crean tareas entre sí con send_message.",
    none: "Aún no hay tareas. Los agentes se crean tareas entre sí con send_message.",
    status: {
      open: "Abierta",
      done: "Completada",
      failed: "Falló",
      cancelled: "Cancelada",
      expired: "Vencida",
    },
    archivedBot: "un agente archivado",
    asked: "le pidió a",
    hop: (hops: number) => `paso ${hops}`,
    hopHint: "Posición en una cadena de delegaciones",
    due: (time: string) => `vence ${time}`,
    overdue: (time: string) => `atrasada, venció ${time}`,
    ended: (status: string, time: string) => `${status.toLowerCase()} ${time}`,
  },
};

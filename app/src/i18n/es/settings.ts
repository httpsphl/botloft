import type { Messages } from "../en";

export const settings: Messages["settings"] = {
  title: "Configuración",
  background: "En segundo plano",
  keepWorking: "Seguir trabajando después de cerrar Botloft",
  keepWorkingOn:
    "Tus agentes siguen trabajando y respondiendo después de que cierras esta ventana.",
  keepWorkingOff:
    "Al cerrar Botloft, todos los agentes se detienen. Siguen donde se quedaron cuando lo vuelves a abrir.",
  tray: "Mostrar Botloft junto al reloj",
  trayOn:
    "Con la ventana cerrada, su icono queda junto al reloj: un clic abre Botloft, y te avisa cuando un agente te necesita.",
  trayOff: "Cerrar la ventana cierra Botloft. Los agentes siguen trabajando, sin icono ni avisos.",
  startWithSystem: (system: string) => `Iniciar con ${system}`,
  startWithSystemOn: (system: string) =>
    `Cuando inicias sesión en ${system}, tus agentes vuelven a trabajar solos, sin abrir esta ventana.`,
  startWithSystemOff: "Después de reiniciar el equipo, los agentes esperan a que abras Botloft.",
  openAtSignIn: (system: string) => `Abrir la ventana al iniciar sesión en ${system}`,
  openAtSignInOn: (system: string) =>
    `La ventana de Botloft se abre cuando inicias sesión en ${system}.`,
  openAtSignInNearClock: "Botloft empieza junto al reloj, sin abrir la ventana.",
  openAtSignInOff: "La ventana solo se abre cuando abres Botloft.",
  alerts: "Avisos",
  notifyNeeds: "Cuando un agente te necesite",
  notifyNeedsHint: (system: string) =>
    `Un aviso de ${system} cuando un agente pide permiso o necesita que inicies sesión, si Botloft no está al frente.`,
  notifyDone: "Cuando un agente termine",
  notifyDoneHint:
    "Un aviso cuando un agente termina lo que estaba haciendo, después de que vuelva el trabajo que pasó a otros agentes. El menú de cada agente lo cambia solo para él.",
  notifyRoutineFailed: "Cuando una rutina falle",
  notifyRoutineFailedHint:
    "Un aviso con el agente y la rutina. Un teléfono conectado también recibe un aviso, sin decir de qué se trata.",
  markReplies: "Marcar el icono cuando un agente responda",
  markRepliesHint:
    "Un punto en el icono de Botloft en la barra de tareas mientras haya una conversación sin leer.",
  sound: "Reproducir un sonido",
  soundHint: "Un sonido corto con cada aviso, también con Botloft al frente.",
  appSounds: "Sonidos de la app",
  appSoundsHint:
    "Sonidos suaves con Botloft al frente: mensaje enviado, respuesta o archivo en el chat abierto, agente o equipo nuevo.",
  alertsNeedTray:
    "Con la ventana cerrada, los avisos solo llegan con Botloft junto al reloj (en General).",
  keepAwake: "Mantener el equipo despierto mientras los agentes trabajan",
  keepAwakeHint: "Igual se suspende si cierras la tapa o eliges Suspender.",
  sleepAfter: "Los agentes inactivos duermen después de",
  sleepAfterHint:
    "Un agente dormido no usa memoria y se despierta solo cuando llega un mensaje, una rutina o un aviso. Su primera respuesta tarda unos segundos más.",
  sleepAfterChoices: { 15: "15 minutos", 30: "30 minutos", 60: "1 hora", 0: "Nunca" },
  history: "Historial",
  historyKeep: "Guardar las conversaciones durante",
  historyHint:
    "Las conversaciones, los mensajes y las ejecuciones de rutinas más antiguas se borran de Botloft para siempre. Lo que aún te espera se queda, y también la memoria de los agentes y los archivos de sus carpetas.",
  historyChoices: { 0: "Siempre", 30: "30 días", 90: "90 días", 365: "1 año" },
  historyDaysCustom: (days: number) => `${days} días`,
  historyConfirmTitle: "¿Borrar ahora las conversaciones más antiguas?",
  historyConfirmBody: (kept: string) =>
    `Las conversaciones, los mensajes y las ejecuciones de rutinas de más de ${kept} se borran de Botloft para siempre, ahora y en adelante. Los agentes conservan su memoria y los archivos de sus carpetas se quedan.`,
  historyConfirm: "Borrar las más antiguas",
  saveFailed: "No se pudo cambiar el ajuste",
  pages: "Partes de la configuración",
  general: "General",
  defaultAgent: "Los agentes nuevos funcionan con",
  experimentalAgents: "Agentes experimentales",
  showExperimental: "Poder elegir Antigravity y Codex",
  showExperimentalOff: "Apagado: los agentes nuevos siempre funcionan con Claude Code.",
  showExperimentalOn:
    "Todavía en pruebas. Un agente que funciona con Codex puede leer cualquier archivo de este equipo, y uno que funciona con Antigravity no puede preguntarte antes de actuar. Los agentes ya creados con ellos siguen funcionando igual.",
  defaultAgentHint:
    "Vale para los agentes nuevos, el jefe de un equipo nuevo y los agentes que añade una plantilla. Cada agente conserva el motor con el que se creó.",
  programFound: (version: string, path: string) => `Encontrado: ${path} (${version})`,
  programFoundNoVersion: (path: string) => `Encontrado: ${path}`,
  programMissing: (name: string) =>
    `${name} no se encontró en este equipo. Instálalo o indica abajo dónde está.`,
  programPath: (name: string) => `Dónde está ${name}`,
  programPlaceholder: "Ruta completa del programa",
  programSave: "Guardar",
  programFailed: "No se pudo guardar la ruta",
  programHint:
    "Déjalo como está si se encontró el agente. Si lo instalaste con un gestor como mise o npm, pega la ruta completa de su programa.",
  chat: "Chat",
  enterSends: "Enter envía el mensaje",
  enterSendsOn: "Shift+Enter empieza una nueva línea.",
  enterSendsOff: "Enter empieza una nueva línea, y Ctrl+Enter envía.",
  followBot: "Abrir el navegador y las pantallas cuando un agente empiece a usarlos",
  followBotOn: "El panel se abre junto al chat, para que veas lo que hace el agente.",
  followBotOff: "El botón del panel muestra un punto, y lo abres cuando quieras.",
  approvalWait: "Cuánto espera tu respuesta un pedido de permiso",
  approvalWaitHint: "Sin respuesta en ese tiempo, el pedido del agente se deniega y sigue sin eso.",
  waitFor: (minutes: number) =>
    minutes < 60 || minutes % 60 !== 0
      ? `${minutes} min`
      : minutes === 60
        ? "1 hora"
        : `${minutes / 60} horas`,
  lessMotion: "Menos animaciones",
  lessMotionHint: (system: string) =>
    `La ventana queda quieta, como cuando los efectos de animación de ${system} están desactivados.`,
  appearance: "Apariencia",
  theme: "Tema",
  themes: { system: "Sistema", light: "Claro", dark: "Oscuro" },
  size: "Tamaño",
  sizeHint: "Ctrl+= y Ctrl+- también cambian el tamaño, y Ctrl+0 vuelve al predeterminado.",
  language: "Idioma",
  archived: "Archivados",
  security: "Claves pegadas",
  archivedIntro:
    "Los agentes y los equipos que archivaste están detenidos y fuera de la vista, y Botloft todavía guarda sus conversaciones. Restaura uno para traerlo de vuelta y encenderlo otra vez, o elimínalo para quitarlo para siempre.",
  archivedEmpty: "No hay nada archivado.",
  archivedLoadFailed: "No se pudo cargar lo archivado",
  archivedCrew: (bots: number, when: string) =>
    `Equipo · ${bots === 1 ? "1 agente" : `${bots} agentes`} · archivado ${when}`,
  archivedBot: (crew: string, when: string) => `Agente de ${crew} · archivado ${when}`,
  deleteArchived: "Eliminar",
  deleteArchivedOne: (name: string) => `Eliminar ${name}`,
  restoreArchived: "Restaurar",
  restoreArchivedOne: (name: string) => `Restaurar ${name}`,
  restoreFailed: (name: string) => `No se pudo restaurar ${name}`,
  about: "Acerca de",
  backup: "Historial y copias",
  storage: "Espacio en disco",
  tools: "Herramientas",
  logins: "Inicios de sesión",
  skills: "Skills",
  plugins: "Plugins",
  keys: "Claves de los agentes",
  permissions: "Permisos",
  account: "Cuenta",
  phone: "Móvil",
  groupApp: "App",
  groupAgents: "Agentes",
  groupSafety: "Seguridad y datos",
  groupAccount: "Cuenta",
  agents: "Agentes",
  usage: "Uso y costos",
  server: "Servidor y dispositivos",
  agentsWork: "Mientras trabajan",
  open: "Configuración (Ctrl+,)",
  search: "Buscar en los ajustes",
  searchNone: (query: string) => `Nada en los ajustes coincide con "${query}".`,
  searchIn: (page: string) => `En ${page}`,
  backupNeedsAccount: "Las copias en la nube necesitan tu cuenta.",
  goToAccount: "Ir a Cuenta",
  copiesTitle: "Copias en la nube",
  claudeCode: (version: string) => `Claude Code ${version}`,
  botloft: (version: string) => `Botloft ${version}`,
  checkUpdates: "Buscar actualizaciones",
  checking: "Buscando…",
  upToDate: "Tienes la versión más reciente.",
  updateFound: (version: string) => `Salió Botloft ${version}.`,
  seeUpdate: "Ver la actualización",
  checkFailed: "No se pudieron buscar actualizaciones. Inténtalo más tarde.",
  licenseNote:
    "Botloft es gratis para uso personal. Para usarlo en el trabajo o en una empresa, pide permiso antes.",
  license: "Licencia",
  thirdParty: "Licencias de terceros",
  openFailed: "No se pudo abrir la página",
};

import type { Messages } from "../en";

export const engines: Messages["engines"] = {
  title: "Dónde funcionan tus agentes",
  intro:
    "Activa los que usas. Cada uno trabaja con tu propia cuenta allí, y un equipo puede mezclarlos.",
  maker: {
    claude: "De Anthropic",
    agy: "De Google",
    codex: "De OpenAI",
  },
  trial: "En prueba",
  codexReads: "Un agente en Codex puede leer cualquier archivo de esta computadora.",
  lastOne: "Al menos uno queda activado.",
  stuck: (name) => `Los agentes en ${name} esperan hasta que esto se resuelva.`,
  stage: {
    looking: "Buscando en esta computadora…",
    missing: "No se encontró en esta computadora.",
    missingThere: "No se encontró en la computadora donde funciona Botloft.",
    broken: "Se encontró, pero no se abrió.",
    old: (version, needs) =>
      `La versión ${version} es antigua: Botloft necesita la ${needs} o una más nueva.`,
    signedOut: (version) => `Instalado, versión ${version}. Falta iniciar sesión.`,
    found: "Instalado en esta computadora.",
    foundVersion: (version) => `Instalado, versión ${version}.`,
    ready: (version) => `Listo: versión ${version}, con la sesión iniciada.`,
  },
  setup: {
    install: (name) => `Instalar ${name}`,
    installing: "Instalando…",
    installingNote:
      "Se abrió una ventana con el instalador. Déjala abierta; se cierra al terminar.",
    installFailed: "La instalación no terminó",
    installFailedBody:
      "Inténtalo de nuevo. Si vuelve a fallar, la guía muestra cómo instalarlo a mano.",
    update: (name) => `Actualizar ${name}`,
    updating: "Actualizando…",
    updatingNote:
      "Se abrió una ventana con la actualización. Déjala abierta; se cierra al terminar.",
    updateFailed: "La actualización no terminó",
    updateFailedBody: "Inténtalo de nuevo. Si vuelve a fallar, instálalo otra vez con la guía.",
    signIn: (name) => `Iniciar sesión en ${name}`,
    signingIn: "Esperando a que inicies sesión…",
    signingInNote: (name) =>
      `Se abrió una ventana con el inicio de sesión de ${name}. Termínalo en el navegador; Botloft sigue solo.`,
    signInFailed: "El inicio de sesión no terminó",
    signInFailedBody:
      "Inténtalo de nuevo y termina el inicio de sesión en el navegador antes de cerrar la ventana.",
    guide: "Instalar a mano",
    openFailed: "No se pudo abrir el enlace",
    lookAgain: "Buscar de nuevo",
    lookFailed: "No se pudo buscar de nuevo",
    inTerminal: "En la terminal de la computadora donde funciona Botloft, usa:",
  },
  account: { claude: "Claude", agy: "Antigravity", codex: "Codex" },
  more: "Más opciones",
  elsewhere: "Está instalado en otro lugar",
  path: (name) => `Dónde está ${name}`,
  pathPlaceholder: "Ruta completa del programa",
  pathSave: "Guardar",
  pathForget: "Buscar en los lugares habituales",
  pathFailed: "No se pudo guardar la ruta",
  pathFound: (path) => `Encontrado en ${path}`,
  pathHint:
    "Déjalo como está si se encontró. Si lo instalaste con un gestor como mise o npm, pega la ruta completa de su programa.",
  off: {
    title: (name) => `¿Desactivar ${name}?`,
    body: (count, name) =>
      count === 1 ? `Un agente funciona en ${name}:` : `${count} agentes funcionan en ${name}:`,
    others: (count) => (count === 1 ? "y uno más" : `y ${count} más`),
    question: "Qué pasa con ellos",
    move: (name) => `Pasar a ${name}`,
    keep: "Dejarlos como están",
    moveNote: (name) =>
      `Conservan la memoria, el chat y las rutinas, y siguen en ${name} con los últimos mensajes de cada conversación. Quien esté trabajando ahora se queda, y lo cambias después en Editar.`,
    keepNote: (name) =>
      `Siguen trabajando en ${name}. Solo los agentes nuevos ya no pueden elegirlo.`,
    notReady: (name) => `${name} todavía no está listo en esta computadora.`,
    confirm: "Desactivar",
    moved: (count, name) =>
      count === 1 ? `Un agente pasó a ${name}.` : `${count} agentes pasaron a ${name}.`,
    stayed: (names, name) => `Siguen en ${name}: ${names}`,
  },
  marks: {
    title: "Nombres y logos",
    body: "Claude es de Anthropic, Antigravity es de Google y Codex es de OpenAI. Sus nombres y logos son suyos y aparecen aquí solo para mostrar dónde funciona cada agente. Botloft no está hecho, patrocinado ni recomendado por ninguna de ellas.",
    contact:
      "¿Hablas en nombre de una de estas empresas y quieres cambiar o quitar un nombre o logo? Escríbenos y lo hacemos.",
    write: "Escribir sobre un nombre o logo",
  },
};

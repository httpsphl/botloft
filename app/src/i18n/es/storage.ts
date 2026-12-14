import type { Messages } from "../en";

export const storage: Messages["storage"] = {
  measuring: "Midiendo… puede tardar un minuto.",
  loadFailed: "No se pudo medir el espacio que ocupa Botloft",
  tooOld:
    "El Botloft al que estás conectado todavía no sabe medir su espacio. Actualízalo para ver esta página.",
  overview: "Resumen",
  takes: (size: string) => `Botloft ocupa ${size}.`,
  diskFree: (free: string, total: string) => `Libre en el disco: ${free} de ${total}.`,
  measured: (ago: string) => `Medido ${ago}`,
  measureAgain: "Volver a medir",
  measuringAgain: "Midiendo…",
  partsTitle: "Qué ocupa espacio",
  share: (percent: number) => `${percent}% de lo que ocupa Botloft`,
  parts: {
    browsers: {
      name: "Navegadores de los agentes",
      about:
        "El navegador propio de cada agente: sus sesiones, lo que guardan los sitios y los archivos temporales de sitios.",
    },
    folders: {
      name: "Carpetas de los agentes",
      about:
        "Los archivos que tus agentes crean y guardan. Las carpetas de trabajo que elegiste en otro lugar son tuyas y no se cuentan aquí.",
    },
    database: {
      name: "Conversaciones y registros",
      about:
        "Todas las conversaciones, mensajes, tareas y ejecuciones de rutinas que guarda Botloft.",
    },
    copies: {
      name: "Copias",
      about:
        "Lo que Botloft guardó antes de cada actualización, las copias que guardaste y las que trajiste de la nube.",
    },
    restores: {
      name: "Guardado de antes de restaurar",
      about:
        "Cuando restauraste una copia, Botloft guardó lo que había aquí antes, junto a la carpeta de los agentes y dentro de la carpeta del propio Botloft. Se queda ahí hasta que lo borres tú.",
    },
    other: {
      name: "El propio Botloft",
      about:
        "Sus programas, registros de actividad, skills, plugins y otros archivos que necesita para funcionar.",
    },
  },
  browsers: {
    offer: (size: string) =>
      `Archivos temporales de sitios: ${size}. Borrarlos no cierra ninguna sesión.`,
    clear: "Borrar archivos temporales",
    confirmTitle: "¿Borrar los archivos temporales de sitios?",
    confirmBody:
      "La primera vez después de esto, los sitios abren un poco más despacio. Las sesiones, lo que guardan los sitios y el historial de los agentes se quedan. Un navegador abierto ahora queda como está.",
    skipped: (count: number) =>
      count === 1
        ? "1 navegador no se limpió del todo: estaba en uso o un archivo no se pudo borrar."
        : `${count} navegadores no se limpiaron del todo: estaban en uso o algún archivo no se pudo borrar.`,
  },
  database: {
    offer: (size: string) =>
      `Ordenar libera unos ${size}. Tarda unos segundos y tus agentes esperan mientras tanto.`,
    tidy: "Ordenar",
    noRoom: (size: string) =>
      `No hay suficiente espacio libre en el disco para ordenar ahora: necesita unos ${size} libres.`,
    confirmTitle: "¿Ordenar las conversaciones y los registros?",
    confirmBody:
      "No se borra nada: Botloft solo devuelve el espacio que ya no usa. Tus agentes esperan esos pocos segundos.",
  },
  freed: (size: string) => `Liberado: ${size}.`,
  cleanFailed: "No se pudo terminar ahora. Inténtalo de nuevo en un momento.",
  byAgent: "Por agente",
  byAgentHint:
    "Cada línea suma la carpeta del agente y su navegador, así que puede superar la fila Carpetas de los agentes.",
  agentSplit: (folder: string, browser: string) => `Carpeta ${folder} · Navegador ${browser}`,
  archived: "archivado",
  more: (count: number) => `y ${count} más`,
  leftovers: {
    title: "Carpetas de agentes que ya no existen",
    hint: "Botloft no borra estas carpetas. Mira qué hay dentro y bórralas tú cuando ya no las necesites.",
    open: "Abrir",
    openOne: (path: string) => `Abrir ${path}`,
    openFailed: "No se pudo abrir la carpeta",
  },
  historyHint: "Las conversaciones ocupan menos espacio si eliges cuánto tiempo guardarlas.",
  historyLink: "Elegir en Historial y copias",
};

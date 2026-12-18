// La biblioteca (spec 51): lo que hicieron todos los agentes, en un solo lugar.

import type { Messages } from "../en";

export const library: Messages["library"] = {
  title: "Biblioteca",
  lead: "Documentos, imágenes y archivos de todos tus agentes, del más nuevo al más antiguo.",
  search: "Buscar en la biblioteca",
  from: "De quién",
  anywhere: "Todos los agentes",
  list: "En la biblioteca",
  today: "Hoy",
  yesterday: "Ayer",
  crewFolder: (crew) => `Carpeta de ${crew}`,
  loading: "Mirando las carpetas de tus agentes…",
  more: "Mostrar más",
  back: "Volver a la biblioteca",
  openChat: "Abrir la conversación",
  emptyTitle: "Todavía no hay nada aquí",
  emptyBody: "Los informes, imágenes y hojas de cálculo que hagan tus agentes aparecen aquí solos.",
  nothing: "Nada en la biblioteca coincide con eso.",
  loadFailed: "No se pudo abrir la biblioteca",
  tooOld: {
    title: "La biblioteca todavía no funciona aquí",
    body: "El Botloft donde corren tus agentes es de una versión anterior. Actualízalo allí y la biblioteca se abre.",
  },
};

import type { Messages } from "../en";

export const news: Messages["news"] = {
  tab: "Novedades",
  page: {
    listLabel: "Novedades",
    showOlder: "Mostrar anteriores",
    loadFailed: "No se pudieron cargar las novedades",
    olderFailed: "No se pudieron cargar las novedades anteriores",
    tryAgain: "Intentar de nuevo",
    loading: "Cargando las novedades…",
  },
  feed: {
    routineName: "Novedades",
    ask: {
      title: "Novedades, cuando quieras",
      body: (bot) =>
        `${bot} puede dejar aquí, a la hora que elijas, lo que considere que merece tu atención.`,
      button: "Pedir novedades",
    },
    dialog: {
      title: "Pedir novedades",
      intro: (bot) => `Di qué quieres ver. ${bot} lo escribe aquí a la hora que elijas.`,
      requestLabel: "¿Qué quieres ver?",
      request:
        "Escríbeme lo que merece mi atención: novedades sobre mis temas, lo que cambió en lo que cuidas por mí y lo que no debo olvidar hoy. Deja solo lo que importa y, si nada importa, no dejes nada.",
      timeLabel: "Cada día a las",
      usage: (bot) => `Cada vez que ${bot} escribe, usa un poco de tu plan.`,
      start: "Empezar",
      cancel: "Cancelar",
    },
    block: {
      label: (bot) => `Novedades de ${bot}`,
      when: (schedule) => `Escribe: ${schedule}`,
      off: "Desactivado",
      next: (when) => `Próxima: ${when}`,
      request: "Lo que pediste",
      more: "Mostrar más",
      less: "Mostrar menos",
      switchLabel: "Escribir novedades",
      change: "Cambiar el pedido",
      writeNow: "Escribir ahora",
      started: (bot) => `${bot} está escribiendo ahora. Lo que encuentre aparecerá aquí.`,
      writing: (bot) => `${bot} ya está escribiendo.`,
      notStarted: "No empezó ahora. Inténtalo de nuevo en un momento.",
    },
  },
  item: {
    new: "Nueva",
    like: "Me gusta",
    talk: "Hablar de esto",
    about: (title) => `Sobre la novedad “${title}”: `,
    openDocument: "Abrir el documento",
    seeFollowing: "Ver en Seguimiento",
    dismiss: "Quitar de la lista",
    sending: "Enviando…",
  },
  failed: {
    like: "No se pudo guardar tu me gusta",
    dismiss: "No se pudo quitar de la lista",
    action: (bot) => `No se pudo enviar esto a ${bot}`,
    feedStart: "No se pudieron pedir las novedades",
    feedSwitch: "No se pudo cambiar esto",
    writeNow: "No se pudo empezar a escribir",
  },
  empty: {
    title: "Aún no hay novedades",
    body: (bot) => `Cuando ${bot} tenga algo para ti, aparecerá aquí. Tres tipos de cosas:`,
    found: {
      title: (bot) => `Lo que encuentra ${bot}`,
      body: (bot) =>
        `Algo que vale tu tiempo y que ${bot} encontró: un resumen, un consejo, un recordatorio.`,
    },
    changed: {
      title: "Lo que cambió",
      body: (bot) => `Un cambio en algo que ${bot} sigue por ti, sin molestarte.`,
    },
    suggestions: {
      title: "Ideas para empezar",
      body: "Sugerencias con un botón: un clic y la conversación empieza.",
    },
  },
};

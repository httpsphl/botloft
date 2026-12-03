// Documentos que un agente le muestra al dueño para leer (spec 48).

import type { documents as en } from "../en/documents";

export const documents: typeof en = {
  kinds: {
    plan: "Plan",
    decision: "Decisión",
    report: "Informe",
    proposal: "Propuesta",
    research: "Investigación",
    form: "Formulario",
    other: "Documento",
  },
  label: (bot, title) => `Documento de ${bot}: ${title}`,
  open: "Abrir documento",
  awaiting: "Espera tu respuesta",
  panel: (bot) => `Documento de ${bot}`,
  close: "Cerrar",
  wide: "Ensanchar",
  narrow: "Estrechar",
  byline: (bot, time) => `Por ${bot} · ${time}`,
  contents: "En este documento",
  tones: {
    info: "Nota",
    success: "Buena noticia",
    warning: "Atención",
    danger: "Riesgo",
  },
  recommended: "Recomendada",
  choose: "Elegir esta",
  pros: "A favor",
  cons: "En contra",
  steps: {
    todo: "Por hacer",
    doing: "En curso",
    done: "Hecho",
  },
  checked: (text) => `Hecho: ${text}`,
  unchecked: (text) => `Sin hacer: ${text}`,
  activity: (title) => `Documento: ${title}`,
  chosen: "Elegida",
  save: "Guardar",
  saving: "Guardando…",
  asHtml: "Página web (HTML)",
  asPdf: "PDF",
  saveFailed: "No se pudo guardar el documento",
  noBrowser:
    "Botloft hace el PDF con Microsoft Edge o Google Chrome, y no encontró ninguno en este equipo. Guárdalo como página web.",
  madeBy: (bot, date) => `Hecho por ${bot} en Botloft · ${date}`,
  show: "Mostrar documentos",
  hide: "Ocultar documentos",
  heading: "Documentos",
  all: "Todos los documentos",
  empty: (bot) => `${bot} todavía no te mostró ningún documento`,
  emptyHint:
    "Los planes, decisiones e informes que prepare para ti aparecen aquí, para leerlos de nuevo.",
  loadFailed: "No se pudieron cargar los documentos",
};

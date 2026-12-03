// Documentos que um agente mostra para o dono ler (spec 48).

import type { documents as en } from "../en/documents";

export const documents: typeof en = {
  kinds: {
    plan: "Plano",
    decision: "Decisão",
    report: "Relatório",
    proposal: "Proposta",
    research: "Pesquisa",
    form: "Formulário",
    other: "Documento",
  },
  label: (bot, title) => `Documento de ${bot}: ${title}`,
  open: "Abrir documento",
  awaiting: "Espera sua resposta",
  panel: (bot) => `Documento de ${bot}`,
  close: "Fechar",
  wide: "Alargar",
  narrow: "Estreitar",
  byline: (bot, time) => `Por ${bot} · ${time}`,
  contents: "Neste documento",
  tones: {
    info: "Nota",
    success: "Boa notícia",
    warning: "Atenção",
    danger: "Risco",
  },
  recommended: "Recomendada",
  choose: "Escolher esta",
  pros: "A favor",
  cons: "Contra",
  steps: {
    todo: "A fazer",
    doing: "Em andamento",
    done: "Feito",
  },
  checked: (text) => `Feito: ${text}`,
  unchecked: (text) => `Não feito: ${text}`,
  activity: (title) => `Documento: ${title}`,
};

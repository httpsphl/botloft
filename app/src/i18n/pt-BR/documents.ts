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
  chosen: "Escolhida",
  save: "Salvar",
  saving: "Salvando…",
  asHtml: "Página da web (HTML)",
  asPdf: "PDF",
  saveFailed: "Não deu para salvar o documento",
  noBrowser:
    "O Botloft faz o PDF com o Microsoft Edge ou o Google Chrome, e não achou nenhum dos dois neste computador. Salve como página da web.",
  madeBy: (bot, date) => `Feito por ${bot} no Botloft · ${date}`,
  show: "Mostrar documentos",
  hide: "Esconder documentos",
  heading: "Documentos",
  all: "Todos os documentos",
  empty: (bot) => `${bot} ainda não mostrou nenhum documento`,
  emptyHint:
    "Planos, decisões e relatórios que ele montar para você aparecem aqui, para ler de novo.",
  loadFailed: "Não deu para carregar os documentos",
};

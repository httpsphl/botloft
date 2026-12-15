// Busca nas conversas (spec 8.8).

import type { Messages } from "../en";

export const search: Messages["search"] = {
  label: "Buscar",
  open: "Buscar ou ir a um agente, equipe ou configuração (Ctrl+K)",
  field: "Buscar nas conversas",
  placeholder: "Procure palavras nas suas conversas",
  scope: "Onde buscar",
  allCrews: "Todas as equipes",
  jumpTo: "Ir para",
  jumpCrew: "Equipe",
  jumpLabel: (name: string, where: string) => (where ? `${name}, ${where}` : name),
  jumpCount: (n: number) => (n === 0 ? "Nenhum lugar" : n === 1 ? "1 lugar" : `${n} lugares`),
  hintJump:
    "Escreva o nome de um agente, de uma equipe ou de uma parte das Configurações para ir até lá. Use as setas para escolher e o Enter para abrir.",
  hint: "Acha palavras no que você, outros agentes e o Botloft escreveram para seus agentes, no que eles responderam e nas perguntas deles.",
  tooShort: "Digite pelo menos 2 letras",
  results: "Resultados",
  nothing: (query: string) => `Nada encontrado para “${query}”`,
  more: "Mostrar mais",
  failed: "Não foi possível buscar",
  searching: "Buscando…",
  inCrew: (crew: string) => `em ${crew}`,
  you: "Você",
  botloft: "Botloft",
  goneBot: "Um agente que não está mais na equipe",
  openHere: (bot: string) => `Abrir a conversa com ${bot} neste ponto`,
};

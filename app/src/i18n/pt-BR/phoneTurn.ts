import type { Messages } from "../en";

export const phoneTurn: Messages["phoneTurn"] = {
  more: "ver o que usou e o que voltou",
  said: "O que o agente disse que estava fazendo",
  input: "O que recebeu",
  output: "O que voltou",
  noOutput: "Nada voltou ainda.",
  cut: "Cortado para caber no celular. O conteúdo inteiro está no computador.",
  loading: "Trazendo do computador…",
  failed: "Não deu para trazer. O computador pode estar desligado, ou isso não existe mais.",
  retry: "Tentar de novo",
  about: (who) => `O que ${who} escreveu`,
  options: (who) => `O que fazer com o que ${who} escreveu`,
  yours: (emoji) => `Sua reação: ${emoji}`,
  copy: "Copiar o texto",
  copied: "Copiado.",
  copyFailed: "Não deu para copiar neste celular.",
  stop: "Parar",
  stopLabel: (bot) => `Parar o que ${bot} está fazendo`,
  stopping: "Parando…",
  stopFailed: {
    offline: "Sem conexão com o computador. Tente de novo.",
    not_found: "Esse agente não está mais lá.",
    rate_limited: "Muitos pedidos de uma vez. Espere um pouco e tente de novo.",
    invalid: "Não deu para parar. Tente de novo.",
    failed: "Não deu para parar. Tente de novo.",
  },
};

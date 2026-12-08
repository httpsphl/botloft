import type { Messages } from "../en";

export const phoneRoutines: Messages["phoneRoutines"] = {
  loading: "Lendo as rotinas…",
  empty:
    "Uma rotina faz um agente trabalhar sozinho nos horários que você marca. Crie uma no computador, ou peça a um agente no chat.",
  of: (bot) => `Rotina de ${bot}`,
  asks: "O que ela pede",
  cut: "O resto está no computador.",
  lastRuns: "Últimas vezes",
  loadFailed: "Não deu para ler esta rotina.",
  retry: "Tentar de novo",
  waits: "Ela roda sozinha quando acontece o que ela espera.",
  failed: {
    failed: "Não deu certo. Tente de novo.",
    offline: "O computador não respondeu. Tente de novo quando ele estiver ligado.",
    rate_limited: "Muitas mudanças seguidas. Espere um minuto e tente de novo.",
    not_found: "Esta rotina não existe mais.",
    invalid: "Esta rotina não aceita essa mudança.",
  },
};

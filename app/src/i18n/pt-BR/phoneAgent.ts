import type { Messages } from "../en";

export const phoneAgent: Messages["phoneAgent"] = {
  open: (bot) => `Ajustes de ${bot}`,
  loading: "Lendo os ajustes…",
  loadFailed: "Não deu para ler os ajustes.",
  retry: "Tentar de novo",
  pause: (bot) => `Pausar ${bot}`,
  resume: (bot) => `Retomar ${bot}`,
  running: (bot) =>
    `Ao pausar, ${bot} para e não gasta nada até você retomar. O que você enviar espera até lá.`,
  paused: (bot) => `${bot} está em pausa. O que você enviar espera até você retomar.`,
  crewPaused: (crew) => `A equipe ${crew} está pausada. Retome-a no computador.`,
  otherEngine: (bot) => `O modelo de ${bot} muda no computador.`,
  failed: {
    failed: "Não deu certo. Tente de novo.",
    offline: "O computador não respondeu. Tente de novo quando ele estiver ligado.",
    rate_limited: "Muitas mudanças seguidas. Espere um minuto e tente de novo.",
    not_found: "Este agente não existe mais.",
    invalid: "Este agente não aceita essa mudança.",
    working: "Este agente está trabalhando. Troque quando ele terminar.",
    needs_pin: "Mudar o modo daqui precisa de um PIN neste celular.",
  },
};

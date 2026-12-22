import type { Messages } from "../en";

export const models: Messages["models"] = {
  news: {
    arrived: (model) => `${model} chegou`,
    newDefault: (model) => `O padrão do seu plano agora é o ${model}`,
    one: (bot, from) => `${bot} continua no ${from} até você decidir.`,
    same: (count, from) => `${count} agentes continuam no ${from} até você decidir.`,
    mixed: (count) => `${count} agentes continuam em versões anteriores até você decidir.`,
    moveOne: (bot) => `Passar ${bot}`,
    moveAll: "Passar todos",
    choose: "Escolher",
    stay: "Deixar como está",
    failed: "Não foi possível trocar o modelo",
  },
  dialog: {
    title: (model) => `Quem passa para o ${model}?`,
    intro:
      "Um agente que está trabalhando termina antes. Os outros ficam na versão em que estão, e você não é perguntado de novo sobre esta.",
    move: (count) => (count === 1 ? "Passar 1 agente" : `Passar ${count} agentes`),
  },
  updates: {
    title: "Claude Code",
    label: "Manter o Claude Code atualizado",
    on: "Uma vez por dia o Botloft busca o Claude Code mais novo, que traz os modelos novos, sem interromper ninguém.",
    off: "Desligado: um modelo novo só aparece aqui depois que você atualizar o Claude Code.",
    failed: "A última atualização do Claude Code não deu certo. O Botloft tenta de novo sozinho.",
  },
  codexUpdates: {
    label: "Manter o Codex atualizado",
    on: "Uma vez por dia, se algum agente usa o Codex, o Botloft baixa e roda o instalador da própria OpenAI, sem interromper ninguém.",
    off: "Desligado: um modelo novo só aparece aqui depois que você atualizar o Codex.",
    failed: "A última atualização do Codex não deu certo. O Botloft tenta de novo sozinho.",
  },
};

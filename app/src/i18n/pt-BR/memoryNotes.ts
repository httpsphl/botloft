import type { Messages } from "../en";

export const memoryNotes: Messages["memoryNotes"] = {
  list: (bot) => `Notas de ${bot}`,
  loading: "Lendo a memória…",
  failed: "Não deu para ler a memória",
  unreadable: (bot) =>
    `A memória de ${bot} é grande demais para mostrar aqui. O histórico tem ela inteira.`,
  none: (bot) => `${bot} ainda não guardou nenhuma nota.`,
  from: {
    owner: "Você disse",
    me: (bot) => `${bot} achou`,
    agent: (handle) => `@${handle} contou`,
    page: "De uma página ou de um arquivo",
    other: "De outro lugar",
  },
  until: (day) => `Vale até ${day}`,
  ended: (day) => `Venceu em ${day}`,
  cameHint: (bot) => `O Botloft viu que ${bot} atendia isto quando escreveu a nota.`,
  otherLines: (count) =>
    count === 1 ? "Mais 1 linha fora das notas" : `Mais ${count} linhas fora das notas`,
  showAll: (count) => `Mostrar todas (${count})`,
  showFewer: "Mostrar menos",
  forgetLabel: (bot, text) => `Fazer ${bot} esquecer: ${text}`,
  forgotten: (bot) => `${bot} esqueceu a nota. O histórico da memória ainda a guarda.`,
  failedForget: "Não deu para esquecer a nota",
};

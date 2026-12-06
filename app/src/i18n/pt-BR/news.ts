import type { Messages } from "../en";

export const news: Messages["news"] = {
  tab: "Novidades",
  page: {
    listLabel: "Novidades",
    showOlder: "Mostrar mais antigas",
    loadFailed: "Não foi possível carregar as novidades",
    olderFailed: "Não foi possível carregar as novidades mais antigas",
    tryAgain: "Tentar de novo",
    loading: "Carregando as novidades…",
  },
  feed: {
    routineName: "Novidades",
    ask: {
      title: "Novidades, quando você quiser",
      body: (bot) =>
        `${bot} pode deixar aqui, num horário que você escolhe, o que achar que merece a sua atenção.`,
      button: "Pedir novidades",
    },
    dialog: {
      title: "Pedir novidades",
      intro: (bot) => `Diga o que você quer ver. ${bot} escreve aqui no horário que você escolher.`,
      requestLabel: "O que você quer ver?",
      request:
        "Escreva para mim o que vale a minha atenção: novidades sobre os meus assuntos, o que mudou no que você cuida por mim e o que eu não devo esquecer hoje. Deixe só o que importa e, se nada importar, não deixe nada.",
      timeLabel: "Todo dia às",
      usage: (bot) => `Cada vez que ${bot} escreve, usa um pouco do seu plano.`,
      start: "Começar",
      cancel: "Cancelar",
    },
    block: {
      label: (bot) => `Novidades de ${bot}`,
      when: (schedule) => `Escreve: ${schedule}`,
      off: "Desligado",
      next: (when) => `Próxima: ${when}`,
      request: "O que você pediu",
      more: "Mostrar mais",
      less: "Mostrar menos",
      switchLabel: "Escrever novidades",
      change: "Mudar o pedido",
      writeNow: "Escrever agora",
      started: (bot) => `${bot} está escrevendo agora. O que achar aparece aqui.`,
      writing: (bot) => `${bot} já está escrevendo.`,
      notStarted: "Não começou agora. Tente de novo em instantes.",
    },
  },
  item: {
    new: "Nova",
    like: "Curtir",
    talk: "Conversar sobre isso",
    about: (title) => `Sobre a novidade “${title}”: `,
    openDocument: "Abrir o documento",
    seeFollowing: "Ver em Acompanhar",
    dismiss: "Tirar da lista",
    sending: "Enviando…",
  },
  failed: {
    like: "Não foi possível guardar a sua curtida",
    dismiss: "Não foi possível tirar da lista",
    action: (bot) => `Não foi possível enviar isto a ${bot}`,
    feedStart: "Não foi possível pedir as novidades",
    feedSwitch: "Não foi possível mudar isto",
    writeNow: "Não foi possível começar a escrever",
  },
  empty: {
    title: "Nenhuma novidade ainda",
    body: (bot) => `Quando ${bot} tiver algo para você, aparece aqui. Três tipos de coisa:`,
    found: {
      title: (bot) => `O que ${bot} encontra`,
      body: (bot) =>
        `Algo que vale o seu tempo e que ${bot} achou: um resumo, uma dica, um lembrete.`,
    },
    changed: {
      title: "O que mudou",
      body: (bot) => `Uma mudança em algo que ${bot} acompanha para você, sem incomodar.`,
    },
    suggestions: {
      title: "Ideias para começar",
      body: "Sugestões com um botão: um clique e a conversa começa.",
    },
  },
};

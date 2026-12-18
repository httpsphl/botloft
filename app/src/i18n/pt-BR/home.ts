import type { Messages } from "../en";

export const home: Messages["home"] = {
  label: "Início",
  title: "Início",
  summary: (waiting: number, working: number) =>
    [
      waiting > 0 && `${waiting} ${waiting === 1 ? "coisa esperando" : "coisas esperando"} você`,
      working > 0 && `${working} trabalhando`,
    ]
      .filter(Boolean)
      .join(" · ") || "Tudo calmo",
  needsYou: "Precisa de você",
  /** The read of what waits failed (spec 15.3). */
  needsYouFailed: "Não foi possível carregar o que espera por você",
  working: "Trabalhando agora",
  replies: "Respostas novas",
  allRead: "Marcar todas como lidas",
  markRead: (bot: string) => `Marcar a resposta de ${bot} como lida`,
  crews: "Equipes",
  today: {
    title: "Hoje",
    nothing: "Nada feito ainda hoje.",
    tasks: "Tarefas feitas",
    failed: (count: number) => `${count} ${count === 1 ? "falhou" : "falharam"}`,
    requests: "Pedidos respondidos",
    files: "Arquivos editados",
    messages: "Mensagens entre agentes",
    busiest: "Mais trabalhou",
  },
  keyRequest: {
    loadFailed: "Não foi possível carregar os pedidos dos seus outros computadores",
    title: (device: string) => `${device} quer trazer seus agentes`,
    body: "Ele pede a chave das suas cópias. Aprove só se foi você e se a tela dele mostra este código:",
    approve: "Aprovar",
    refuse: "Não fui eu",
    failed: "Não deu para responder",
  },
  empty: {
    title: "Nada esperando você",
    body: "Quando um agente pedir sua permissão, uma decisão ou uma chave, aparece aqui, de todas as crews.",
  },
  request: {
    seeAll: "Ver o pedido",
    openChat: (bot: string) => `Abrir a conversa com ${bot}`,
    openInChat: "Abrir no chat",
    cut: "Longo demais para mostrar inteiro aqui. Para permitir, abra no chat.",
    atComputer: "Este muda as coisas de vez, então você responde no chat.",
    gone: "Já foi respondido",
  },
  key: {
    title: "Precisa de uma chave",
    inChat: "Você cola a chave no chat, num cartão que a guarda fora da conversa.",
  },
  failed: {
    line: (count: number) =>
      count === 1 ? "1 mensagem não foi entregue" : `${count} mensagens não foram entregues`,
    show: "Ver e tentar de novo",
  },
  /** After the first five, the rest of what waits (spec 15.1). */
  showAll: (count: number) => `Ver tudo (${count})`,
  /** A routine whose last run failed (spec 20), until its agent is opened. */
  routineFailed: {
    line: (routine: string, bot: string) => `A rotina “${routine}” de ${bot} falhou`,
    open: "Abrir",
  },
  signedOut: {
    line: (bot: string) => `${bot} parou: o motor dele não está conectado à conta`,
    keyLine: (bot: string) => `${bot} parou: uma chave salva no Windows está atrapalhando`,
    open: "Abrir",
  },
};

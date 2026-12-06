import type { Messages } from "../en";

export const assistants: Messages["assistants"] = {
  title: "Assistentes",
  place: "Assistente",
  intro: "Agentes só seus, sem equipe: cada um com a sua pasta, bom numa coisa só.",
  new: "Novo assistente",
  add: "Adicionar como assistente",
  colorUnset: "Sem escolha, fica com a próxima cor dos seus assistentes.",
  move: {
    menu: "Mover para…",
    title: (name) => `Mover ${name}`,
    toAssistants: "Sozinho, só seu",
    agents: (count) => (count === 1 ? "1 agente" : `${count} agentes`),
    body: (name) =>
      `A pasta de ${name} vai junto, com a memória, e a conversa começa de novo: o chat continua aqui, mas sem lembrança do que veio antes. Enquanto trabalha, ${name} não muda de lugar.`,
    chief: (crew) => `${crew} fica sem chefe.`,
    confirm: "Mover",
    failed: "Não foi possível mover o agente",
  },
  section: {
    open: "Ver os assistentes",
    collapse: "Recolher os assistentes",
    expand: "Expandir os assistentes",
    waiting: "um assistente precisa de você",
  },
  page: {
    empty: "Nenhum assistente ainda",
    emptyBody:
      "Crie um para o que não precisa de equipe: a sua agenda, as contas, um idioma para praticar.",
    roles: "Comece por um papel da Agência",
    rolesBody: "Cada um vira um assistente seu, com chat e pasta próprios.",
  },
  main: {
    badge: "Principal",
    hint: "Seu assistente principal: fica no alto da lista e no Início",
    make: "Tornar meu assistente principal",
    unmake: "Deixar de ser o principal",
    failed: "Não foi possível mudar o assistente principal",
    leave: {
      title: (name) => `${name} deixa de ser seu assistente principal?`,
      swapTitle: "Trocar o assistente principal?",
      confirm: "Sim, trocar",
      body: (name) =>
        `${name} deixa de ser o assistente principal. As novidades de ${name} param e não voltam sozinhas, a aba Ideias some e ${name} deixa de falar com as outras equipes.`,
    },
    losesNote: (name) =>
      `${name} deixa de ser o assistente principal: as novidades param e a aba Ideias some.`,
    home: "Seu assistente principal",
    open: (name) => `Abrir a conversa com ${name}`,
    idle: "Nenhuma mensagem ainda. Diga do que você precisa.",
    news: (count) => (count === 1 ? "1 novidade para ler" : `${count} novidades para ler`),
    attention: (count) =>
      count === 1
        ? "1 acompanhamento pede a sua atenção"
        : `${count} acompanhamentos pedem a sua atenção`,
    invite: {
      title: "Escolha o seu assistente principal",
      body: "Aquele com quem você mais fala. Ele fica no alto da lista e aqui no Início, a um clique.",
      pick: (name) => `Tornar ${name} meu assistente principal`,
      create: "Criar meu assistente",
      later: "Agora não",
    },
  },
  welcome: {
    hello: (owner) => (owner ? `Oi, ${owner}!` : "Oi!"),
    intro: "Estou aqui no Botloft como assistente principal, para ajudar você no dia a dia.",
    ask: "Como você quer me chamar?",
    other: "Outro nome",
    confirm: "Usar este nome",
    failed: "Não foi possível salvar o nome",
    about: [
      "Eu trabalho onde o seu Botloft roda: navego em páginas, cuido dos arquivos da minha pasta e sigo rotinas nos horários que você marcar.",
      "Quando algo precisa da sua permissão, eu peço antes de fazer.",
    ],
    tools: "Para eu usar seu e-mail, sua agenda e outros serviços, ligue cada um em Ferramentas.",
    openTools: "Abrir Ferramentas",
    tabs: "Nas abas aqui em cima: Ideias do que me pedir, Acompanhar para o que eu vigio por você e Novidades para o que eu deixo para você ler.",
    named: "Você escolheu o nome.",
    names: ["Lia", "Teo", "Duda", "Nico", "Mel", "Cacau"],
    role: "Me ajuda no dia a dia",
    instructions:
      "Você é o meu assistente pessoal. Responda de forma curta e direta. Antes de começar algo grande, confirme comigo o que eu quero.",
  },
  topics: {
    title: "Nova conversa",
    intro: (name) =>
      `Uma conversa por assunto deixa cada uma fácil de acompanhar. Todas são com ${name}.`,
    blank: "Conversa em branco",
    blankHint: "Comece com qualquer coisa.",
    list: {
      build: {
        title: "Montar equipes",
        hint: "Conte como é o seu trabalho para montar equipes, agentes e rotinas.",
      },
      agenda: { title: "Agenda", hint: "Compromissos, prazos e lembretes." },
      money: {
        title: "Contas e compras",
        hint: "Contas a pagar, preços para comparar, compras para decidir.",
      },
      research: { title: "Pesquisas", hint: "Assuntos para investigar, com as fontes." },
    },
  },
  joined: (name) => `${name} agora é seu assistente`,
  archived: (when) => `Assistente · arquivado ${when}`,
};

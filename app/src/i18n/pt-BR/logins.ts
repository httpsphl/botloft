import type { logins as en } from "../en/logins";

export const logins: typeof en = {
  title: "Logins",
  intro:
    "Entre uma vez num site e escolha quais agentes usam esse login. Quem você escolher age no site como você.",
  signIn: "Entrar num site",
  address: "Endereço do site",
  placeholder: "reddit.com",
  open: "Abrir janela",
  inWindow: (site) =>
    `Entre em ${site} na janela que abriu e feche-a quando terminar. O login fica salvo quando a janela fecha.`,
  signedIn: (site) => `Você entrou em ${site}. Escolha quem pode usar.`,
  nothing: (site) => `Nenhum login foi achado em ${site}. Entre na conta antes de fechar a janela.`,
  none: "Nenhum login ainda. Entre num site para dar o login aos seus agentes.",
  loadFailed: "Não foi possível carregar os logins",
  list: "Seus logins",
  signedAt: (when) => `Entrou ${when}`,
  agents: (count) => (count === 1 ? "1 agente" : `${count} agentes`),
  noAgent: "Nenhum agente ainda",
  who: "Quem pode usar",
  warning:
    "Quem você escolher abre o site já dentro da sua conta. Lê à vontade e pergunta antes de publicar, mandar, comprar ou mudar uma configuração.",
  canUse: (bot) => `${bot} pode usar`,
  noAgents: "Nenhum agente ainda.",
  request: {
    title: (bot, site) => `${bot} precisa estar na sua conta em ${site}`,
    why: (bot) =>
      `Entre uma vez e o Botloft salva o login. ${bot} continua sozinho e não pede de novo enquanto o site lembrar de você.`,
    saved: (bot, site) =>
      `Você já salvou um login de ${site} no Botloft. Dê esse login a ${bot}, que continua sozinho.`,
    expired: (bot, site) =>
      `O login salvo de ${site} parou de valer. Entre mais uma vez: ele volta para ${bot} e para os outros agentes que o usam.`,
    keptOut: (bot, site) =>
      `O login de ${site} acabou de ser salvo e o site pediu para entrar de novo: ele não aceita um login copiado. Entre direto no navegador de ${bot}, que continua dentro da conta.`,
    signIn: "Entrar e salvar o login",
    useSaved: "Usar o login salvo",
    justOnce: "Entrar só desta vez",
    inBrowser: (bot) => `Entrar no navegador de ${bot}`,
    inWindow: (bot, site) =>
      `Entre em ${site} na janela que abriu e depois feche-a. ${bot} continua sozinho.`,
    nothing: (site) => `A janela fechou sem um login em ${site}. Tente de novo.`,
  },
  giving: "Dando o login…",
  taking: "Tirando o login…",
  refusals: {
    window: "O navegador dele está aberto numa janela. Feche a janela e clique de novo.",
    busy: "Ele espera você no chat ou está usando o navegador. Responda lá e clique de novo.",
    browser: "O navegador dele não abriu. Clique para tentar de novo.",
  },
  reasons: {
    login_window: "há uma janela de login aberta. Feche-a primeiro",
    logins_busy: "outro login ainda está sendo copiado. Tente de novo daqui a pouco",
    login_gone: "este login não está mais salvo. Use Entrar de novo",
    agent_window: "o navegador de um agente está aberto numa janela. Feche-a primeiro",
    agent_busy: "um agente espera você no chat dele. Responda primeiro",
    agent_browser: "o navegador de um agente não abriu. Tente de novo",
  },
  again: "Entrar de novo",
  remove: "Remover login",
  removing: {
    title: (site) => `Remover o login de ${site}?`,
    text: "Todo agente que o tem sai da conta nesse site.",
    confirm: "Remover",
  },
  failed: "Não deu para mudar quem usa o login",
  openFailed: "Não deu para abrir a janela",
  removeFailed: "Não deu para remover o login",
};

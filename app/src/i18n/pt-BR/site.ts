// O site público (spec 39).

import type { SiteMessages } from "../en/site";
import { siteDemos } from "./siteDemos";
import { sitePolicy } from "./sitePolicy";

export const site: SiteMessages = {
  meta: {
    title: "Botloft: seus agentes de IA, sempre ligados, trabalhando juntos",
    description:
      "Um app para o computador, gratuito para uso pessoal, que mantém uma equipe de agentes de IA trabalhando, no Claude Code, no Antigravity ou no Codex. Eles passam trabalho uns para os outros, continuam depois que você fecha a janela e pedem antes de agir.",
  },
  skip: "Pular para o conteúdo",
  nav: {
    label: "Seções",
    features: "Recursos",
    how: "Como começar",
    privacy: "Privacidade",
    faq: "Perguntas",
    github: "GitHub",
    language: "Idioma",
  },
  download: {
    windows: "Baixar para Windows",
    macos: "Baixar para macOS",
    linux: "Baixar para Linux",
    phone: "Baixe no seu computador",
    short: "Baixar",
    all: "Todos os downloads",
    windowsFile: "Windows 10 ou 11",
    macosFile: "macOS, Apple Silicon (prévia)",
    debFile: "Linux .deb (prévia)",
    appImageFile: "Linux AppImage (prévia)",
  },
  hero: {
    badge: "Gratuito para uso pessoal · Windows, Linux e macOS",
    title: "Seus agentes de IA, sempre ligados, trabalhando juntos.",
    lead: "O Botloft mantém uma equipe de agentes trabalhando no seu computador, cada um na IA que você escolher: Claude Code, Antigravity ou Codex. Eles passam trabalho uns para os outros, continuam depois que você fecha a janela e pedem a você antes de agir.",
    needs: "O Botloft instala a IA que você escolher. Você entra com o seu próprio plano.",
    needsLink: "Como funciona",
    demo: "A equipe trabalhando no Botloft: o Scout pede para usar um site, acha as fontes e passa para o Writer",
  },
  facts: {
    label: "Em resumo",
    items: [
      "Roda no seu computador",
      "Continua quando você fecha",
      "Pede antes de agir",
      "Claude Code, Antigravity, Codex",
      "Gratuito para uso pessoal",
    ],
  },
  cards: {
    title: "Uma equipe que trabalha enquanto você faz outra coisa",
    lead: "Cada agente tem sua pasta, sua memória e sua conversa. Você fala com cada um como num app de mensagens e decide o que eles podem fazer.",
    browser: {
      title: "Veja eles trabalhando",
      body: "Acompanhe ao vivo cada página que um agente abre, e assuma o controle para entrar numa conta por ele.",
    },
    ask: {
      title: "Você decide o que eles podem fazer",
      body: "Um comando, uma edição de arquivo, um site novo: um cartão pergunta antes, a não ser que você já tenha deixado.",
    },
    handoff: {
      title: "Eles passam trabalho uns para os outros",
      body: "Os agentes trocam mensagens e tarefas. Cada uma é guardada antes de sair e reenviada até chegar.",
    },
    routines: {
      title: "Rotinas com horário",
      body: "Nas manhãs de dia útil, a cada duas horas ou no horário que quiser. Ou um atalho que roda com um clique.",
    },
    phone: {
      title: "Pelo celular",
      body: "Aprove, responda e converse de qualquer lugar, com tudo lacrado de ponta a ponta entre o celular e o computador.",
    },
    maker: {
      title: "O Criador monta para você",
      body: "Peça equipes, agentes e rotinas com as suas palavras. Você vê o plano inteiro antes de qualquer coisa ser criada, e Desfazer volta atrás.",
    },
    sleep: {
      title: "Sempre ligados, sem atrapalhar",
      body: "Os agentes continuam depois que você fecha o Botloft. Os parados dormem, sem gastar memória, e acordam com a mesma conversa.",
    },
  },
  demos: siteDemos,
  policy: sitePolicy,
  also: {
    title: "E mais",
    lead: "Detalhes que fazem diferença no dia a dia.",
    items: {
      conversations: {
        title: "Conversas",
        body: "Comece um assunto novo com um agente sem perder o antigo, e volte a qualquer um depois.",
      },
      tasks: {
        title: "Lista de tarefas ao vivo",
        body: "Enquanto um agente trabalha, você vê os passos dele sendo marcados, na hora.",
      },
      assistants: {
        title: "Assistentes avulsos",
        body: "Um agente não precisa de equipe. Tenha um assistente pessoal só para as suas tarefas.",
      },
      connections: {
        title: "Quem fala com quem",
        body: "Um mapa dos seus agentes. Arraste para ligar e escolha quem pode mandar mensagens ou arquivos para quem.",
      },
      setup: {
        title: "Sem configuração",
        body: "Sem terminal, sem arquivo de configuração. O Botloft instala o que precisa e explica em palavras simples.",
      },
      server: {
        title: "No seu servidor, também",
        body: "Quer ele ligado dia e noite? Instale o Botloft num servidor Linux e use pelo app e pelo celular.",
      },
    },
  },
  steps: {
    title: "Pronto em três passos",
    items: {
      app: {
        title: "Baixe o Botloft",
        body: "Abra e ele se prepara sozinho: não há nada para configurar. Ele também se atualiza sozinho.",
      },
      engine: {
        title: "Escolha onde seus agentes rodam",
        body: "Claude Code, Antigravity, Codex ou uma mistura. Um clique instala cada um; depois entre uma vez, e seus agentes usam o seu plano.",
        byHand: "Ou instale à mão:",
      },
      crew: {
        title: "Crie sua primeira equipe",
        body: "Diga para que ela serve, com suas palavras, e conheça os agentes que ela sugere.",
      },
    },
  },
  engines: {
    title: "Escolha o motor",
    lead: "Cada agente roda no motor de IA para programação que você escolher, instalado no seu computador e com a sua própria conta.",
    claude: {
      title: "Claude Code",
      tag: "Experiência completa",
      body: "Todos os recursos: pede antes de cada ferramenta, com “sempre permitir”, o navegador ao vivo, as rotinas e quanto resta do seu plano.",
    },
    others: {
      title: "Antigravity e Codex",
      tag: "Experimentais",
      body: "Ligue junto com o Claude Code ou no lugar dele. Conversam, perguntam antes de agir, recebem tarefas e trabalham na mesma equipe; alguns recursos ainda não foram conferidos com eles.",
    },
  },
  privacy: {
    title: "Seu, no seu computador",
    lead: "O Botloft roda no seu computador. Sua conta traz seus agentes de volta em qualquer computador, e o nosso servidor não consegue abrir o que guarda.",
    policy: "Leia a política de privacidade",
    items: {
      local: {
        title: "Sem telemetria",
        body: "Sem anúncios nem rastreamento. Além da sua conta, o Botloft usa a rede só para as atualizações, para o trabalho dos seus agentes e para os relatos de problema e as mensagens ao suporte que você escolher nos mandar.",
      },
      sealed: {
        title: "Cópias lacradas",
        body: "As cópias dos seus agentes vão lacradas com a chave da sua conta, que fica nos seus computadores, no seu próprio Google Drive ou num código de recuperação. O servidor não consegue abri-las.",
      },
      keys: {
        title: "Chaves fora da conversa",
        body: "Quando um agente precisa de uma senha ou de um token, você digita num campo escondido. Ela nunca entra na conversa.",
      },
      updates: {
        title: "Atualizações assinadas",
        body: "Cada atualização é assinada com a chave do próprio Botloft, e o app confere a assinatura antes de instalar qualquer coisa.",
      },
    },
  },
  faq: {
    title: "Perguntas",
    items: {
      cost: {
        q: "O Botloft custa alguma coisa?",
        a: "Para uso pessoal, não: em casa, o Botloft é gratuito. Para usar no trabalho ou numa empresa, peça antes pelo euphelipelorran@gmail.com. Os agentes rodam no motor que você escolher, com a sua própria conta, então usam os limites do seu plano, e o Botloft mostra quanto resta de cada um.",
      },
      window: {
        q: "Preciso deixar a janela aberta?",
        a: "Não. Os agentes rodam em segundo plano, mesmo depois que você fecha o Botloft, e começam quando você entra no computador.",
      },
      systems: {
        q: "Em quais computadores ele roda?",
        a: "Windows 10 e 11 (64 bits). Linux (64 bits, .deb ou AppImage) e macOS com Apple Silicon rodam como prévia; Macs com Intel ainda não são suportados.",
      },
      warning: {
        q: "Por que o computador me avisa quando instalo?",
        a: "O instalador do Windows ainda não tem assinatura de código, então o SmartScreen não conhece quem o publica: escolha “Mais informações” e depois “Executar assim mesmo”. A Apple também ainda não autenticou o app do macOS: permita uma vez em Ajustes do Sistema, Privacidade e Segurança. As atualizações são assinadas e conferidas antes de instalar, e cada versão traz o SHA-256 de todos os arquivos.",
      },
      anthropic: {
        q: "O Botloft é feito pela Anthropic?",
        a: "Não. O Botloft é um projeto independente. Ele usa o Claude Code, o Antigravity e o Codex instalados no seu computador e não tem ligação nem endosso da Anthropic, do Google ou da OpenAI. Os nomes e as logos são deles e só mostram onde cada agente roda. Se um deles é seu e você quer mudar ou tirar, escreva para nós em github.com/httpsphl/botloft/issues.",
      },
    },
  },
  closing: {
    title: "Dê aos seus agentes um lugar para trabalhar.",
    body: "Gratuito para uso pessoal, e pronto em poucos minutos.",
  },
  missing: {
    title: "Esta página não existe",
    body: "O endereço pode estar digitado errado, ou a página mudou de lugar.",
    back: "Ir para o início",
    meta: "Botloft: página não encontrada",
  },
  footer: {
    links: "Links",
    tagline: "Seus agentes de IA, sempre ligados, trabalhando juntos.",
    releases: "Versões",
    license: "Licença",
    signing: "Política de assinatura de código",
    security: "Segurança",
    privacy: "Política de privacidade",
    notAffiliated: "Sem ligação com a Anthropic, o Google ou a OpenAI.",
  },
};

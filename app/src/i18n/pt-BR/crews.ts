import type { Messages } from "../en";

export const crews: Messages["crews"] = {
  newCrew: "Nova equipe",
  newBot: "Novo agente",
  /** The crew menu's item that opens the crew's name, color and logo. */
  edit: "Editar equipe",
  save: "Salvar",
  /** The crew's automatic mode (spec 7.4): a switch in the new-crew form and in the crew's header. */
  autoMode: {
    label: "Modo automático",
    short: "Automático",
    hint: "Todos os agentes desta equipe trabalham sem perguntar a cada passo, inclusive os que você adicionar depois. O que for arriscado ainda chega até você.",
    failed: "Não foi possível mudar o modo automático",
  },
  paused: "Pausada",
  sidebar: {
    menuOf: (crew) => `Ações de ${crew}`,
    label: "Equipes",
    noMessages: "Nenhuma mensagem ainda",
    fromOwner: (text: string) => `Você: ${text}`,
    awaitingApproval: (text: string) => `Aguardando aprovação: ${text}`,
    showedPlan: (text: string) => `Plano: ${text}`,
    unread: "não lida",
    unreadCount: (count: number) => (count === 1 ? "1 não lida" : `${count} não lidas`),
    moveUp: "Mover para cima",
    moveDown: "Mover para baixo",
    showAll: "Ver todas as equipes",
    collapseAll: "Recolher todas as equipes",
    expandAll: "Expandir todas as equipes",
    collapse: (crew: string) => `Recolher ${crew}`,
    expand: (crew: string) => `Expandir ${crew}`,
    waiting: "um agente precisa de você",
    filters: {
      label: "Filtrar conversas",
      all: "Todas",
      needs: "Precisam de você",
      working: "Trabalhando",
      unread: "Não lidas",
    },
  },
  overview: {
    count: (count: number) => (count === 1 ? "1 equipe" : `${count} equipes`),
    working: (count: number) => (count === 1 ? "1 trabalhando" : `${count} trabalhando`),
    waiting: (count: number) => (count === 1 ? "1 precisa de você" : `${count} precisam de você`),
    calm: "Tudo calmo",
    noBots: "Nenhum agente ainda",
  },
  /** The crew's logo (spec 43), in the crew dialog. */
  logo: {
    label: "Logo",
    hint: "A marca da empresa ou do projeto, para achar esta equipe de relance.",
    choose: "Escolher imagem…",
    remove: "Remover",
    drop: "Arraste ou cole uma imagem",
    background: "Fundo",
    backgrounds: {
      auto: "Automático",
      light: "Claro",
      dark: "Escuro",
      crew: "Cor da equipe",
    },
    site: {
      open: "Buscar pelo site",
      label: "Site da empresa",
      placeholder: "exemplo.com.br",
      search: "Buscar",
      searching: "Procurando…",
      found: "Imagens achadas no site",
      use: (size: string) => `Usar esta (${size})`,
      errors: {
        logo_site_address: "Digite o endereço de um site, como exemplo.com.br.",
        logo_site_unreachable: "Não deu para abrir esse site. Confira o endereço e tente de novo.",
        logo_site_nothing:
          "Nenhum logo achado nesse site. Salve a imagem do site e escolha ela aqui.",
      },
    },
    errors: {
      logo_too_big: "Esta imagem passa de 5 MB.",
      logo_svg: "Não deu para ler este SVG. Salve como PNG e tente de novo.",
      logo_not_a_picture:
        "Isto não é uma imagem que o Botloft lê. Use PNG, JPEG, WebP, GIF, ICO ou SVG.",
      logo_empty: "Esta imagem não tem nada para mostrar: é toda transparente.",
    },
    failed: "Não foi possível salvar o logo",
  },
  agentColors: {
    title: "Cores dos agentes",
    colors: "Cores tiradas do logo",
    keep: "Como estão",
    logo: "Cores da logo",
    varied: "Cores variadas",
    hint: "Agentes novos desta equipe já ganham as cores da logo. Os que já existem só mudam por aqui.",
    hintPlain: "Pinte todos os agentes da equipe de uma vez.",
    willPaint: "Ao salvar, os agentes ficam assim.",
    willPaintNew: "Ao salvar, os agentes ganham as cores do logo novo.",
    none: "Este logo só tem branco, preto ou cinza: os agentes seguem com as cores de sempre.",
  },
  dialog: {
    color: "Cor",
    noColor: "Sem cor",
    swatch: (color: string) => `Cor ${color}`,
    folder: "Pasta de trabalho",
    folderHint: "Onde os agentes guardam o que fazem. Pode ser uma pasta que você já usa.",
    folderDefault: "Uma pasta nova dentro do Botloft",
    chooseFolder: "Escolher pasta…",
    pickTitle: "Escolha onde a equipe trabalha",
    useDefault: "Usar uma pasta nova",
    goal: "Para que é esta equipe?",
    goalPlaceholder: "Criar e manter o site da minha padaria",
    goalHint:
      "A equipe começa com um Chefe, que lê isto, planeja o trabalho e sugere os agentes de que precisa.",
    chiefModel: "Modelo do Chefe",
    chiefName: "Chefe",
    chiefRole: "Lidera a equipe: planeja o trabalho, sugere agentes novos e distribui as tarefas",
    editTitle: "Editar equipe",
    create: "Criar equipe",
    name: "Nome",
    namePlaceholder: "Pesquisa",
    createHint:
      "Os agentes de uma equipe podem mandar mensagens uns aos outros e compartilham uma pasta.",
    renameHint: (slug: string) => `A pasta mantém o nome (${slug}).`,
  },
  view: {
    bots: (count: number) => (count === 1 ? "1 agente" : `${count} agentes`),
    pausedNote: "pausada: os agentes dela ficam parados até você retomá-la",
    pause: "Pausar equipe",
    resume: "Retomar equipe",
    moreActions: "Mais ações da equipe",
    folder: (path: string) => `Trabalha em ${path}`,
    openFolder: "Abrir pasta de trabalho",
    openFolderHint: "Clique para abrir",
    changeFolder: "Mudar pasta de trabalho…",
    moveTitle: (crew: string) => `Mudar ${crew} para outra pasta?`,
    moveBody: (path: string) =>
      `Os agentes vão trabalhar em ${path}. Cada um reinicia quando terminar o que está fazendo. O que já foi feito fica onde está.`,
    move: "Mudar",
    archive: "Arquivar equipe",
    delete: "Excluir equipe",
    tabs: {
      label: "Visões da equipe",
      bots: "Agentes",
      timeline: "Linha do tempo",
      tasks: "Tarefas",
    },
    timelineEmpty:
      "Nenhuma mensagem ainda. Escreva para um agente abaixo; o que os agentes mandam uns aos outros também aparece aqui.",
    archiveTitle: (crew: string) => `Arquivar ${crew}?`,
    archiveBody: (bots: number) =>
      bots === 0
        ? "A equipe sai do app."
        : `A equipe sai do app. ${bots === 1 ? "O agente dela para" : `Os ${bots} agentes dela param`}, e as mensagens que ainda esperam por ${bots === 1 ? "ele" : "eles"} não são entregues.`,
    deleteTitle: (crew: string) => `Excluir ${crew}?`,
    deleteBody: (crew: string, bots: number, running: boolean) =>
      bots === 0
        ? `${crew} sai do Botloft de vez. Não dá para desfazer.`
        : `${crew} e ${bots === 1 ? "o agente dela" : `os ${bots} agentes dela`} ${running ? "param agora e saem" : "saem"} do Botloft de vez, com as conversas, as rotinas e as tarefas. Não dá para desfazer.`,
    deleteKept:
      "As pastas continuam no seu computador, com tudo o que está nelas: a pasta de cada agente e a pasta de trabalho da equipe:",
    deleteRecycle: "Mandar as pastas da equipe para a Lixeira",
    deleteRecycled:
      "A pasta da equipe vai para a Lixeira, com a pasta de cada agente e a pasta de trabalho dentro. Ainda dá para recuperar de lá:",
    deleteRecycledChosen:
      "A pasta de cada agente vai para a Lixeira, de onde ainda dá para recuperar. A pasta de trabalho que você escolheu fica onde está:",
    failed: {
      pause: "Não foi possível pausar a equipe",
      resume: "Não foi possível retomar a equipe",
      changeFolder: "Não foi possível mudar a pasta",
      openFolder: "Não foi possível abrir a pasta",
      archive: "Não foi possível arquivar a equipe",
      delete: "Não foi possível excluir a equipe",
    },
  },
  bots: {
    empty: (crew: string) => `Nenhum agente em ${crew} ainda.`,
    emptyHint:
      "Um agente é uma sessão do Claude Code que fica sempre rodando, com pasta e função próprias.",
    noRole: "Sem função ainda.",
    lastActive: (when: string) => `Última atividade: ${when}`,
    nothingYet: "Nada feito ainda",
  },
  tasks: {
    show: "Mostrar",
    open: "Abertas",
    all: "Todas",
    list: "Tarefas",
    noOpen: "Nenhuma tarefa aberta. Os agentes criam tarefas uns para os outros com send_message.",
    none: "Nenhuma tarefa ainda. Os agentes criam tarefas uns para os outros com send_message.",
    status: {
      open: "Aberta",
      done: "Concluída",
      failed: "Falhou",
      cancelled: "Cancelada",
      expired: "Vencida",
    },
    archivedBot: "um agente arquivado",
    asked: "pediu a",
    hop: (hops: number) => `etapa ${hops}`,
    hopHint: "Posição numa cadeia de delegações",
    due: (time: string) => `vence ${time}`,
    overdue: (time: string) => `atrasada, venceu ${time}`,
    ended: (status: string, time: string) => `${status.toLowerCase()} ${time}`,
  },
};

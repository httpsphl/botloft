import type { Messages } from "../en";

export const engines: Messages["engines"] = {
  title: "Onde seus agentes rodam",
  intro:
    "Ligue os que você usa. Cada um trabalha com a sua própria conta lá, e uma equipe pode misturar.",
  maker: {
    claude: "Da Anthropic",
    agy: "Do Google",
    codex: "Da OpenAI",
  },
  trial: "Em teste",
  codexReads: "Um agente no Codex pode ler qualquer arquivo deste computador.",
  lastOne: "Pelo menos um fica ligado.",
  stuck: (name) => `Os agentes no ${name} esperam até isto ser resolvido.`,
  stage: {
    looking: "Procurando neste computador…",
    missing: "Não foi encontrado neste computador.",
    missingThere: "Não foi encontrado no computador onde o Botloft roda.",
    broken: "Foi encontrado, mas não abriu.",
    old: (version, needs) =>
      `A versão ${version} é antiga: o Botloft precisa da ${needs} ou de uma mais nova.`,
    signedOut: (version) => `Instalado, versão ${version}. Falta entrar na sua conta.`,
    found: "Instalado neste computador.",
    foundVersion: (version) => `Instalado, versão ${version}.`,
    ready: (version) => `Pronto: versão ${version}, com a conta conectada.`,
  },
  setup: {
    install: (name) => `Instalar o ${name}`,
    installing: "Instalando…",
    installingNote: "Abriu uma janela com o instalador. Deixe aberta; ela fecha quando terminar.",
    installFailed: "A instalação não terminou",
    installFailedBody: "Tente de novo. Se falhar outra vez, o guia mostra como instalar à mão.",
    update: (name) => `Atualizar o ${name}`,
    updating: "Atualizando…",
    updatingNote: "Abriu uma janela com a atualização. Deixe aberta; ela fecha quando terminar.",
    updateFailed: "A atualização não terminou",
    updateFailedBody: "Tente de novo. Se falhar outra vez, instale de novo pelo guia.",
    signIn: (name) => `Entrar no ${name}`,
    signingIn: "Esperando você entrar…",
    signingInNote: (name) =>
      `Abriu uma janela com o login do ${name}. Termine no navegador; o Botloft continua sozinho.`,
    signInFailed: "O login não terminou",
    signInFailedBody: "Tente de novo e termine o login no navegador antes de fechar a janela.",
    guide: "Instalar à mão",
    openFailed: "Não foi possível abrir o link",
    lookAgain: "Procurar de novo",
    lookFailed: "Não foi possível procurar de novo",
    inTerminal: "No terminal do computador onde o Botloft roda, use:",
  },
  account: { claude: "Claude", agy: "Antigravity", codex: "Codex" },
  more: "Mais opções",
  elsewhere: "Está instalado em outro lugar",
  path: (name) => `Onde está o ${name}`,
  pathPlaceholder: "Caminho completo do programa",
  pathSave: "Salvar",
  pathForget: "Procurar nos lugares de costume",
  pathFailed: "Não foi possível salvar o caminho",
  pathFound: (path) => `Encontrado em ${path}`,
  pathHint:
    "Deixe como está se ele foi encontrado. Se você o instalou por um gerenciador como mise ou npm, cole o caminho completo do programa dele.",
  off: {
    title: (name) => `Desligar o ${name}?`,
    body: (count, name) =>
      count === 1 ? `Um agente roda no ${name}:` : `${count} agentes rodam no ${name}:`,
    others: (count) => (count === 1 ? "e mais um" : `e mais ${count}`),
    question: "O que acontece com eles",
    move: (name) => `Passar para o ${name}`,
    keep: "Deixar como estão",
    moveNote: (name) =>
      `Eles continuam com a memória, o chat e as rotinas, e seguem no ${name} com as últimas mensagens de cada conversa. Quem estiver trabalhando agora fica, e você muda depois em Editar.`,
    keepNote: (name) =>
      `Eles continuam trabalhando no ${name}. Só os agentes novos não podem mais escolher ele.`,
    notReady: (name) => `O ${name} ainda não está pronto neste computador.`,
    confirm: "Desligar",
    moved: (count, name) =>
      count === 1
        ? `Um agente passou para o ${name}.`
        : `${count} agentes passaram para o ${name}.`,
    stayed: (names, name) => `Ainda no ${name}: ${names}`,
  },
  marks: {
    title: "Nomes e logos",
    body: "O Claude é da Anthropic, o Antigravity é do Google e o Codex é da OpenAI. Os nomes e logos são deles e aparecem aqui só para mostrar onde cada agente roda. O Botloft não é feito, patrocinado nem recomendado por nenhuma delas.",
    contact:
      "Você fala por uma dessas empresas e quer mudar ou tirar um nome ou logo? Escreva para nós e nós fazemos isso.",
    write: "Escrever sobre um nome ou logo",
  },
};

import type { Messages } from "../en";

export const storage: Messages["storage"] = {
  measuring: "Medindo… pode levar um minuto.",
  loadFailed: "Não foi possível medir o espaço que o Botloft ocupa",
  tooOld:
    "O Botloft ao qual você está conectado ainda não sabe medir o espaço dele. Atualize-o para ver esta página.",
  overview: "Visão geral",
  takes: (size: string) => `O Botloft ocupa ${size}.`,
  diskFree: (free: string, total: string) => `Livre no disco: ${free} de ${total}.`,
  measured: (ago: string) => `Medido ${ago}`,
  measureAgain: "Medir de novo",
  measuringAgain: "Medindo…",
  partsTitle: "O que ocupa espaço",
  share: (percent: number) => `${percent}% do que o Botloft ocupa`,
  parts: {
    browsers: {
      name: "Navegadores dos agentes",
      about:
        "O navegador de cada agente: os logins, o que os sites guardam e os arquivos temporários de sites.",
    },
    folders: {
      name: "Pastas dos agentes",
      about:
        "Os arquivos que seus agentes criam e guardam. Pastas de trabalho que você escolheu em outro lugar são suas e não são contadas aqui.",
    },
    database: {
      name: "Conversas e registros",
      about: "Todas as conversas, mensagens, tarefas e execuções de rotinas que o Botloft guarda.",
    },
    copies: {
      name: "Cópias",
      about:
        "O que o Botloft guardou antes de cada atualização, as cópias que você salvou e as que vieram da nuvem.",
    },
    restores: {
      name: "Guardado de antes de uma restauração",
      about:
        "Quando você restaurou uma cópia, o Botloft guardou o que havia aqui antes, ao lado da pasta dos agentes e dentro da pasta do próprio Botloft. Fica lá até você mesmo apagar.",
    },
    other: {
      name: "O próprio Botloft",
      about:
        "Os programas, os registros de atividade, as skills, os plugins e outros arquivos de que ele precisa para funcionar.",
    },
  },
  browsers: {
    offer: (size: string) =>
      `Arquivos temporários de sites: ${size}. Apagá-los não desfaz nenhum login.`,
    clear: "Apagar arquivos temporários",
    confirmTitle: "Apagar os arquivos temporários de sites?",
    confirmBody:
      "Na primeira vez depois disso, os sites abrem um pouco mais devagar. Os logins, o que os sites guardam e o histórico dos agentes continuam lá. Um navegador aberto agora fica como está.",
    skipped: (count: number) =>
      count === 1
        ? "1 navegador não foi limpo por inteiro: estava em uso ou um arquivo não pôde ser apagado."
        : `${count} navegadores não foram limpos por inteiro: estavam em uso ou algum arquivo não pôde ser apagado.`,
  },
  database: {
    offer: (size: string) =>
      `Uma arrumação libera cerca de ${size}. Leva alguns segundos, e seus agentes esperam enquanto isso.`,
    tidy: "Arrumar",
    noRoom: (size: string) =>
      `Não há espaço livre suficiente no disco para arrumar agora: precisa de cerca de ${size} livres.`,
    confirmTitle: "Arrumar as conversas e os registros?",
    confirmBody:
      "Nada é apagado: o Botloft só devolve o espaço que não usa mais. Seus agentes esperam esses poucos segundos.",
  },
  freed: (size: string) => `Liberado: ${size}.`,
  cleanFailed: "Não foi possível terminar agora. Tente de novo daqui a pouco.",
  byAgent: "Por agente",
  byAgentHint:
    "Cada linha soma a pasta do agente e o navegador dele, então pode passar do valor da linha Pastas dos agentes.",
  agentSplit: (folder: string, browser: string) => `Pasta ${folder} · Navegador ${browser}`,
  archived: "arquivado",
  more: (count: number) => `e mais ${count}`,
  leftovers: {
    title: "Pastas de agentes que não existem mais",
    hint: "O Botloft não apaga estas pastas. Veja o que há dentro e apague você mesmo quando não precisar mais.",
    open: "Abrir",
    openOne: (path: string) => `Abrir ${path}`,
    openFailed: "Não foi possível abrir a pasta",
  },
  historyHint: "As conversas ocupam menos espaço quando você escolhe por quanto tempo guardá-las.",
  historyLink: "Escolher em Histórico e cópias",
};

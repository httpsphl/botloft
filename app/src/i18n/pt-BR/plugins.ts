import type { plugins as en } from "../en/plugins";

export const plugins: typeof en = {
  title: "Plugins",
  intro:
    "Os plugins ligados no seu próprio Claude Code, instalados nele ou vindos da sua conta do claude.ai. Um plugin junta skills, comandos e ajudantes. Escolha quais agentes usam cada um: o agente recebe uma cópia na pasta dele.",
  none: "Nenhum plugin encontrado. Os plugins que você instala e liga no Claude Code aparecem aqui.",
  loadFailed: "Não foi possível carregar os plugins",
  source: {
    claude_code: "Claude Code",
    claude_ai: "claude.ai",
    kept: "Guardado pelo Botloft",
  },
  kept: "O plugin não está mais no seu Claude Code. O Botloft guarda a cópia dele para os agentes que o têm.",
  version: (version) => `Versão ${version}`,
  skills: (count) => (count === 0 ? "Nenhuma skill" : count === 1 ? "1 skill" : `${count} skills`),
  agents: (count) =>
    count === 0 ? "Nenhum agente ainda" : count === 1 ? "1 agente" : `${count} agentes`,
  noDescription: "Sem descrição.",
  brings: {
    title: "O que traz",
    skills: "Skills e comandos",
    agents: "Ajudantes que o agente pode chamar",
    nothing: "Nada que o Botloft consiga ver.",
  },
  warnings: {
    title: "Antes de dar",
    packages:
      "Com os pacotes baixados dentro dele, ele é grande demais para cada agente receber uma cópia, então vai sem eles. As skills, os comandos e os ajudantes vão; o que precisar desses pacotes pode falhar.",
    quiet: "O que ele roda sozinho também fica de fora, porque pode precisar desses pacotes.",
    mods: "Ele traz um mod, código que roda dentro do Claude Code e poderia aprovar comandos sem perguntar a você. O mod fica de fora da cópia dos agentes.",
    runs: "Ele roda comandos sozinho, sem perguntar a você, em momentos da conversa. Só nos agentes do Claude Code: nos do Codex e do Antigravity essa parte fica de fora.",
    detail: (list) => `Em detalhe: ${list}`,
    programs:
      "Ele traz programas que o agente pode rodar no terminal. Cada um ainda pede a sua aprovação, como qualquer comando.",
    tools: (names) =>
      `As ferramentas conectadas dele não vêm junto: ${names}. Para dar uma ferramenta a um agente, use Ferramentas.`,
    settings:
      "Ele pede configurações que o Botloft não passa, então partes dele podem não funcionar.",
  },
  who: "Quem pode usar",
  canUse: (bot) => `${bot} pode usar`,
  noAgents: "Nenhum agente ainda.",
  shareFailed: "Não deu para mudar quem usa este plugin.",
  search: "Buscar plugins",
  nothingFound: (query) => `Nenhum plugin com "${query}".`,
  everyone: {
    all: "Todos os plugins para todos os agentes",
    allHint:
      "Os agentes usam todos os seus plugins, inclusive os que você ligar depois, e os agentes que você criar depois também.",
    allAsk: (count) =>
      count === 1
        ? "Dar o plugin a todos os agentes?"
        : `Dar os ${count} plugins a todos os agentes?`,
    allBody:
      "Cada agente recebe uma cópia de cada um e recomeça quando terminar o que está fazendo, na mesma conversa. Cada agente lê um resumo das skills de todos os plugins em toda conversa, o que gasta um pouco mais do seu plano.",
    allRisky: (count) =>
      count === 1
        ? "1 deles roda comandos sozinho, sem perguntar a você, nos agentes do Claude Code."
        : `${count} deles rodam comandos sozinhos, sem perguntar a você, nos agentes do Claude Code.`,
    allGive: "Dar a todos",
    one: "Todos os agentes",
    oneHint: "Inclusive os agentes que você criar depois.",
    byAll: "Todos os plugins estão ligados para todos, no alto de Plugins.",
    failed: "Não deu para mudar quem usa os seus plugins.",
    allTooBig: (count) =>
      count === 1
        ? "1 é grande demais para dar e fica de fora."
        : `${count} são grandes demais para dar e ficam de fora.`,
    allOnlyMods: (count) =>
      count === 1
        ? "1 é um mod, que só funciona no seu Claude Code, e fica de fora."
        : `${count} são mods, que só funcionam no seu Claude Code, e ficam de fora.`,
  },
  onlyMods: {
    card: "Só no seu Claude Code",
    title: "Só funciona no seu Claude Code",
    body: "Este plugin é um mod: código que roda dentro do Claude Code e que, num agente, poderia aprovar comandos sem perguntar a você. Por isso nenhum agente o recebe. No seu Claude Code, nada muda.",
  },
  tooBig: {
    card: "Grande demais para dar",
    title: "Grande demais para dar aos agentes",
    body: "Cada agente recebe a própria cópia de um plugin, de até 5.000 arquivos e 100 MB, e este passa disso mesmo sem os pacotes baixados dentro dele.",
  },
};

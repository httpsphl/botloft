import type { plugins as en } from "../en/plugins";

export const plugins: typeof en = {
  title: "Plugins",
  intro:
    "Los plugins activados en tu propio Claude Code, instalados en él o desde tu cuenta de claude.ai. Un plugin reúne skills, comandos y ayudantes. Elige qué agentes usan cada uno: el agente recibe una copia en su carpeta.",
  none: "No se encontraron plugins. Los plugins que instalas y activas en Claude Code aparecen aquí.",
  loadFailed: "No se pudieron cargar los plugins",
  source: {
    claude_code: "Claude Code",
    claude_ai: "claude.ai",
    kept: "Guardado por Botloft",
  },
  kept: "El plugin ya no está en tu Claude Code. Botloft guarda su copia para los agentes que lo tienen.",
  version: (version) => `Versión ${version}`,
  skills: (count) => (count === 0 ? "Ninguna skill" : count === 1 ? "1 skill" : `${count} skills`),
  agents: (count) =>
    count === 0 ? "Ningún agente aún" : count === 1 ? "1 agente" : `${count} agentes`,
  noDescription: "Sin descripción.",
  brings: {
    title: "Qué trae",
    skills: "Skills y comandos",
    agents: "Ayudantes que el agente puede llamar",
    nothing: "Nada que Botloft pueda ver.",
  },
  warnings: {
    title: "Antes de darlo",
    packages:
      "Con los paquetes descargados dentro de él, es demasiado grande para que cada agente reciba una copia, así que va sin ellos. Las skills, los comandos y los ayudantes van; lo que necesite esos paquetes puede fallar.",
    quiet: "Lo que ejecuta por sí solo también queda fuera, porque puede necesitar esos paquetes.",
    mods: "Trae un mod, código que se ejecuta dentro de Claude Code y podría aprobar comandos sin preguntarte. El mod queda fuera de la copia de los agentes.",
    runs: "Ejecuta comandos por sí solo, sin preguntarte, en momentos de la conversación. Solo en los agentes de Claude Code: en los de Codex y Antigravity esa parte se queda fuera.",
    detail: (list) => `En detalle: ${list}`,
    programs:
      "Trae programas que el agente puede ejecutar en su terminal. Cada uno todavía te pide permiso, como cualquier comando.",
    tools: (names) =>
      `Sus herramientas conectadas no vienen con él: ${names}. Para darle una herramienta a un agente, usa Herramientas.`,
    settings: "Pide ajustes que Botloft no pasa, así que partes de él pueden no funcionar.",
  },
  who: "Quién puede usarlo",
  canUse: (bot) => `${bot} puede usarlo`,
  noAgents: "Aún no hay agentes.",
  shareFailed: "No se pudo cambiar quién usa este plugin.",
  search: "Buscar plugins",
  nothingFound: (query) => `Ningún plugin con "${query}".`,
  everyone: {
    all: "Todos los plugins para todos los agentes",
    allHint:
      "Los agentes usan todos tus plugins, también los que actives después, y los agentes que crees después también.",
    allAsk: (count) =>
      count === 1
        ? "¿Dar el plugin a todos los agentes?"
        : `¿Dar los ${count} plugins a todos los agentes?`,
    allBody:
      "Cada agente recibe una copia de cada uno y vuelve a empezar cuando termina lo que está haciendo, en la misma conversación. Cada agente lee un resumen de las skills de todos los plugins en cada conversación, lo que gasta un poco más de tu plan.",
    allRisky: (count) =>
      count === 1
        ? "1 de ellos ejecuta comandos por sí solo, sin preguntarte, en los agentes de Claude Code."
        : `${count} de ellos ejecutan comandos por sí solos, sin preguntarte, en los agentes de Claude Code.`,
    allGive: "Dar a todos",
    one: "Todos los agentes",
    oneHint: "También los agentes que crees después.",
    byAll: "Todos los plugins están activados para todos, arriba en Plugins.",
    failed: "No se pudo cambiar quién usa tus plugins.",
    allTooBig: (count) =>
      count === 1
        ? "1 es demasiado grande para dar y queda fuera."
        : `${count} son demasiado grandes para dar y quedan fuera.`,
    allOnlyMods: (count) =>
      count === 1
        ? "1 es un mod, que solo funciona en tu Claude Code, y queda fuera."
        : `${count} son mods, que solo funcionan en tu Claude Code, y quedan fuera.`,
  },
  onlyMods: {
    card: "Solo en tu Claude Code",
    title: "Solo funciona en tu Claude Code",
    body: "Este plugin es un mod: código que se ejecuta dentro de Claude Code y que, en un agente, podría aprobar comandos sin preguntarte. Por eso ningún agente lo recibe. En tu Claude Code no cambia nada.",
  },
  tooBig: {
    card: "Demasiado grande para dar",
    title: "Demasiado grande para dar a los agentes",
    body: "Cada agente recibe su propia copia de un plugin, de hasta 5.000 archivos y 100 MB, y este es más grande incluso sin los paquetes descargados dentro de él.",
  },
};

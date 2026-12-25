import type { skills as en } from "../en/skills";

export const skills: typeof en = {
  title: "Skills",
  intro:
    "Tus skills: de las carpetas que usan tu Claude Code, Codex y Antigravity, y de tu cuenta de claude.ai. Elige qué agentes usan cada una: el agente recibe una copia en su carpeta.",
  none: "No se encontraron skills. Una skill es una carpeta con un SKILL.md en .claude\\skills o .agents\\skills, en tu carpeta de usuario.",
  failed: "No se pudieron cargar tus skills",
  source: {
    personal: "Tuya",
    claude_ai: "claude.ai",
    kept: "Guardada por Botloft",
  },
  kept: "El original ya no está. Botloft guarda su copia para los agentes que la tienen.",
  agents: (count) =>
    count === 0 ? "Ningún agente aún" : count === 1 ? "1 agente" : `${count} agentes`,
  noDescription: "Sin descripción.",
  warnings: {
    title: "Antes de darla",
    tools: (tools) =>
      `En un agente de Claude Code, ejecuta esto sin preguntarte mientras se usa: ${tools}`,
    commands: "En un agente de Claude Code, ejecuta comandos por sí sola cuando se usa.",
    files: "Trae otros archivos, como scripts.",
  },
  who: "Quién puede usarla",
  canUse: (bot) => `${bot} puede usarla`,
  noAgents: "Aún no hay agentes.",
  shareFailed: "No se pudo cambiar quién usa esta skill.",
  search: "Buscar skills",
  nothingFound: (query) => `Ninguna skill con "${query}".`,
  everyone: {
    all: "Todas las skills para todos los agentes",
    allHint:
      "Tus agentes usan todas tus skills, también las que agregues después, y los agentes que crees después también.",
    allAsk: (count) => `¿Dar las ${count} skills a todos los agentes?`,
    allBody:
      "Cada agente recibe una copia de cada una y vuelve a empezar cuando termina lo que está haciendo, en la misma conversación. Cada agente lee un resumen de todas las skills en cada conversación, lo que gasta un poco más de tu plan.",
    allRisky: (count) =>
      count === 1
        ? "En los agentes de Claude Code, 1 de ellas ejecuta herramientas sin preguntarte, o comandos por sí sola."
        : `En los agentes de Claude Code, ${count} de ellas ejecutan herramientas sin preguntarte, o comandos por sí solas.`,
    allGive: "Dar a todos",
    one: "Todos los agentes",
    oneHint: "También los agentes que crees después.",
    byAll: "Todas las skills están activadas para todos, arriba en Skills.",
    failed: "No se pudo cambiar quién usa tus skills.",
    allTooBig: (count) =>
      count === 1
        ? "1 es demasiado grande para dar y queda fuera."
        : `${count} son demasiado grandes para dar y quedan fuera.`,
  },
  tooBig: {
    card: "Demasiado grande para dar",
    title: "Demasiado grande para dar a los agentes",
    body: "Cada agente recibe su propia copia de una skill, de hasta 2.000 archivos y 50 MB, y esta es más grande. Una carpeta de paquetes descargados dentro de ella, como node_modules, suele ser el motivo.",
  },
  request: {
    asks: (bot, name) => `${bot} pide la skill ${name}`,
    wants: (bot, name) => `${bot} quiere usar tu skill ${name}`,
    give: "Dar la skill",
    given: (name, bot) => `Le diste ${name} a ${bot}`,
    declined: (name) => `No diste ${name}`,
    expired: (name) => `La solicitud de ${name} venció`,
  },
};

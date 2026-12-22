import type { Messages } from "../en";

export const models: Messages["models"] = {
  news: {
    arrived: (model) => `Llegó ${model}`,
    newDefault: (model) => `El predeterminado de tu plan ahora es ${model}`,
    one: (bot, from) => `${bot} sigue en ${from} hasta que decidas.`,
    same: (count, from) => `${count} agentes siguen en ${from} hasta que decidas.`,
    mixed: (count) => `${count} agentes siguen en versiones anteriores hasta que decidas.`,
    moveOne: (bot) => `Pasar a ${bot}`,
    moveAll: "Pasar todos",
    choose: "Elegir",
    stay: "Dejar como está",
    failed: "No se pudo cambiar el modelo",
  },
  dialog: {
    title: (model) => `¿Quién pasa a ${model}?`,
    intro:
      "Un agente que está trabajando termina antes. Los demás se quedan en la versión en la que están, y no se te vuelve a preguntar por esta.",
    move: (count) => (count === 1 ? "Pasar 1 agente" : `Pasar ${count} agentes`),
  },
  updates: {
    title: "Claude Code",
    label: "Mantener Claude Code actualizado",
    on: "Una vez al día Botloft busca el Claude Code más nuevo, que trae los modelos nuevos, sin interrumpir a nadie.",
    off: "Apagado: un modelo nuevo solo aparece aquí después de que actualices Claude Code.",
    failed: "La última actualización de Claude Code no funcionó. Botloft lo intenta de nuevo solo.",
  },
  codexUpdates: {
    label: "Mantener Codex actualizado",
    on: "Una vez al día, si algún agente usa Codex, Botloft descarga y ejecuta el instalador de la propia OpenAI, sin interrumpir a nadie.",
    off: "Apagado: un modelo nuevo solo aparece aquí después de que actualices Codex.",
    failed: "La última actualización de Codex no funcionó. Botloft lo intenta de nuevo solo.",
  },
};

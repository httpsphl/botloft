import type { Messages } from "../en";

export const requestOrigin: Messages["requestOrigin"] = {
  owner: "Atendiendo tu mensaje",
  note: (name) => `Atendiendo un mensaje de ${name ?? "otro agente"}`,
  task: (name) => `Atendiendo una tarea de ${name ?? "otro agente"}`,
  result: (name) => `Atendiendo una respuesta de ${name ?? "otro agente"}`,
  routine: (name) => (name ? `Atendiendo la rutina ${name}` : "Atendiendo una rutina"),
  botloft: "Atendiendo un aviso de Botloft",
  hint: (bot) => `Botloft vio que ${bot} atendía esto cuando lo pidió. Revisa si el pedido encaja.`,
};

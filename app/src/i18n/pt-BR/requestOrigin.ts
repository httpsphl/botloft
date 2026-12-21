import type { Messages } from "../en";

export const requestOrigin: Messages["requestOrigin"] = {
  owner: "Atendendo à sua mensagem",
  note: (name) => `Atendendo a uma mensagem de ${name ?? "outro agente"}`,
  task: (name) => `Atendendo a uma tarefa de ${name ?? "outro agente"}`,
  result: (name) => `Atendendo a uma resposta de ${name ?? "outro agente"}`,
  routine: (name) => (name ? `Atendendo à rotina ${name}` : "Atendendo a uma rotina"),
  botloft: "Atendendo a um aviso do Botloft",
  hint: (bot) => `O Botloft viu que ${bot} atendia isto quando pediu. Confira se o pedido combina.`,
};

import type { Messages } from "../en";

export const todos: Messages["todos"] = {
  label: (bot) => `O que ${bot} está fazendo`,
  title: "Tarefas",
  count: (done, total) => `${done} de ${total} feitas`,
  fold: "Esconder a lista",
  unfold: "Mostrar a lista",
  states: {
    pending: "a fazer",
    in_progress: "em andamento",
    completed: "feita",
  },
  stopped: "onde parou",
  summary: (done, total) =>
    done === total
      ? total === 1
        ? "1 tarefa feita"
        : `As ${total} tarefas feitas`
      : `${done} de ${total} tarefas feitas`,
  line: (done, total, text) => `${done}/${total} · ${text}`,
};

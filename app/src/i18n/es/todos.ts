import type { Messages } from "../en";

export const todos: Messages["todos"] = {
  label: (bot) => `En qué está trabajando ${bot}`,
  title: "Tareas",
  count: (done, total) => `${done} de ${total} hechas`,
  fold: "Ocultar la lista",
  unfold: "Mostrar la lista",
  states: {
    pending: "por hacer",
    in_progress: "en curso",
    completed: "hecha",
  },
  stopped: "donde se detuvo",
  summary: (done, total) =>
    done === total
      ? total === 1
        ? "1 tarea hecha"
        : `Las ${total} tareas hechas`
      : `${done} de ${total} tareas hechas`,
  line: (done, total, text) => `${done}/${total} · ${text}`,
};

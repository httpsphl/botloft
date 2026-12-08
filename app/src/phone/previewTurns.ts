// The work of a turn in the preview (spec 28.12): tool lines that open, an
// edit with its counts, a turn that changed the list of steps, and the list
// while the agent works.

import type { PhoneItem, TodoItem } from "../lib/protocol.gen";
import type { FakePhone } from "./fake";

const steps: TodoItem[] = [
  { id: "1", subject: "Ler o briefing", activeForm: null, state: "completed" },
  { id: "2", subject: "Escrever três versões", activeForm: null, state: "completed" },
  {
    id: "3",
    subject: "Encurtar a versão divertida",
    activeForm: "Encurtando a versão divertida",
    state: "in_progress",
  },
  { id: "4", subject: "Revisar o texto final", activeForm: null, state: "pending" },
];

export const readLine: PhoneItem = {
  kind: "tool",
  id: "i2",
  at: 2,
  summary: "brief.pdf",
  name: "Read",
  status: "done",
  file: "brief.pdf",
};

export const turnItems: PhoneItem[] = [
  {
    kind: "tool",
    id: "i3e",
    at: 3,
    summary: "posts/lancamento.md",
    name: "Edit",
    status: "done",
    file: "posts/lancamento.md",
    lines: { added: 3, removed: 1 },
  },
  {
    kind: "turn",
    id: "i3t",
    at: 3,
    durationMs: 74_000,
    stopped: false,
    quiet: false,
    todos: steps.map((step) => ({ ...step, state: step.id < "3" ? "completed" : "pending" })),
  },
];

/** What the tool lines open to, and the agent at work on its list. */
export function seedTurns(phone: FakePhone, botId: string): void {
  phone.toolDetails.i2 = {
    explanation: null,
    input: '{"file_path":"brief.pdf"}',
    output: "Lançamento do Botloft 0.25 — público: quem usa Claude Code…",
    cut: true,
  };
  phone.toolDetails.i3e = {
    explanation: "Deixando o título mais curto",
    input: JSON.stringify({
      file_path: "posts/lancamento.md",
      old_string: "# Hoje o Botloft ganhou um app de celular novinho",
      new_string: "# Botloft no celular\n\nNovo, rápido\ne completo",
    }),
    output: "The file posts/lancamento.md has been updated.",
    cut: false,
  };
  phone.receive({ t: "state", botId, state: "busy" });
  phone.receive({ t: "todos", botId, todos: steps });
}

/** A card the agent showed, to answer from the phone (spec 28.12). */
export const askCard: PhoneItem = {
  kind: "reply",
  id: "i5",
  at: 5,
  text: "**Quando publicar?**\n\nA versão curta está pronta. O melhor horário da semana passada foi às 18h.",
  cut: false,
  card: {
    version: 1,
    buttons: [
      { id: "now", label: "Publicar agora" },
      { id: "six", label: "Hoje às 18h" },
    ],
    form: {
      submit: "Agendar",
      fields: [
        { id: "when", label: "Outro horário", kind: "text", options: [], required: true },
        { id: "story", label: "Também nos stories", kind: "check", options: [], required: false },
      ],
    },
  },
};

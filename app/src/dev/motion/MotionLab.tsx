// The motion lab (`?lab&motion`, dev only): every way a mascot may work,
// side by side with today's, large and at the sizes it has in the app, and
// the other moments before and after. It is a page for the owner to pick
// from, so its words are in Portuguese; it never ships.

import { type ReactNode, useEffect, useState } from "react";
import type { Doing } from "../../features/bots/mascotLook";
import { NO_WEAR, type ToyShape, type Wear } from "../../features/bots/toy/toyLook";
import { Mascot } from "./Mascot";
import type { Scene, Style } from "./players";
import { offerSheets } from "./sheet";

offerSheets();

const OPTIONS: { style: Style; name: string; about: string }[] = [
  { style: "today", name: "Hoje", about: "Pula e gira sem parar, igual para todos." },
  { style: "laptop", name: "1. Notebook", about: "Sempre no notebook; o jeito muda com a tarefa." },
  {
    style: "objects",
    name: "2. Um objeto por tarefa",
    about: "Notebook, lupa para pesquisar, livro para ler, cursor no desktop.",
  },
  { style: "tasks", name: "3. Só o corpo", about: "Sem objeto: cada tarefa tem um gesto." },
];

const TASKS: { doing: Doing; name: string }[] = [
  { doing: "write", name: "Escrevendo" },
  { doing: "think", name: "Pensando" },
  { doing: "read", name: "Lendo" },
  { doing: "search", name: "Pesquisando" },
  { doing: "run", name: "Rodando um comando" },
  { doing: "control", name: "Usando o computador" },
];

const CROWN: Wear = { ...NO_WEAR, hat: "crown" };
const CREW: { name: string; shape: ToyShape; color: string; wear?: Wear }[] = [
  { name: "Chefe", shape: "star", color: "#ffcf3f", wear: CROWN },
  { name: "Redação", shape: "drop", color: "#5ec8ff" },
  { name: "Pesquisa", shape: "circle", color: "#ff5fa8" },
  { name: "Código", shape: "square", color: "#4ade5c" },
];

const MOMENTS: { scene: Scene; name: string; every: number }[] = [
  { scene: "wake", name: "Acordou", every: 3500 },
  { scene: "cheer", name: "Terminou", every: 3500 },
  { scene: "sleep", name: "Foi dormir", every: 5000 },
  { scene: "call", name: "Precisa de você", every: 5000 },
  { scene: "tired", name: "No limite de uso", every: 0 },
  { scene: "asleep", name: "Dormindo", every: 0 },
  { scene: "awake", name: "Acordado", every: 0 },
  { scene: "poke", name: "Você clicou", every: 3000 },
];

/** How long each task stays when they change by themselves. */
const TASK_MS = 5000;

/** A number that goes up every `ms`, or stands still at 0. */
function useRounds(ms: number): number {
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!ms) return;
    const timer = setInterval(() => setRound((now) => now + 1), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return round;
}

function Chip({ on, onClick, children }: { on: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: "7px 14px",
        borderRadius: 999,
        fontSize: 13,
        background: on ? "var(--ink)" : "var(--panel)",
        color: on ? "var(--canvas)" : "var(--ink)",
        border: "1px solid var(--line-strong)",
      }}
    >
      {children}
    </button>
  );
}

const card = {
  background: "var(--panel)",
  border: "1px solid var(--line)",
  borderRadius: 14,
  padding: 18,
} as const;
const soft = { color: "var(--ink-soft, #9a9a9a)", fontSize: 12.5 } as const;

function Option({
  option,
  task,
  theme,
}: {
  option: (typeof OPTIONS)[number];
  task: number | null;
  theme: "dark" | "light";
}) {
  const turn = useRounds(task === null ? TASK_MS : 0);
  const at = (index: number) =>
    TASKS[(task ?? turn + index) % TASKS.length] as (typeof TASKS)[number];
  const common = { style: option.style, scene: "working" as const, theme };
  return (
    <section style={card}>
      <h2 style={{ fontSize: 15, fontWeight: 600 }}>{option.name}</h2>
      <p style={{ ...soft, minHeight: 36 }}>{option.about}</p>
      <div style={{ display: "grid", placeItems: "center", height: 190 }}>
        <Mascot
          {...common}
          doing={at(0).doing}
          shape="ghost"
          color="#5ec8ff"
          size={112}
          seed={0.4}
        />
      </div>
      <p style={{ ...soft, textAlign: "center", marginTop: -8, marginBottom: 14 }}>{at(0).name}</p>
      <div style={{ display: "grid", gap: 12 }}>
        {CREW.map((agent, index) => (
          <div key={agent.name} style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Mascot
              {...common}
              doing={at(index + 1).doing}
              shape={agent.shape}
              color={agent.color}
              {...(agent.wear ? { wear: agent.wear } : {})}
              size={42}
              seed={0.12 + index * 0.21}
            />
            <span style={{ display: "grid", lineHeight: 1.35 }}>
              <span style={{ fontSize: 14 }}>{agent.name}</span>
              <span style={soft}>{at(index + 1).name}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Moment({ moment, theme }: { moment: (typeof MOMENTS)[number]; theme: "dark" | "light" }) {
  const round = useRounds(moment.every);
  return (
    <section style={card}>
      <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 18 }}>{moment.name}</h3>
      <div style={{ display: "flex", justifyContent: "space-around" }}>
        {(["today", "laptop"] as const).map((style) => (
          <div key={style} style={{ display: "grid", justifyItems: "center", gap: 12 }}>
            <Mascot
              style={style}
              scene={moment.scene}
              round={round}
              doing="think"
              shape="ghost"
              color="#5ec8ff"
              size={76}
              seed={0.4}
              theme={theme}
            />
            <span style={soft}>{style === "today" ? "Hoje" : "Novo"}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

const grid = (least: number) =>
  ({
    display: "grid",
    gap: 14,
    gridTemplateColumns: `repeat(auto-fit, minmax(${least}px, 1fr))`,
  }) as const;

export function MotionLab() {
  const [task, setTask] = useState<number | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  return (
    <main
      data-theme={theme}
      style={{
        padding: "28px 24px 60px",
        background: "var(--canvas)",
        color: "var(--ink)",
        minHeight: "100vh",
        display: "grid",
        gap: 18,
        alignContent: "start",
      }}
    >
      <h1 style={{ fontSize: 22, fontWeight: 650 }}>Como o mascote trabalha</h1>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <Chip on={task === null} onClick={() => setTask(null)}>
          Trocando de tarefa
        </Chip>
        {TASKS.map((each, index) => (
          <Chip key={each.doing} on={task === index} onClick={() => setTask(index)}>
            {each.name}
          </Chip>
        ))}
        <span style={{ flex: 1 }} />
        <Chip on={theme === "light"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
          Tema claro
        </Chip>
      </div>
      <div style={grid(230)}>
        {OPTIONS.map((option) => (
          <Option key={option.style} option={option} task={task} theme={theme} />
        ))}
      </div>
      <h1 style={{ fontSize: 22, fontWeight: 650, marginTop: 18 }}>Os outros momentos</h1>
      <div style={grid(230)}>
        {MOMENTS.map((moment) => (
          <Moment key={moment.scene} moment={moment} theme={theme} />
        ))}
      </div>
    </main>
  );
}

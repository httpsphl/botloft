// The phone's page with a made-up computer, to look at it in a browser:
// `pnpm dev`, then open /src/phone/preview.html (add ?lang=en for English).

import type { BotShape } from "../lib/protocol.gen";

const params = new URLSearchParams(location.search);
localStorage.setItem("botloft.locale", params.get("lang") ?? "pt-BR");
document.documentElement.dataset.theme = params.get("theme") === "dark" ? "dark" : "light";

const { createRoot } = await import("react-dom/client");
const { FakePhone } = await import("./fake");
const { PhoneApp } = await import("./PhoneApp");
await import("./phone.css");

const now = Date.now();
/** Each sample agent's toy, as a computer of today sends it (spec 44): the chief the crowned star. */
const SHAPES: Record<string, BotShape> = {
  Lead: "star",
  Redatora: "drop",
  Designer: "flower",
  Caixa: "hexagon",
};
const CROWN = { hat: "crown", glasses: "none", headphones: false } as const;
const bot = (
  botId: string,
  name: string,
  crew: string,
  color: string,
  state: "idle" | "busy" | "offline",
  text: string,
  kind: "reply" | "owner" | "tool",
  ago: number,
) => ({
  botId,
  name,
  crew,
  // As a computer of today sends them: the crew's id, the chief and the
  // order the agents were made (spec 15.1).
  crewId: `crw_${crew}`,
  chief: name === "Lead",
  shape: SHAPES[name] ?? ("square" as const),
  ...(name === "Lead" && { wear: CROWN }),
  createdAt: Number(botId.replace("bot_", "")),
  color,
  state,
  lastReplyAt: now - ago,
  last: { kind, text, tool: null, at: now - ago },
});

const phone = new FakePhone({
  load: () => ({ bot_1: now, bot_2: now, bot_3: now, bot_4: now, bot_5: now }),
  save: () => {},
});
phone.receive({
  t: "chats",
  first: true,
  bots: [
    bot("bot_1", "Lead", "Agência", "#FF7A59", "busy", "ls -la src", "tool", 60_000),
    bot(
      "bot_2",
      "Redatora",
      "Agência",
      "#6C8EF5",
      "idle",
      "Texto do post pronto, quer revisar?",
      "reply",
      600_000,
    ),
    bot(
      "bot_3",
      "Designer",
      "Agência",
      "#4CC38A",
      "idle",
      "Troquei as cores do banner.",
      "reply",
      3_600_000,
    ),
    bot(
      "bot_4",
      "Caixa",
      "Financeiro",
      "#E5B83D",
      "idle",
      "Conciliação de outubro concluída.",
      "reply",
      7_200_000,
    ),
    bot(
      "bot_5",
      "Analista",
      "Financeiro",
      "#C77DFF",
      "offline",
      "Gere o relatório",
      "owner",
      86_400_000,
    ),
  ],
});
// The owner put Financeiro first on the computer.
phone.receive({ t: "crews.order", crewIds: ["crw_Financeiro", "crw_Agência"] });
// A reply the owner has not seen.
phone.set({ seen: { bot_1: now, bot_2: 0, bot_3: now, bot_4: now, bot_5: now } });
// The Home: shortcuts and the day so far (spec 28.15).
phone.receive({
  t: "home",
  shortcuts: [
    { routineId: "rtn_1", name: "Conciliar o mês", botId: "bot_4" },
    { routineId: "rtn_2", name: "Post da semana", botId: "bot_2" },
    { routineId: "rtn_3", name: "Revisar o site", botId: "bot_1" },
  ],
  today: {
    tasksDone: 6,
    tasksFailed: 1,
    botMessages: 14,
    requestsAnswered: 5,
    filesEdited: 9,
    lines: { added: 120, removed: 34 },
    busiest: { botId: "bot_1", name: "Lead", color: "#FF7A59", crew: "Agência", workMs: 5_400_000 },
  },
});
const run = phone.runShortcut;
phone.runShortcut = async (routineId: string) => {
  const sent = await run(routineId);
  const asked = phone.asked.filter((ask) => ask.t === "routine.run").at(-1);
  setTimeout(() => {
    if (asked?.t === "routine.run") {
      phone.receive({ t: "ran", clientId: asked.clientId, ok: true });
    }
  }, 800);
  return sent;
};
phone.set({
  approvals: [
    {
      approvalId: "apr_1",
      bot: { id: "bot_1", name: "Lead", color: "#FF7A59" },
      crew: "Agência",
      createdAt: now,
      toolName: "Bash",
      summary: "git status",
      text: "git status --short",
      cut: false,
      atComputer: false,
    },
  ],
});

const history = [
  { kind: "you", id: "i1", at: 1, text: "Prepare o post de lançamento", cut: false },
  { kind: "tool", id: "i2", at: 2, summary: "Read brief.md" },
  {
    kind: "reply",
    id: "i3",
    at: 3,
    text: "Pronto! Escrevi **três versões** do post:\n\n1. Direta\n2. Divertida\n3. Técnica\n\nQual você prefere?",
    cut: false,
  },
  { kind: "you", id: "i4", at: 4, text: "A divertida, e deixe mais curta", cut: false },
] as const;

const original = phone.openChat;
phone.openChat = async (botId: string) => {
  await original(botId);
  const req = phone.asked.filter((ask) => ask.t === "history").at(-1);
  if (req?.t === "history" && params.get("scene") === "welcome") {
    // The main assistant's first contact (spec 49.2).
    const welcome = {
      kind: "notice",
      id: "w1",
      at: 1,
      level: "info",
      code: "welcome",
      text: "",
    } as const;
    phone.receive({ t: "history", req: req.req, botId, items: [welcome], more: false, done: true });
    return;
  }
  if (req?.t === "history") {
    phone.receive({
      t: "history",
      req: req.req,
      botId,
      items: [...history],
      more: true,
      done: true,
    });
    phone.receive({
      t: "live",
      botId,
      text: "Aqui vai a versão curta:\n\nHoje o Botloft ganhou um…",
    });
  }
};

if (params.get("scene") === "main") {
  const { seedMain } = await import("./previewMain");
  seedMain(phone, "bot_2", now);
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<PhoneApp api={phone} />);
}

// ?scene=requests | chats | crew | chat | welcome | main shows that screen at once.
const scene = params.get("scene");
const click = (find: (el: HTMLElement) => boolean) =>
  [...document.querySelectorAll<HTMLElement>("button, [role=tab]")].find(find)?.click();
setTimeout(() => {
  const chat = scene === "chat" || scene === "welcome" || scene === "main";
  if (scene === "chats" || scene === "crew" || chat) {
    click(
      (el) => el.getAttribute("role") === "tab" && /Conversas|Chats/.test(el.textContent ?? ""),
    );
  }
  if (scene === "crew") {
    setTimeout(
      () =>
        click(
          (el) =>
            el.getAttribute("aria-pressed") === "false" && /Financeiro/.test(el.textContent ?? ""),
        ),
      50,
    );
  }
  if (chat) {
    setTimeout(
      () => click((el) => /Redatora/.test(el.textContent ?? "") && el.tagName === "BUTTON"),
      50,
    );
  }
}, 100);

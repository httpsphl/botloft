// The phone's page with a made-up computer (spec 28.7): what the preview
// shows and what scenes.test.tsx renders. Each scene opens its screen from
// the state, without clicking anything.

import type { BotShape, PhoneItem } from "../lib/protocol.gen";
import { mainOf } from "./convos";
import { FakePhone } from "./fake";
import { PAGE_CAPS } from "./hello";
import type { Start } from "./PhoneApp";
import { brief, chart, draft, seedFiles } from "./previewFiles";
import { seedHome } from "./previewHome";
import { seedMain } from "./previewMain";
import { seedRoutines } from "./previewRoutines";
import { hitAt, seedSearch } from "./previewSearch";
import { askCard, readLine, seedTurns, turnItems } from "./previewTurns";

/** The screens the preview opens at once, by `?scene=`. */
export const SCENES = [
  "home",
  "chats",
  "crew",
  "chat",
  "welcome",
  "main",
  "routines",
  "away",
] as const;
export type Scene = (typeof SCENES)[number];

export function sceneOf(name: string | null): Scene {
  return (SCENES as readonly string[]).includes(name ?? "") ? (name as Scene) : "home";
}

export async function previewPhone(
  scene: Scene,
  now = Date.now(),
): Promise<{ phone: FakePhone; start: Start }> {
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
  for (const [name, color] of [
    ["Financeiro", "#3FBF6F"],
    ["Agência", "#A48BFF"],
  ] as const) {
    const crew = { id: `crw_${name}`, name, color, logo: null, tone: null, background: null };
    phone.receive({ t: "crew.mark", crew });
  }
  // A reply the owner has not seen.
  phone.set({ seen: { bot_1: now, bot_2: 0, bot_3: now, bot_4: now, bot_5: now } });
  // The Home: shortcuts, the day so far and the plan (spec 28.15).
  seedHome(phone, now);
  seedSearch(phone, now);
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
        always: { toolName: "Bash", kind: "command", value: "git status" },
      },
      // One that waits for the computer, open here with the PIN (spec 28.5).
      {
        approvalId: "apr_2",
        bot: { id: "bot_2", name: "Redatora", color: "#6C8EF5" },
        crew: "Agência",
        createdAt: now,
        toolName: "mcp__botloft__desktop",
        summary: "Usar o Word",
        text: JSON.stringify({
          path: "Microsoft Word",
          level: "act",
          why: "Para formatar o post no modelo da agência.",
        }),
        cut: false,
        atComputer: true,
        withPin: true,
        once: true,
      },
    ],
    // This phone's PIN is on, and the computer lets it use it.
    computerApp: { version: "0.26.0", caps: [...PAGE_CAPS], powers: true },
  });

  const history: PhoneItem[] = [
    {
      kind: "you",
      id: "i1",
      at: 1,
      text: "Prepare o post de lançamento",
      cut: false,
      files: [brief.name],
      attachments: [brief],
    },
    readLine,
    {
      kind: "reply",
      id: "i3",
      at: 3,
      text: "Pronto! Escrevi **três versões** do post:\n\n1. Direta\n2. Divertida\n3. Técnica\n\nQual você prefere?",
      cut: false,
      reaction: "👍",
    },
    { kind: "files", id: "i3f", at: 3, files: [chart, draft] },
    ...turnItems,
    {
      kind: "you",
      id: "i4",
      at: 4,
      text: "A divertida, e deixe mais curta",
      cut: false,
      replyTo: { itemId: "i3", text: "Pronto! Escrevi três versões do post" },
    },
    askCard,
  ];
  await seedFiles(phone);

  // Redatora's conversations by subject (spec 40), under her name in the chat.
  const hour = 3_600_000;
  phone.convos.of.bot_2 = [
    { id: mainOf("bot_2"), botId: "bot_2", main: true, state: "busy", lastActivity: now - 60_000 },
    {
      id: "cnv_blog",
      botId: "bot_2",
      main: false,
      title: "Ideias para o blog",
      state: "sleeping",
      lastActivity: now - 3 * hour,
    },
  ];
  const blog: PhoneItem[] = [
    {
      kind: "you",
      id: "b1",
      at: now - 3 * hour,
      text: "Três ideias de post para dezembro?",
      cut: false,
    },
    {
      kind: "reply",
      id: "b2",
      at: now - 3 * hour,
      text: "1. O ano em números\n2. Bastidores de um release\n3. Dicas para o fim de ano",
      cut: false,
    },
  ];

  const original = phone.openChat;
  phone.openChat = async (botId: string, conversationId?: string, hit?: string) => {
    await original(botId, conversationId, hit);
    const req = phone.asked.filter((ask) => ask.t === "history").at(-1);
    if (req?.t === "history" && req.conversationId) {
      const at = { req: req.req, botId, conversationId: req.conversationId };
      const items = [...hitAt(phone, req.until), ...blog];
      phone.receive({ t: "history", ...at, items, more: false, done: true });
      return;
    }
    if (req?.t === "history" && scene === "welcome") {
      // The main assistant's first contact (spec 49.2).
      const welcome = {
        kind: "notice",
        id: "w1",
        at: 1,
        level: "info",
        code: "welcome",
        text: "",
      } as const;
      phone.receive({
        t: "history",
        req: req.req,
        botId,
        items: [welcome],
        more: false,
        done: true,
      });
      return;
    }
    if (req?.t === "history") {
      phone.receive({
        t: "history",
        req: req.req,
        botId,
        items: [...hitAt(phone, req.until), ...history],
        more: true,
        done: true,
      });
      phone.receive({
        t: "live",
        botId,
        text: "Aqui vai a versão curta:\n\nHoje o Botloft ganhou um…",
      });
      seedTurns(phone, botId);
    }
  };

  if (scene === "main") {
    seedMain(phone, "bot_2", now);
  }

  seedRoutines(phone, now);
  const start: Start =
    scene === "home"
      ? {}
      : scene === "routines" || scene === "away"
        ? { tab: "routines" }
        : { tab: "chats" };
  if (scene === "crew") {
    start.crew = "Financeiro";
  }
  if (scene === "chat" || scene === "welcome" || scene === "main") {
    await phone.openChat("bot_2");
  }
  // The computer is off: only what goes on in Claude's cloud (spec 54.8).
  if (scene === "away") {
    phone.sendable = false;
    phone.set({
      computer: "offline",
      computerApp: null,
      keptCloud: [
        {
          id: "rtn_4",
          name: "Resumo da manhã",
          url: "https://claude.ai/code/routines/trig_sample",
        },
      ],
    });
  }
  return { phone, start };
}

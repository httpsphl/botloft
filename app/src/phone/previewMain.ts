// The main assistant's screen in the phone's preview (spec 49.6):
// `?scene=main` opens it with made-up news and things followed, and the
// buttons answer as a computer would.

import type { Post, Tracker } from "../lib/protocol.gen";
import type { FakePhone } from "./fake";

export function seedMain(phone: FakePhone, botId: string, now: number): void {
  phone.receive({ t: "assistants.main", botId });
  const post = (id: string, change: Partial<Post>): Post => ({
    id,
    botId,
    title: "",
    text: "",
    icon: "spark",
    action: null,
    cardId: null,
    trackerId: null,
    source: "agent",
    liked: false,
    readAt: null,
    dismissedAt: null,
    createdAt: now,
    updatedAt: now,
    ...change,
  });
  const tracker = (id: string, change: Partial<Tracker>): Tracker => ({
    id,
    botId,
    routineId: `rtn_${id}`,
    title: "",
    kind: "watch",
    category: null,
    status: "",
    attention: false,
    state: "active",
    nextCheckAt: now + 3_600_000,
    checkedAt: now - 600_000,
    changedAt: null,
    createdAt: now - 86_400_000,
    updatedAt: now,
    archivedAt: null,
    ...change,
  });
  const posts = [
    post("pst_3", {
      title: "A cafeteira baixou de preço",
      text: "Está **R$ 80 mais barata** que na segunda. Quer que eu guarde o link?",
      icon: "money",
      action: { label: "Guardar o link", prompt: "Guarde o link da cafeteira para mim." },
      createdAt: now - 1_800_000,
    }),
    post("pst_2", {
      title: "Resumo da semana",
      text: "Três reuniões amanhã e o prazo do relatório na sexta.",
      icon: "calendar",
      createdAt: now - 7_200_000,
    }),
    post("pst_1", {
      title: "Encomenda de Porto",
      text: "Chegou a Lisboa.",
      icon: "eye",
      source: "tracker",
      trackerId: "trk_1",
      readAt: now - 3_600_000,
      createdAt: now - 10_800_000,
    }),
  ];
  const trackers = [
    tracker("trk_1", {
      title: "Encomenda de Porto",
      category: "Compras",
      status: "Em Lisboa, sai para entrega amanhã",
      attention: true,
      changedAt: now - 10_800_000,
    }),
    tracker("trk_2", {
      title: "Preço da cafeteira",
      category: "Compras",
      status: "R$ 1.240, R$ 80 abaixo de segunda",
      changedAt: now - 1_800_000,
    }),
    tracker("trk_3", {
      title: "Juntar para a viagem de julho",
      kind: "goal",
      status: "R$ 3.200 de R$ 5.000",
      state: "paused",
      nextCheckAt: null,
    }),
  ];
  const open = phone.openMain;
  phone.openMain = async (id: string) => {
    await open(id);
    phone.receive({ t: "main.trackers", botId: id, trackers });
    phone.receive({ t: "main.posts", botId: id, posts, more: false });
  };
  const updates = phone.trackerUpdates;
  phone.trackerUpdates = async (trackerId: string) => {
    await updates(trackerId);
    phone.receive({
      t: "main.updates",
      trackerId,
      updates: [
        {
          id: "tku_2",
          trackerId,
          at: now - 10_800_000,
          text: "Em Lisboa, sai para entrega amanhã",
          note: "Saiu de Porto hoje de manhã.",
          level: "change",
          runId: null,
        },
        {
          id: "tku_1",
          trackerId,
          at: now - 86_400_000,
          text: "Em Porto",
          note: null,
          level: "info",
          runId: null,
        },
      ],
    });
  };
}

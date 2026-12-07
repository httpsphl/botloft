// Shared setup for the News tests (not a test itself).

import type { ReactNode } from "react";
import { FakeBotloft } from "../../lib/fake";
import type { NewPost } from "../../lib/fakePosts";
import type { Post } from "../../lib/protocol.gen";
import { createAppStore } from "../../store/app";
import { ApiProvider, DaemonProvider } from "../../store/context";
import { StoreContext } from "../../store/storeContext";
import { syncStore } from "../../store/sync";

export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
export const wrapper =
  (fake: FakeBotloft) =>
  ({ children }: { children: ReactNode }) => <DaemonProvider api={fake}>{children}</DaemonProvider>;

/** The same store the test reads, kept in sync. */
export const sharing =
  (fake: FakeBotloft, store: ReturnType<typeof createAppStore>) =>
  ({ children }: { children: ReactNode }) => (
    <ApiProvider api={fake}>
      <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
    </ApiProvider>
  );

/** Ana is the main assistant; Leo is an agent of nobody's crew. */
export async function setup() {
  const fake = new FakeBotloft();
  const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
  const leo = await fake.call("bots.create", { name: "Leo", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: ana.id });
  const item = (title: string, more: Partial<NewPost> = {}): NewPost => ({
    botId: ana.id,
    title,
    text: `Text of ${title}`,
    ...more,
  });
  return { fake, ana, leo, item };
}

/** `count` items, the first the oldest, one second apart. */
export function many(fake: FakeBotloft, item: (title: string) => NewPost, count: number) {
  const start = fake.now - count * 1000;
  for (let i = 1; i <= count; i++) {
    fake.posts.add({ ...item(`item ${i}`), at: start + i * 1000 });
  }
}

export async function synced(fake: FakeBotloft) {
  const store = createAppStore(fake);
  syncStore(store, fake);
  await settle();
  return store;
}

export const titles = (posts: Post[]) => posts.map((post) => post.title);

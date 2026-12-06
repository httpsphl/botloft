// Loading the app store from the daemon and following its notifications.

import { forgetLegacyFolds, legacyFolds } from "../features/crews/collapsed";
import { forgetLegacyCrewOrder, legacyCrewOrder } from "../features/crews/crewOrder";
import { type BotloftApi, type ConnectionState, errorText } from "../lib/api";
import type { Delivery } from "../lib/protocol.gen";
import { onVisibility, windowHidden } from "../shell/visibility";
import { type AppStore, applyEvent } from "./app";
import { onlyMain } from "./assistants";
import { withConversations } from "./conversations";
import { readFeed } from "./feed";
import { forgotten } from "./posts";
import { questionsById } from "./questions";
import { withReply } from "./seen";
import { trackersById } from "./trackers";

/**
 * How often `system.status` is refreshed; it has no notification. Not while
 * the window is out of sight: it is read again when it comes back.
 */
const STATUS_POLL_MS = 15_000;

/** Keeps `store` in sync with the daemon until the returned function runs. */
export function syncStore(store: AppStore, api: BotloftApi): () => void {
  let poll: ReturnType<typeof setInterval> | undefined;
  let alive = true;

  const refreshStatus = () => {
    api.call("system.status").then(
      (system) => alive && store.setState({ system }),
      () => {},
    );
  };

  // Each part is applied as soon as it arrives: a notification that comes
  // later in the stream is newer than the list and must win.
  const load = () => {
    // What was held of the news may have changed while the connection was down.
    store.setState((state) => ({
      loaded: false,
      loadError: null,
      posts: forgotten(state.posts),
      feeds: {},
    }));
    const fail = (error: unknown) => alive && store.setState({ loadError: errorText(error) });
    refreshStatus();
    api.call("settings.get").then(
      (settings) => alive && store.setState({ settings }),
      // An older daemon has no settings: they stay unset.
      () => {},
    );
    // The crews' order is the daemon's (spec 15.1). The first app to find
    // it empty hands over the order this computer kept by itself before.
    api.call("crews.order").then(
      (order) => {
        if (!alive) {
          return;
        }
        const legacy = legacyCrewOrder();
        if (order.crewIds.length === 0 && legacy.length > 0) {
          store.getState().arrangeCrews(legacy);
        } else {
          store.setState({ crewOrder: order.crewIds });
        }
        forgetLegacyCrewOrder();
      },
      // An older daemon keeps no order: this computer's stays.
      () => {},
    );
    // So are the folded crews, the same way.
    api.call("crews.folds").then(
      (folds) => {
        if (!alive) {
          return;
        }
        const legacy = legacyFolds();
        if (folds.crewIds.length === 0 && legacy.length > 0) {
          store.getState().foldCrews(legacy);
        } else {
          store.setState({ foldedCrews: folds.crewIds });
        }
        forgetLegacyFolds();
      },
      // An older daemon keeps no folds: this computer's stay.
      () => {},
    );
    // Which assistant is the main one (spec 49.1).
    const main = api.call("assistants.main").then(
      (main) => {
        if (alive) {
          store.setState({ mainAssistantId: main.botId });
          if (main.botId) {
            readFeed(store, api, main.botId);
          }
        }
      },
      // An older daemon has none.
      () => {},
    );
    const crews = api.call("crews.list").then((list) => {
      if (alive) {
        store.setState({ crews: Object.fromEntries(list.map((crew) => [crew.id, crew])) });
      }
    });
    const bots = api.call("bots.list", {}).then((list) => {
      if (alive) {
        store.setState(({ replyAt }) => ({
          bots: Object.fromEntries(list.map((bot) => [bot.id, bot])),
          activity: Object.fromEntries(list.map((bot) => [bot.id, bot.lastActivity])),
          replyAt: list.reduce((at, bot) => withReply(at, bot.id, bot.lastReplyAt), replyAt),
        }));
      }
    });
    // Every agent's conversations, for the sidebar and its unread marks (spec 40.7).
    api.call("conversations.list", {}).then(
      (list) => {
        if (alive) {
          store.setState((state) => withConversations(state, list));
        }
      },
      () => {},
    );
    // Recent deliveries plus every dead one: the dead need the owner.
    Promise.all([api.call("deliveries.list", {}), api.call("deliveries.list", { state: "dead" })])
      .then(([recent, dead]) => {
        if (alive) {
          const byMessage: Record<string, Delivery> = {};
          for (const delivery of [...dead, ...recent]) {
            byMessage[delivery.messageId] = delivery;
          }
          store.setState({ deliveries: byMessage });
        }
      })
      .catch(() => {});
    api
      .call("routines.list", {})
      .then(
        (list) =>
          alive && store.setState({ routines: Object.fromEntries(list.map((r) => [r.id, r])) }),
      )
      .catch(() => {});
    api
      .call("trackers.list", {})
      .then((list) => alive && store.setState({ trackers: trackersById(list) }))
      // An older daemon follows nothing.
      .catch(() => {});
    api
      .call("browser.list")
      .then(
        (list) =>
          alive && store.setState({ browsers: Object.fromEntries(list.map((b) => [b.botId, b])) }),
      )
      .catch(() => {});
    api
      .call("questions.list", {})
      .then((list) => alive && store.setState({ questions: questionsById(list) }))
      // An older daemon has no questions.
      .catch(() => {});
    api
      .call("tasks.list", {})
      .then(
        (list) =>
          alive && store.setState({ tasks: Object.fromEntries(list.map((t) => [t.id, t])) }),
      )
      .catch(() => {});
    Promise.all([crews, bots, main]).then(() => {
      if (!alive) {
        return;
      }
      const state = store.getState();
      // The app opens on the home (spec 15.1); a crew that is gone sends the
      // owner back there, and what was open stays across a reconnection.
      if (state.selectedCrewId !== null && !state.crews[state.selectedCrewId]) {
        state.selectCrew(null);
      }
      // With nothing else of the owner's yet, it opens on the main
      // assistant, who is there from the start (spec 49.1).
      const first = state.loaded ? undefined : onlyMain(state);
      if (first && !state.page && !state.selectedCrewId && !state.selectedBotId) {
        state.selectBot(first.id);
      }
      store.setState({ loaded: true });
    }, fail);
  };

  const onConnection = (connection: ConnectionState) => {
    store.setState({ connection });
    clearInterval(poll);
    if (connection.kind === "open") {
      load();
      poll = setInterval(() => !windowHidden() && refreshStatus(), STATUS_POLL_MS);
    }
  };

  const unsubscribeEvents = api.subscribe((event) => {
    // The account's name is the owner's name on the rail (spec 47.6).
    if (event.name === "cloud.profile") {
      refreshStatus();
    }
    if (event.name === "assistants.mainChanged" && event.params.botId) {
      readFeed(store, api, event.params.botId);
    }
    const change = applyEvent(store.getState(), event);
    if (change) {
      store.setState(change);
    }
  });
  const unsubscribeConnection = api.onConnection(onConnection);
  onConnection(api.connection());
  const unsubscribeVisibility = onVisibility(() => {
    if (!windowHidden() && api.connection().kind === "open") {
      refreshStatus();
    }
  });

  return () => {
    alive = false;
    clearInterval(poll);
    unsubscribeEvents();
    unsubscribeConnection();
    unsubscribeVisibility();
  };
}

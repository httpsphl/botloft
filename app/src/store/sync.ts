// Loading the app store from the daemon and following its notifications.

import { forgetLegacyFolds, legacyFolds } from "../features/crews/collapsed";
import { forgetLegacyCrewOrder, legacyCrewOrder } from "../features/crews/crewOrder";
import { type BotloftApi, type ConnectionState, errorText } from "../lib/api";
import type { Delivery } from "../lib/protocol.gen";
import { isConnectionLost, isUnknownMethod } from "../lib/rpcErrors";
import { onVisibility, windowHidden } from "../shell/visibility";
import { type AppState, type AppStore, applyEvent } from "./app";
import { onlyMain } from "./assistants";
import { withConversations } from "./conversations";
import { readFeed } from "./feed";
import { forgotten } from "./posts";
import { questionsById } from "./questions";
import { withReply } from "./seen";
import { trackersById } from "./trackers";
import { holdWaitEnds } from "./waitEnds";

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
  // A part that is not the crews and agents: when its read fails, the owner
  // is told that what shows may be incomplete (spec 15.1). A Botloft that
  // does not have the part is not a failure, and a read cut by the lost
  // connection is not one yet: everything is read again when it reopens.
  const setMissed = (method: string, text: string | null) =>
    store.setState((state) => {
      if (text === null ? !(method in state.missed) : state.missed[method] === text) {
        return state;
      }
      const { [method]: _gone, ...rest } = state.missed;
      return { missed: text === null ? rest : { ...rest, [method]: text } };
    });
  const part = <T>(method: string, call: Promise<T>, apply: (value: T) => void) =>
    call.then(
      (value) => {
        if (alive) {
          apply(value);
          setMissed(method, null);
        }
      },
      (error: unknown) => {
        if (alive && !isConnectionLost(error)) {
          setMissed(method, isUnknownMethod(error) ? null : errorText(error));
        }
      },
    );

  // `again`: the owner asked to read once more; what is on screen stays,
  // the failure screen included until a read works. Settles when it is done.
  const load = (again = false): Promise<void> => {
    // Once the app is open, a failed read of the crews or agents only makes
    // what shows incomplete: it never trades the app for the failure screen.
    const keep = again && store.getState().loaded;
    // What was held of the news may have changed while the connection was down.
    if (!again) {
      store.setState((state) => ({
        loaded: false,
        missed: {},
        posts: forgotten(state.posts),
        feeds: {},
        loadError: null,
      }));
    }
    const fail = (error: unknown) =>
      alive && !isConnectionLost(error) && store.setState({ loadError: errorText(error) });
    const parts: Promise<void>[] = [];
    refreshStatus();
    // An older daemon has no settings: they stay unset.
    parts.push(
      part("settings.get", api.call("settings.get"), (settings) => store.setState({ settings })),
    );
    // An older daemon lists no models: the app shows the families it knows.
    parts.push(part("models.list", api.call("models.list"), store.getState().putModels));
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
    // An older daemon has none, and `knowsMain` stays false there.
    const main = part("assistants.main", api.call("assistants.main"), (main) => {
      store.setState({ mainAssistantId: main.botId, knowsMain: true });
      if (main.botId) {
        readFeed(store, api, main.botId);
      }
    });
    const essential = <T>(method: string, call: Promise<T>, apply: (value: T) => void) =>
      keep
        ? part(method, call, apply)
        : call.then((value) => {
            if (alive) {
              apply(value);
            }
          });
    const crews = essential("crews.list", api.call("crews.list"), (list) =>
      store.setState({ crews: Object.fromEntries(list.map((crew) => [crew.id, crew])) }),
    );
    const bots = essential("bots.list", api.call("bots.list", {}), (list) =>
      store.setState(({ replyAt }) => ({
        bots: Object.fromEntries(list.map((bot) => [bot.id, bot])),
        activity: Object.fromEntries(list.map((bot) => [bot.id, bot.lastActivity])),
        replyAt: list.reduce((at, bot) => withReply(at, bot.id, bot.lastReplyAt), replyAt),
      })),
    );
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
    parts.push(
      part(
        "deliveries.list",
        Promise.all([
          api.call("deliveries.list", {}),
          api.call("deliveries.list", { state: "dead" }),
        ]),
        ([recent, dead]) => {
          const byMessage: Record<string, Delivery> = {};
          for (const delivery of [...dead, ...recent]) {
            byMessage[delivery.messageId] = delivery;
          }
          store.setState({ deliveries: byMessage });
        },
      ),
    );
    parts.push(
      part("routines.list", api.call("routines.list", {}), (list) =>
        store.setState({ routines: Object.fromEntries(list.map((r) => [r.id, r])) }),
      ),
    );
    // An older daemon follows nothing.
    parts.push(
      part("trackers.list", api.call("trackers.list", {}), (list) =>
        store.setState({ trackers: trackersById(list) }),
      ),
    );
    api
      .call("browser.list")
      .then(
        (list) =>
          alive && store.setState({ browsers: Object.fromEntries(list.map((b) => [b.botId, b])) }),
      )
      .catch(() => {});
    // An older daemon has no questions.
    parts.push(
      part("questions.list", api.call("questions.list", {}), (list) =>
        store.setState({ questions: questionsById(list) }),
      ),
    );
    parts.push(
      part("tasks.list", api.call("tasks.list", {}), (list) =>
        store.setState({ tasks: Object.fromEntries(list.map((t) => [t.id, t])) }),
      ),
    );
    const done = Promise.all([crews, bots, main]).then(() => {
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
      store.setState({ loaded: true, loadError: null });
    }, fail);
    return Promise.all([done, ...parts]).then(() => {});
  };

  // In order, but for the end of a wait, which lands with what follows it.
  const waits = holdWaitEnds(
    () => store.getState(),
    (events) => {
      // Together, so nobody sees the state in between.
      let change: Partial<AppState> = {};
      for (const event of events) {
        change = { ...change, ...applyEvent({ ...store.getState(), ...change }, event) };
      }
      if (Object.keys(change).length > 0) {
        store.setState(change);
      }
    },
  );

  const onConnection = (connection: ConnectionState) => {
    store.setState({ connection });
    clearInterval(poll);
    if (connection.kind === "open") {
      // The reads bring everything as it is now: a held end is older.
      waits.drop();
      void load();
      poll = setInterval(() => !windowHidden() && refreshStatus(), STATUS_POLL_MS);
    }
  };

  // "Try again" runs the same reads, keeping what is on screen.
  store.setState({ reload: () => load(true) });
  const unsubscribeEvents = api.subscribe((event) => {
    // The account's name is the owner's name on the rail (spec 47.6).
    if (event.name === "cloud.profile") {
      refreshStatus();
    }
    if (event.name === "assistants.mainChanged" && event.params.botId) {
      readFeed(store, api, event.params.botId);
    }
    waits.take(event);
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
    waits.drop();
    unsubscribeConnection();
    unsubscribeVisibility();
  };
}

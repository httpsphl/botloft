// The server's side of notices (spec 28.8): its public key, and the
// address this phone's browser gave for pushes.

import {
  keepNotices,
  type NoticePlatform,
  type NoticeServer,
  type NoticeState,
  noticeState,
  turnOff,
  turnOn,
} from "./notices";

export function pushServer(origin: string, fetcher: typeof fetch, token: string): NoticeServer {
  const call = (method: string, path: string, body?: unknown) =>
    fetcher(`${origin}/v1/push/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return {
    key: async () => {
      const answer = await call("GET", "key");
      return answer.ok ? (((await answer.json()) as { key?: string }).key ?? null) : null;
    },
    subscribe: async (endpoint) => (await call("POST", "subscribe", { endpoint })).ok,
    unsubscribe: async () => {
      await call("DELETE", "subscribe");
    },
  };
}

/** This phone's notices; without the browser's push, it gives none. */
export function phoneNotices(platform: NoticePlatform | undefined, server: () => NoticeServer) {
  return {
    /** The server may have lost this phone's address for notices. */
    keep: async (): Promise<void> => {
      if (platform) {
        await keepNotices(platform, server()).catch(() => {});
      }
    },
    state: async (): Promise<NoticeState> =>
      platform ? noticeState(platform, server()).catch(() => "unsupported") : "unsupported",
    on: async (): Promise<NoticeState> =>
      platform ? turnOn(platform, server()).catch(() => "off") : "unsupported",
    off: async (): Promise<NoticeState> =>
      platform ? turnOff(platform, server()).catch(() => "off") : "unsupported",
  };
}

import { describe, expect, test } from "vitest";
import { FakeBotloft } from "../lib/fake";
import { RpcErrorCode } from "../lib/protocol.gen";
import { RpcError } from "../lib/rpc";
import { ClientErrorCode } from "../lib/rpcTypes";
import { createAppStore } from "./app";
import { syncStore } from "./sync";

/** Lets resolved calls apply. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function synced(fake: FakeBotloft) {
  const store = createAppStore(fake);
  const stop = syncStore(store, fake);
  await settle();
  return { store, stop };
}

const broken = () => new RpcError(RpcErrorCode.internalError, "disk full");

describe("the first read when a part of it fails (spec 15.1)", () => {
  test("a failed secondary read is recorded, and a later good read clears it", async () => {
    const fake = new FakeBotloft();
    fake.failNext("routines.list", broken());
    fake.failNext("questions.list", new RpcError(ClientErrorCode.timeout, "no answer"));
    const { store, stop } = await synced(fake);
    expect(store.getState().loaded).toBe(true);
    expect(store.getState().missed).toEqual({
      "routines.list": "disk full",
      "questions.list": "no answer",
    });

    store.getState().reload();
    await settle();
    expect(store.getState().missed).toEqual({});
    expect(store.getState().loaded).toBe(true);
    stop();
  });

  test("a Botloft that does not have the part is not a failure", async () => {
    const fake = new FakeBotloft();
    fake.failNext(
      "trackers.list",
      new RpcError(RpcErrorCode.methodNotFound, "unknown method trackers.list"),
    );
    const { store, stop } = await synced(fake);
    expect(store.getState().missed).toEqual({});
    stop();
  });

  test("the deliveries of both reads count as one part", async () => {
    const fake = new FakeBotloft();
    fake.failNext("deliveries.list", broken());
    const { store, stop } = await synced(fake);
    expect(Object.keys(store.getState().missed)).toEqual(["deliveries.list"]);
    stop();
  });

  test("a failed read of the crews can be read again, and the app loads", async () => {
    const fake = new FakeBotloft();
    fake.failNext("crews.list", broken());
    const { store, stop } = await synced(fake);
    expect(store.getState().loaded).toBe(false);
    expect(store.getState().loadError).toBe("disk full");

    store.getState().reload();
    await settle();
    expect(store.getState().loadError).toBeNull();
    expect(store.getState().loaded).toBe(true);
    stop();
  });

  test("trying again once loaded never trades the open app for the failure screen", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Ops");
    fake.failNext("routines.list", broken());
    const { store, stop } = await synced(fake);
    expect(store.getState().loaded).toBe(true);

    fake.failNext("crews.list", new RpcError(ClientErrorCode.timeout, "no answer"));
    await store.getState().reload();
    expect(store.getState().loadError).toBeNull();
    expect(store.getState().loaded).toBe(true);
    expect(Object.keys(store.getState().crews)).toHaveLength(1);
    expect(store.getState().missed).toEqual({ "crews.list": "no answer" });

    await store.getState().reload();
    expect(store.getState().missed).toEqual({});
    stop();
  });

  test("the failure screen stays while its try runs, and goes when it works", async () => {
    const fake = new FakeBotloft();
    fake.failNext("crews.list", broken());
    const { store, stop } = await synced(fake);
    expect(store.getState().loadError).toBe("disk full");

    const again = store.getState().reload();
    expect(store.getState().loadError).toBe("disk full");
    await again;
    expect(store.getState().loadError).toBeNull();
    expect(store.getState().loaded).toBe(true);
    stop();
  });

  test("a part cut by the lost connection is not missed: it is read again on reconnect", async () => {
    const fake = new FakeBotloft();
    fake.failNext("routines.list", new RpcError(ClientErrorCode.connectionLost, "lost"));
    fake.failNext("crews.list", new RpcError(ClientErrorCode.connectionLost, "lost"));
    const { store, stop } = await synced(fake);
    expect(store.getState().missed).toEqual({});
    expect(store.getState().loadError).toBeNull();
    stop();
  });
});

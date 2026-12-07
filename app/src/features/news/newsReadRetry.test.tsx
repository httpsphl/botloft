import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { setup, sharing, synced } from "./newsSetup";
import { usePosts, useUnreadCount } from "./selectors";
import { READ_RETRY_MS, useReadMarks } from "./useReadMarks";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const failure = () => new RpcError(RpcErrorCode.internalError, "no way");

/** An open News tab of Ana's: its read marks and the number on the tab. */
async function openTab(failures: number) {
  const { fake, ana, item } = await setup();
  fake.posts.add(item("One"));
  const store = await synced(fake);
  // Loaded first, with the read marks not yet on.
  const first = renderHook(() => usePosts(ana.id), { wrapper: sharing(fake, store) });
  await waitFor(() => expect(first.result.current.loaded).toBe(true));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  for (let i = 0; i < failures; i++) {
    fake.failNext("posts.read", failure());
  }
  const tab = renderHook(
    () => {
      useReadMarks(ana.id);
      return useUnreadCount(ana.id);
    },
    { wrapper: sharing(fake, store) },
  );
  const reads = () => fake.calls.filter((call) => call.method === "posts.read").length;
  return { fake, tab, reads };
}

describe("posts.read failing", () => {
  test("is tried once more a moment later, and the number goes to zero", async () => {
    const { tab, reads } = await openTab(1);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(reads()).toBe(1);
    expect(tab.result.current).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(READ_RETRY_MS));
    expect(reads()).toBe(2);
    expect(tab.result.current).toBe(0);
  });

  test("is not tried again once the tab closed", async () => {
    const first = await openTab(1);
    await act(() => vi.advanceTimersByTimeAsync(0));
    first.tab.unmount();
    await act(() => vi.advanceTimersByTimeAsync(READ_RETRY_MS * 3));
    expect(first.reads()).toBe(1);
  });
});

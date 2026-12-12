import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ApiProvider } from "../store/context";
import type { BotloftApi, ConnectionState } from "./api";
import { FakeBotloft } from "./fake";
import { RpcErrorCode } from "./protocol.gen";
import { RpcError } from "./rpc";
import { noneOn } from "./rpcErrors";
import { ClientErrorCode } from "./rpcTypes";
import { useRead } from "./useRead";

afterEach(cleanup);

/** A read the test answers by hand, one promise per call. */
function reads<T>() {
  const pending: { resolve(value: T): void; reject(error: unknown): void }[] = [];
  const read = vi.fn(
    () =>
      new Promise<T>((resolve, reject) => {
        pending.push({ resolve, reject });
      }),
  );
  return { read, pending };
}

function wrapper(api: BotloftApi) {
  return ({ children }: { children: ReactNode }) => <ApiProvider api={api}>{children}</ApiProvider>;
}

const broken = () => new RpcError(RpcErrorCode.internalError, "disk full");
const unknown = () => new RpcError(RpcErrorCode.methodNotFound, "unknown method x.list");
const open: ConnectionState = { kind: "open", daemonVersion: "0.1.0" };

describe("useRead", () => {
  test("is null until the first answer, then holds it", async () => {
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, []), { wrapper: wrapper(new FakeBotloft()) });
    expect(result.current.value).toBeNull();
    expect(result.current.error).toBeNull();
    await act(async () => pending[0]?.resolve(["a"]));
    expect(result.current.value).toEqual(["a"]);
    expect(result.current.error).toBeNull();
  });

  test("a failure with nothing yet is an error, not an empty value", async () => {
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, [], { none: noneOn([]) }), {
      wrapper: wrapper(new FakeBotloft()),
    });
    const error = broken();
    await act(async () => pending[0]?.reject(error));
    expect(result.current.value).toBeNull();
    expect(result.current.error).toBe(error);
  });

  test("a timeout is an error too", async () => {
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, [], { none: noneOn([]) }), {
      wrapper: wrapper(new FakeBotloft()),
    });
    await act(async () => pending[0]?.reject(new RpcError(ClientErrorCode.timeout, "no answer")));
    expect(result.current.value).toBeNull();
    expect(result.current.error).not.toBeNull();
  });

  test("a read cut by the lost connection is still reading: it reads again when it opens", async () => {
    const fake = new FakeBotloft();
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, []), { wrapper: wrapper(fake) });
    await act(async () => pending[0]?.resolve(["a"]));
    const failed = broken();
    act(() => {
      void result.current.retry();
    });
    await act(async () => pending[1]?.reject(failed));
    act(() => {
      void result.current.retry();
    });
    act(() => fake.setConnection({ kind: "waiting", retryAt: 0 }));
    await act(async () => pending[2]?.reject(new RpcError(ClientErrorCode.connectionLost, "lost")));
    // Neither the value nor the last failure changes: the read is not over.
    expect(result.current.value).toEqual(["a"]);
    expect(result.current.error).toBe(failed);
    act(() => fake.setConnection(open));
    await act(async () => pending[3]?.resolve(["a", "b"]));
    expect(result.current.value).toEqual(["a", "b"]);
    expect(result.current.error).toBeNull();
  });

  test("an expected refusal gives the value of none, with no error", async () => {
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, [], { none: noneOn([]) }), {
      wrapper: wrapper(new FakeBotloft()),
    });
    await act(async () => pending[0]?.reject(unknown()));
    expect(result.current.value).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  test("a failure keeps the value there was, and says so", async () => {
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, [], { none: noneOn([]) }), {
      wrapper: wrapper(new FakeBotloft()),
    });
    await act(async () => pending[0]?.resolve(["a"]));
    act(() => {
      void result.current.retry();
    });
    // Even a refusal that would mean "none" does not wipe what is shown.
    await act(async () => pending[1]?.reject(unknown()));
    expect(result.current.value).toEqual(["a"]);
    expect(result.current.error).not.toBeNull();
  });

  test("retry keeps the error until a read works, and settles with its read", async () => {
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, []), { wrapper: wrapper(new FakeBotloft()) });
    const first = broken();
    await act(async () => pending[0]?.reject(first));
    let settled = false;
    let again: Promise<void> = Promise.resolve();
    act(() => {
      again = result.current.retry();
    });
    void again.then(() => {
      settled = true;
    });
    expect(read).toHaveBeenCalledTimes(2);
    // Still the failure on screen while the new read runs.
    expect(result.current.error).toBe(first);
    await act(async () => {});
    expect(settled).toBe(false);

    // Failing once more only replaces it; the promise settles, never rejects.
    const second = broken();
    await act(async () => {
      pending[1]?.reject(second);
      await again;
    });
    expect(settled).toBe(true);
    expect(result.current.error).toBe(second);

    act(() => {
      again = result.current.retry();
    });
    await act(async () => {
      pending[2]?.resolve(["b"]);
      await again;
    });
    expect(result.current.value).toEqual(["b"]);
    expect(result.current.error).toBeNull();
  });

  test("set patches the value and clears an error", async () => {
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, []), { wrapper: wrapper(new FakeBotloft()) });
    await act(async () => pending[0]?.reject(broken()));
    act(() => result.current.set(["from an event"]));
    expect(result.current.value).toEqual(["from an event"]);
    expect(result.current.error).toBeNull();
    act(() => result.current.set((current) => [...(current ?? []), "more"]));
    expect(result.current.value).toEqual(["from an event", "more"]);
  });

  test("an answer overtaken by a newer read is dropped", async () => {
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, []), { wrapper: wrapper(new FakeBotloft()) });
    act(() => {
      void result.current.retry();
    });
    await act(async () => pending[1]?.resolve(["new"]));
    await act(async () => pending[0]?.resolve(["old"]));
    expect(result.current.value).toEqual(["new"]);
    await act(async () => pending[0]?.reject(broken()));
    expect(result.current.error).toBeNull();
  });

  test("other deps start over from nothing", async () => {
    const { read, pending } = reads<string[]>();
    const { result, rerender } = renderHook(({ id }) => useRead(read, [id]), {
      wrapper: wrapper(new FakeBotloft()),
      initialProps: { id: "a" },
    });
    await act(async () => pending[0]?.resolve(["of a"]));
    rerender({ id: "b" });
    expect(result.current.value).toBeNull();
    rerender({ id: "c" });
    // The answer for "b" comes after "c" was asked: it does not belong.
    await act(async () => pending[1]?.resolve(["of b"]));
    expect(result.current.value).toBeNull();
    await act(async () => pending[2]?.resolve(["of c"]));
    expect(result.current.value).toEqual(["of c"]);
  });

  test("reads again by itself when the connection comes back, keeping the value meanwhile", async () => {
    const fake = new FakeBotloft();
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, []), { wrapper: wrapper(fake) });
    await act(async () => pending[0]?.resolve(["a"]));
    act(() => fake.setConnection({ kind: "waiting", retryAt: 0 }));
    expect(read).toHaveBeenCalledTimes(1);
    act(() => fake.setConnection(open));
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current.value).toEqual(["a"]);
    await act(async () => pending[1]?.resolve(["a", "b"]));
    expect(result.current.value).toEqual(["a", "b"]);
  });

  test("a failed first read comes back with the connection", async () => {
    const fake = new FakeBotloft();
    const { read, pending } = reads<string[]>();
    const { result } = renderHook(() => useRead(read, []), { wrapper: wrapper(fake) });
    await act(async () => pending[0]?.reject(broken()));
    expect(result.current.error).not.toBeNull();
    act(() => fake.setConnection(open));
    expect(result.current.error).not.toBeNull();
    await act(async () => pending[1]?.resolve(["back"]));
    expect(result.current.value).toEqual(["back"]);
    expect(result.current.error).toBeNull();
  });

  test("nothing changes after it is gone", async () => {
    const fake = new FakeBotloft();
    const { read, pending } = reads<string[]>();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useRead(read, []), { wrapper: wrapper(fake) });
    unmount();
    await act(async () => pending[0]?.resolve(["late"]));
    act(() => fake.setConnection(open));
    await act(() => result.current.retry());
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.current.value).toBeNull();
    await waitFor(() => expect(errors).not.toHaveBeenCalled());
    errors.mockRestore();
  });
});

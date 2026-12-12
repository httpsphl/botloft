import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { DaemonProvider } from "../../store/context";
import { broken, unknownMethod } from "../../test/loads";
import { useDesktopGrants } from "./useDesktopGrants";

afterEach(cleanup);

function scoutOf() {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DaemonProvider api={fake}>{children}</DaemonProvider>
  );
  return { fake, scout, wrapper };
}

describe("an agent's desktop grants when they cannot be read (spec 15.3)", () => {
  test("a failure is no grants at all, not zero grants, and retry reads them", async () => {
    const { fake, scout, wrapper } = scoutOf();
    fake.desktop.grant(scout.id, "C:\\Apps\\notes.exe", "Notes");
    fake.failNext("desktop.grants", broken());
    const { result } = renderHook(() => useDesktopGrants(scout.id), { wrapper });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.value).toBeNull();
    await act(() => result.current.retry());
    expect(result.current.value).toHaveLength(1);
    expect(result.current.error).toBeNull();
  });

  test("a Botloft without Desktop Use, or an agent just removed, has none", async () => {
    for (const refusal of [
      unknownMethod("desktop.grants"),
      new RpcError(RpcErrorCode.notFound, "bot gone"),
    ]) {
      const { fake, scout, wrapper } = scoutOf();
      fake.failNext("desktop.grants", refusal);
      const { result, unmount } = renderHook(() => useDesktopGrants(scout.id), { wrapper });
      await waitFor(() => expect(result.current.value).toEqual([]));
      expect(result.current.error).toBeNull();
      unmount();
    }
  });
});

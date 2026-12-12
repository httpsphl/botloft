// A part of the app on its own against FakeBotloft, for the reads that
// fail (spec 15.3): a failure shows the alert with "Try again", and a
// Botloft without the method shows the plain empty state.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect } from "vitest";
import type { FakeBotloft } from "../lib/fake";
import { FakeHost } from "../lib/fakeHost";
import { RpcErrorCode } from "../lib/protocol.gen";
import type { Method } from "../lib/rpc";
import { RpcError } from "../lib/rpc";
import { DaemonProvider, HostProvider } from "../store/context";

export function renderPart(fake: FakeBotloft, part: ReactNode) {
  return render(
    <HostProvider host={new FakeHost()}>
      <DaemonProvider api={fake}>{part}</DaemonProvider>
    </HostProvider>,
  );
}

/** A failure on the other end that is not "there is none". */
export const broken = () => new RpcError(RpcErrorCode.internalError, "disk full");

/** What a Botloft from before the method answers. */
export const unknownMethod = (method: Method) =>
  new RpcError(RpcErrorCode.methodNotFound, `unknown method ${method}`);

/**
 * With `method` failing once, `part` shows the alert titled `title`, the raw
 * text only under Details; "Try again" reads again and the alert goes.
 */
export async function failsThenRetries(
  fake: FakeBotloft,
  method: Method,
  part: ReactNode,
  title: string,
) {
  fake.failNext(method, broken());
  renderPart(fake, part);
  const alert = await screen.findByRole("alert");
  expect(within(alert).getByText(title)).toBeDefined();
  expect(alert.querySelector("details")?.textContent).toContain("disk full");
  const reads = () => fake.calls.filter((call) => call.method === method).length;
  const before = reads();
  fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(reads()).toBeGreaterThan(before);
}

/** With `method` unknown to the other end, `part` shows `empty` and no alert. */
export async function unknownIsEmpty(
  fake: FakeBotloft,
  method: Method,
  part: ReactNode,
  empty: string | RegExp,
) {
  fake.failNext(method, unknownMethod(method));
  renderPart(fake, part);
  expect(await screen.findByText(empty)).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
}

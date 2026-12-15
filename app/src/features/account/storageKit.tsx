// Shared by the tests of Settings > Disk space.

import { render, screen } from "@testing-library/react";
import { FakeBotloft } from "../../lib/fake";
import { FakeHost } from "../../lib/fakeHost";
import { DaemonProvider, HostProvider } from "../../store/context";
import { StorageSettings } from "./StorageSettings";

export const MB = 1024 * 1024;
export const GB = 1024 * MB;

export function show(fake = new FakeBotloft(), host = new FakeHost()) {
  render(
    <HostProvider host={host}>
      <DaemonProvider api={fake}>
        <StorageSettings goToHistory={() => {}} />
      </DaemonProvider>
    </HostProvider>,
  );
  return { fake, host };
}

export const parts = () => screen.findByRole("list", { name: "What takes room" });
export const cleans = (fake: FakeBotloft) =>
  fake.calls.filter((call) => call.method === "storage.clean");

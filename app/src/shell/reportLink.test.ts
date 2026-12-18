import { afterEach, describe, expect, test, vi } from "vitest";
import { TUNNEL_RETRY_MS } from "../features/onboarding/toServer";
import { failureReason } from "../features/support/send";
import { ClientErrorCode, RpcError } from "../lib/api";
import type { Client } from "../lib/client";
import { FakeBotloft } from "../lib/fake";
import { FakeHost, running } from "../lib/fakeHost";
import { failFakeSupport, fakeSupportSent } from "../lib/fakeSupport";
import { LINK_WAIT_MS, reportLink } from "./reportLink";
import { type ServerProfile, server } from "./server";

afterEach(() => {
  server.clear();
  vi.useRealTimers();
});

function setup() {
  const host = new FakeHost();
  const fake = new FakeBotloft();
  const opened: { port: number; token: string }[] = [];
  const connect = (port: number, token: string): Client => {
    opened.push({ port, token });
    return fake as Client;
  };
  return { host, fake, opened, connect };
}

describe("the connection opened only for a report", () => {
  test("connects, calls once and closes", async () => {
    const { host, fake, opened, connect } = setup();
    host.status = running({ port: 45799 });
    const close = vi.spyOn(fake, "close");
    await reportLink(host, connect)("I clicked it", "Botloft 0.27.0");
    expect(opened.map((each) => each.port)).toEqual([45799]);
    expect(fakeSupportSent(fake)).toEqual([
      { kind: "problem", text: "I clicked it", details: "Botloft 0.27.0" },
    ]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("the service's own reason reaches the box, and the connection still closes", async () => {
    const { host, fake, connect } = setup();
    failFakeSupport(fake, "rate_limited");
    const close = vi.spyOn(fake, "close");
    const sent = reportLink(host, connect)("", "details");
    await expect(sent).rejects.toBeInstanceOf(RpcError);
    expect(failureReason(await sent.catch((error: unknown) => error))).toBe("rate_limited");
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("a service that is not running is not started for a report", async () => {
    const { host, opened, connect } = setup();
    host.status = { state: "stopped", port: 45710, home: "C:\\data" };
    const sent = reportLink(host, connect)("", "details");
    await expect(sent).rejects.toMatchObject({ code: ClientErrorCode.connectionLost });
    expect(host.installs).toEqual([]);
    expect(opened).toEqual([]);
  });

  test("a service the app cannot reach gives the failure the box words as unreachable", async () => {
    const { host, connect } = setup();
    host.status = { state: "foreign", port: 45710 };
    const error = await reportLink(host, connect)("", "details").catch((e: unknown) => e);
    expect(failureReason(error)).toBe("unreachable");
  });

  test("gives up after about 15 seconds without a connection", async () => {
    vi.useFakeTimers();
    const { host, fake } = setup();
    // A client that never opens.
    vi.spyOn(fake, "connection").mockReturnValue({ kind: "connecting" });
    const close = vi.spyOn(fake, "close");
    const sent = reportLink(host, () => fake as Client)("", "details");
    const outcome = sent.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(LINK_WAIT_MS - 1);
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(failureReason(await outcome)).toBe("unreachable");
    expect(close).toHaveBeenCalledTimes(1);
    expect(fakeSupportSent(fake)).toEqual([]);
  });

  test("an outdated service is not updated for a report", async () => {
    const { host, fake, opened, connect } = setup();
    host.status = running({ version: "0.0.9", outdated: true });
    const error = await reportLink(host, connect)("", "details").catch((e: unknown) => e);
    expect(failureReason(error)).toBe("unreachable");
    expect(host.installs).toEqual([]);
    expect(opened).toEqual([]);
    expect(fakeSupportSent(fake)).toEqual([]);
  });
});

describe("a report while the app is pointed at a server", () => {
  const ssh = {
    user: "botloft-tunnel",
    host: "203.0.113.10",
    port: 22,
    hostKey: "ssh-ed25519 AAAAhost",
    key: "-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----\n",
  };
  /** A server whose tunnel the owner opens. */
  const manual: ServerProfile = {
    name: "vps-1",
    port: 45710,
    tunnel: 45720,
    token: "device-token",
  };
  const vps: ServerProfile = { ...manual, ssh };

  test("goes through the tunnel the owner opened, and starts nothing here", async () => {
    vi.useFakeTimers();
    const { host, fake, opened, connect } = setup();
    server.set(manual);
    const close = vi.spyOn(fake, "close");
    await reportLink(host, connect)("on the server", "details");
    expect(opened).toEqual([{ port: 45720, token: "device-token" }]);
    expect(fakeSupportSent(fake)).toHaveLength(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(host.tunnel.opened).toEqual([]);
    expect(host.installs).toEqual([]);
  });

  test("goes through the app's own tunnel, and leaves that tunnel open", async () => {
    vi.useFakeTimers();
    const { host, fake, opened, connect } = setup();
    host.tunnel.port = 50123;
    server.set(vps);
    await reportLink(host, connect)("", "details");
    expect(opened).toEqual([{ port: 50123, token: "device-token" }]);
    expect(fakeSupportSent(fake)).toHaveLength(1);
    expect(host.tunnel.closed).toBe(0);
    // Closed, the report's link reaches for nothing more, even when the connection drops.
    fake.setConnection({ kind: "waiting", retryAt: 0 });
    await vi.advanceTimersByTimeAsync(TUNNEL_RETRY_MS * 3);
    expect(host.tunnel.opened).toHaveLength(1);
    expect(host.tunnel.closed).toBe(0);
    expect(host.installs).toEqual([]);
  });

  test("a server that does not answer is unreachable at once, and not tried again", async () => {
    vi.useFakeTimers();
    const { host, fake, opened, connect } = setup();
    host.tunnel.failure =
      "unreachable: ssh: connect to host 203.0.113.10 port 22: Connection timed out";
    server.set(vps);
    const error = await reportLink(host, connect)("", "details").catch((e: unknown) => e);
    expect(failureReason(error)).toBe("unreachable");
    host.tunnel.failure = null;
    await vi.advanceTimersByTimeAsync(TUNNEL_RETRY_MS * 3);
    expect(host.tunnel.opened).toHaveLength(1);
    expect(host.tunnel.closed).toBe(0);
    expect(opened).toEqual([]);
    expect(fakeSupportSent(fake)).toEqual([]);
    expect(host.installs).toEqual([]);
  });

  test("a tunnel the owner opened that nothing answers on is unreachable at once", async () => {
    vi.useFakeTimers();
    const { host, fake, connect } = setup();
    vi.spyOn(fake, "connection").mockReturnValue({ kind: "waiting", retryAt: 0 });
    server.set(manual);
    const outcome = reportLink(host, connect)("", "details").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    expect(failureReason(await outcome)).toBe("unreachable");
    expect(fakeSupportSent(fake)).toEqual([]);
    expect(host.installs).toEqual([]);
  });
});

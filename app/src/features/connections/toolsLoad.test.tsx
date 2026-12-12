import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { type McpSaveParams, RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import {
  broken,
  failsThenRetries,
  renderPart,
  unknownIsEmpty,
  unknownMethod,
} from "../../test/loads";
import { ToolsPage } from "./ToolsPage";

afterEach(cleanup);

const NONE_YET = /^No tools yet/;

const ownTool = (name: string): McpSaveParams => ({
  serverId: null,
  name,
  kind: "stdio",
  url: null,
  command: "npx",
  args: [],
  headers: {},
  env: {},
  description: "",
});

describe("Settings > Tools when a list cannot be read (spec 15.3)", () => {
  test("the owner's own tools: says so instead of 'No tools yet', and tries again", async () => {
    const fake = new FakeBotloft();
    await failsThenRetries(
      fake,
      "mcp.servers",
      <ToolsPage />,
      "Could not load the connected tools",
    );
    expect(await screen.findByText(NONE_YET)).toBeDefined();
  });

  test("claude.ai's tools: says so instead of looking for ever, and tries again", async () => {
    const fake = new FakeBotloft();
    await failsThenRetries(
      fake,
      "connectors.list",
      <ToolsPage />,
      "Could not load the tools of your claude.ai account",
    );
    expect(await screen.findByText(NONE_YET)).toBeDefined();
  });

  test("claude.ai's tools failing leaves the owner's own tools in place", async () => {
    const fake = new FakeBotloft();
    await fake.call("mcp.save", ownTool("search"));
    fake.failNext("connectors.list", broken());
    renderPart(fake, <ToolsPage />);
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("Could not load the tools of your claude.ai account"),
    ).toBeDefined();
    const list = await screen.findByRole("list", { name: "Yours" });
    expect(within(list).getByText("search")).toBeDefined();
  });

  test("without Claude Code there are no claude.ai tools, and nothing failed", async () => {
    const fake = new FakeBotloft();
    fake.failNext(
      "connectors.list",
      new RpcError(RpcErrorCode.conflict, "Claude Code was not found"),
    );
    renderPart(fake, <ToolsPage />);
    expect(await screen.findByText(NONE_YET)).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("a Botloft without either list shows the plain empty state", async () => {
    const fake = new FakeBotloft();
    fake.failNext("connectors.list", unknownMethod("connectors.list"));
    await unknownIsEmpty(fake, "mcp.servers", <ToolsPage />, NONE_YET);
  });

  test("while it reads, it says it is looking, with no alert", async () => {
    renderPart(new FakeBotloft(), <ToolsPage />);
    expect(screen.getByText(/^Looking for the tools/)).toBeDefined();
    expect(await screen.findByText(NONE_YET)).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { failsThenRetries, renderPart, unknownIsEmpty } from "../../test/loads";
import { GiveAppDialog } from "./GiveAppDialog";
import { PermissionsSettings } from "./PermissionsSettings";

afterEach(cleanup);

const DESKTOP_NONE = /^No agent can see apps on your computer/;
const NO_APPS = /^No app that can be given is open/;

describe("Settings > Permissions when the list cannot be read (spec 15.3)", () => {
  test("says so instead of 'nothing allowed', and tries again", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    await failsThenRetries(
      fake,
      "permissions.list",
      <PermissionsSettings />,
      "Could not load the permissions",
    );
    expect(await screen.findByText(DESKTOP_NONE)).toBeDefined();
  });

  test("a Botloft without the list shows the plain empty state", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    await unknownIsEmpty(fake, "permissions.list", <PermissionsSettings />, DESKTOP_NONE);
  });
});

describe("giving an app when the open apps cannot be read (spec 15.3)", () => {
  function setUp() {
    const fake = new FakeBotloft();
    const scout = fake.addBot(fake.addCrew("Ops").id, "Scout");
    const dialog = <GiveAppDialog agents={[scout]} chosen={scout.id} onClose={() => {}} />;
    return { fake, dialog };
  }

  test("says so, and Try again reads them", async () => {
    const { fake, dialog } = setUp();
    fake.desktop.apps = [{ path: "C:\\Apps\\notes.exe", name: "Notes" }];
    await failsThenRetries(fake, "desktop.apps", dialog, "Could not load the open apps");
    expect(await screen.findByText("Notes")).toBeDefined();
  });

  test("a Botloft without Desktop Use shows that no app is open", async () => {
    const { fake, dialog } = setUp();
    await unknownIsEmpty(fake, "desktop.apps", dialog, NO_APPS);
  });

  test("a server, with no screen, shows that no app is open", async () => {
    const { fake, dialog } = setUp();
    fake.failNext("desktop.apps", new RpcError(RpcErrorCode.onAServer, "Desktop Use"));
    renderPart(fake, dialog);
    expect(await screen.findByText(NO_APPS)).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

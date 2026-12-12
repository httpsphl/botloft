import { cleanup } from "@testing-library/react";
import { afterEach, describe, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { failsThenRetries, unknownIsEmpty } from "../../test/loads";
import { DeviceList } from "./DeviceList";

afterEach(cleanup);

describe("the devices when they cannot be read (spec 15.3)", () => {
  test("a failed first read says so, and Try again reads the list", async () => {
    await failsThenRetries(
      new FakeBotloft(),
      "devices.list",
      <DeviceList always />,
      "Could not load the devices",
    );
  });

  test("a Botloft without the call has no device", async () => {
    await unknownIsEmpty(
      new FakeBotloft(),
      "devices.list",
      <DeviceList always />,
      "No other device has a key.",
    );
  });
});

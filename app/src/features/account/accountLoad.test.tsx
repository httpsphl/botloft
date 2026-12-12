// The account's reads that fail (spec 15.3): the first read of the status,
// the automatic copies, the phones and the instructions say so and offer
// "Try again"; a Botloft that does not know the method shows the plain state.

import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import {
  broken,
  failsThenRetries,
  renderPart,
  unknownIsEmpty,
  unknownMethod,
} from "../../test/loads";
import { CloudAccount } from "./CloudAccount";
import { CloudSync } from "./CloudSync";
import { InstructionsSettings } from "./InstructionsSettings";
import { MobilePhones } from "./MobilePhones";

afterEach(cleanup);

/** A Botloft whose quick answer is missing, so the server's one is all there is. */
function withoutQuick() {
  const fake = new FakeBotloft();
  fake.failNext("cloud.status_quick", unknownMethod("cloud.status_quick"));
  return fake;
}

describe("the account when it cannot be read", () => {
  test("a failed first read says so, and Try again reads the account", async () => {
    await failsThenRetries(
      withoutQuick(),
      "cloud.status",
      <CloudAccount />,
      "Could not load your account",
    );
  });

  test("a Botloft without the call has no cloud, and says it plainly", async () => {
    await unknownIsEmpty(
      withoutQuick(),
      "cloud.status",
      <CloudAccount />,
      "Cloud copies are not set up in this Botloft yet.",
    );
  });

  test("this computer's answer is enough while the server's one failed", async () => {
    const fake = new FakeBotloft();
    fake.failNext("cloud.status", broken());
    renderPart(fake, <CloudAccount />);
    await waitFor(() =>
      expect(fake.calls.filter((call) => call.method === "cloud.status")).toHaveLength(1),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the automatic copies when they cannot be read", () => {
  test("a failed read says so, and Try again reads them", async () => {
    await failsThenRetries(
      new FakeBotloft(),
      "autobackup.status",
      <CloudSync onSent={() => {}} />,
      "Could not load the automatic copies",
    );
  });

  test("a Botloft without the call shows no copy yet", async () => {
    await unknownIsEmpty(
      new FakeBotloft(),
      "autobackup.status",
      <CloudSync onSent={() => {}} />,
      "No copy sent yet.",
    );
  });
});

describe("the phones when they cannot be read", () => {
  test("a failed read says so, and Try again reads them", async () => {
    await failsThenRetries(
      new FakeBotloft(),
      "mobile.status",
      <MobilePhones />,
      "Could not load the phones",
    );
    expect(await screen.findByText("No phone connected yet.")).toBeDefined();
  });

  test("a Botloft without the call has no phone", async () => {
    await unknownIsEmpty(
      new FakeBotloft(),
      "mobile.status",
      <MobilePhones />,
      "No phone connected yet.",
    );
  });
});

describe("the instructions for all when they cannot be read", () => {
  test("a failed read says so, offers Try again and no way to save over the real ones", async () => {
    const fake = new FakeBotloft();
    fake.ownerInstructions = "Answer me in English.";
    fake.failNext("instructions.get", broken());
    renderPart(fake, <InstructionsSettings />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not load the instructions");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    const field = await screen.findByRole("textbox", { name: "What every agent follows" });
    expect((field as HTMLTextAreaElement).value).toBe("Answer me in English.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("a Botloft without the call shows an empty editor", async () => {
    const fake = new FakeBotloft();
    fake.failNext("instructions.get", unknownMethod("instructions.get"));
    renderPart(fake, <InstructionsSettings />);
    expect(await screen.findByRole("textbox", { name: "What every agent follows" })).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

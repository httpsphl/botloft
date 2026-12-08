import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { PhoneApp } from "./PhoneApp";
import { previewPhone, type SCENES, sceneOf } from "./previewScenes";

afterEach(cleanup);

async function show(scene: (typeof SCENES)[number]) {
  const { phone, start } = await previewPhone(scene, Date.now());
  render(<PhoneApp api={phone} start={start} />);
  return phone;
}

describe("the preview's scenes", () => {
  test("an unknown scene is the Home", () => {
    expect(sceneOf(null)).toBe("home");
    expect(sceneOf("nope")).toBe("home");
    expect(sceneOf("crew")).toBe("crew");
  });

  test("the Home shows what waits", async () => {
    await show("home");
    expect(screen.getByRole("tab", { name: /Home/, selected: true })).toBeTruthy();
    expect(screen.getByText("git status")).toBeTruthy();
  });

  test("the chats open on their tab", async () => {
    await show("chats");
    expect(screen.getByRole("tab", { name: /Chats/, selected: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Redatora/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Caixa/ })).toBeTruthy();
  });

  test("a crew's scene shows only that crew", async () => {
    await show("crew");
    const chips = screen.getByRole("group", { name: "Crews" });
    expect(
      within(chips)
        .getByRole("button", { name: /^Financeiro/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: /^Caixa/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Redatora/ })).toBeNull();
  });

  test("a chat opens with its history and the reply being written", async () => {
    await show("chat");
    expect(screen.getByText("A divertida, e deixe mais curta")).toBeTruthy();
    expect(screen.getByText(/Aqui vai a versão curta/)).toBeTruthy();
  });

  test("the welcome and the main assistant's screen open", async () => {
    const phone = await show("welcome");
    expect(phone.getState().convo?.items.map((item) => item.kind)).toEqual(["notice"]);
    cleanup();
    await show("main");
    expect(screen.getByRole("tablist", { name: "Redatora's pages" })).toBeTruthy();
  });

  test("the routines open on their tab", async () => {
    await show("routines");
    expect(screen.getByRole("tab", { name: /Routines/, selected: true })).toBeTruthy();
    const lead = await screen.findByRole("region", { name: "Lead's routines" });
    expect(within(lead).getByText("Resumo da manhã")).toBeTruthy();
  });
});

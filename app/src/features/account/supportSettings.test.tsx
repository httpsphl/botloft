import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { failFakeSupport, fakeSupportSent } from "../../lib/fakeSupport";
import type { Method } from "../../lib/rpc";
import { resetPrefs } from "../../shell/prefs";
import { renderApp } from "../../test/app";
import { clearProblems } from "../../ui/problems";

beforeEach(() => {
  clearProblems();
});
afterEach(() => {
  cleanup();
  resetPrefs();
  vi.restoreAllMocks();
});

async function openSupport(fake = new FakeBotloft()) {
  renderApp(fake);
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  const page = screen.getByRole("region", { name: "Settings" });
  fireEvent.click(within(page).getByRole("tab", { name: "Support" }));
  return { fake, page };
}

describe("Settings, Support", () => {
  test("is in the account group, right before About", async () => {
    renderApp();
    fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    const page = screen.getByRole("region", { name: "Settings" });
    const tabs = within(page)
      .getAllByRole("tab")
      .map((tab) => tab.textContent);
    expect(tabs.slice(-2)).toEqual(["Support", "About"]);
  });

  test("is found by the words people look for", async () => {
    renderApp();
    fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    const page = screen.getByRole("region", { name: "Settings" });
    const box = within(page).getByRole("searchbox", { name: "Search settings" });
    for (const word of ["help", "contact", "feedback"]) {
      fireEvent.change(box, { target: { value: word } });
      const results = within(page).getByRole("list", { name: "Search settings" });
      expect(results.textContent).toContain("In Support");
    }
    fireEvent.click(
      within(within(page).getByRole("list", { name: "Search settings" })).getAllByRole(
        "button",
      )[0] as HTMLElement,
    );
    expect(within(page).getByRole("tab", { name: "Support" }).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  test("shows where the answer arrives, and needs a message before it sends", async () => {
    const { fake, page } = await openSupport();
    expect(
      await within(page).findByText(
        "If there is an answer, it arrives by e-mail, at ana@exemplo.com.",
      ),
    ).toBeDefined();
    // Said once: the intro does not repeat it.
    expect(within(page).getAllByText(/arrives by e-mail/)).toHaveLength(1);
    const send = within(page).getByRole("button", { name: "Send" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    const field = within(page).getByLabelText(/Your message/);
    fireEvent.change(field, { target: { value: "   " } });
    expect(send.disabled).toBe(true);
    expect(fakeSupportSent(fake)).toEqual([]);
  });

  test("says the answer goes to the account's address when the e-mail is not known", async () => {
    const fake = new FakeBotloft();
    const call = fake.call.bind(fake) as (method: Method, params?: unknown) => Promise<unknown>;
    const noEmail = { url: "https://cloud.example", signedIn: true, pending: false, google: true };
    // An answer with no e-mail in it, as from a Botloft that does not know it yet.
    vi.spyOn(fake, "call").mockImplementation(((method: Method, params?: unknown) =>
      method === "cloud.status" || method === "cloud.status_quick"
        ? Promise.resolve(noEmail)
        : call(method, params)) as FakeBotloft["call"]);
    const { page } = await openSupport(fake);
    expect(
      await within(page).findByText(
        "If there is an answer, it arrives by e-mail, at your account's address.",
      ),
    ).toBeDefined();
    expect(within(page).getAllByText(/arrives by e-mail/)).toHaveLength(1);
  });

  test("sends a message with the technical details, with only the versions when nothing broke", async () => {
    const { fake, page } = await openSupport();
    const checkbox = within(page).getByRole("checkbox", {
      name: "Include technical details",
    }) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    // The page it is written from is the part of Settings, not an agent or a crew.
    const shown = within(page).getByText("What goes along").closest("details")?.textContent ?? "";
    expect(shown).toContain("settings/support");
    expect(shown).toContain("Problems: none");
    fireEvent.change(within(page).getByLabelText(/Your message/), {
      target: { value: "How do I move an agent?" },
    });
    fireEvent.click(within(page).getByRole("button", { name: "Send" }));
    expect(await within(page).findByText(/Sent\. If there is an answer/)).toBeDefined();
    const [sent] = fakeSupportSent(fake);
    expect(sent).toMatchObject({ kind: "message", text: "How do I move an agent?" });
    expect(sent?.details).toContain("settings/support");
  });

  test("unchecking the details sends the message alone", async () => {
    const { fake, page } = await openSupport();
    fireEvent.click(within(page).getByRole("checkbox", { name: "Include technical details" }));
    fireEvent.change(within(page).getByLabelText(/Your message/), { target: { value: "Hello" } });
    fireEvent.click(within(page).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(fakeSupportSent(fake)).toHaveLength(1));
    expect(fakeSupportSent(fake)[0]).toMatchObject({ kind: "message", text: "Hello", details: "" });
  });

  test("a failure says why and keeps the message", async () => {
    const fake = new FakeBotloft();
    failFakeSupport(fake, "offline");
    const { page } = await openSupport(fake);
    const field = within(page).getByLabelText(/Your message/) as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Keep me" } });
    fireEvent.click(within(page).getByRole("button", { name: "Send" }));
    expect(await within(page).findByText(/Could not reach your account's server/)).toBeDefined();
    expect(field.value).toBe("Keep me");
  });
});

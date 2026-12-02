import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, renderApp } from "../../test/app";

afterEach(cleanup);

/** A crew "Site" made with its chief, a Writer, and the chief's daily summary. */
async function site({ autoMode = false } = {}) {
  const fake = new FakeBotloft();
  const crew = await fake.call("crews.create", {
    name: "Site",
    lead: { name: "Chief", role: "Leads the crew", instructions: "Build the site" },
    ...(autoMode && { autoMode: true }),
  });
  const chiefId = crew.leadBotId as string;
  const writer = fake.addBot(crew.id, "Writer");
  const summary = await fake.call("routines.create", {
    botId: chiefId,
    name: "Daily summary",
    prompt: "Use crew_activity and write me a short summary of the day.",
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "18:00" },
    timezone: "UTC",
  });
  renderApp(fake);
  await crewOpened("Site");
  return { fake, crew, chiefId, writer, summary };
}

const lead = (fake: FakeBotloft, crewId: string) => fake.crews.get(crewId)?.leadBotId;

/** Opens the chief's chat and picks `item` in its menu. */
async function fromChiefMenu(item: string) {
  openBot("Chief");
  await screen.findByRole("heading", { level: 1, name: "Chief" });
  fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
}

/** Chooses the option shown as `label` in the dialog's Chief field. */
function chooseChief(dialog: HTMLElement, label: string) {
  const field = within(dialog).getByLabelText("Chief");
  const option = within(field).getByRole("option", { name: label }) as HTMLOptionElement;
  fireEvent.change(field, { target: { value: option.value } });
}

const asked = () => screen.getByRole("dialog", { name: "Site will be left without a chief" });

describe("a crew without a chief", () => {
  test("stopping the chief says what the crew loses, then leaves it without one", async () => {
    const { fake, crew, summary } = await site({ autoMode: true });
    await fromChiefMenu("Stop being chief");
    const dialog = asked();
    expect(dialog.textContent).toContain("Nobody plans or hands out the work");
    expect(dialog.textContent).toContain(
      "only you hear of it, in its chat and in the notifications",
    );
    expect(dialog.textContent).toContain("No agent suggests new agents");
    expect(dialog.textContent).toContain("The daily summary stops");
    expect(dialog.textContent).toContain("Automatic mode stays on");
    expect(lead(fake, crew.id)).not.toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Leave without a chief" }));
    await waitFor(() => expect(lead(fake, crew.id)).toBeNull());
    // The summary waits, off, for the next chief.
    expect(fake.routines.routines.get(summary.id)?.enabled).toBe(false);
  });

  test("deleting the chief asks once more", async () => {
    const { fake, crew, chiefId } = await site();
    await fromChiefMenu("Delete agent");
    const first = screen.getByRole("dialog", { name: "Delete Chief?" });
    expect(first.textContent).toContain("Site will be left without a chief.");
    fireEvent.click(within(first).getByRole("button", { name: "Delete agent" }));

    const dialog = await screen.findByRole("dialog", { name: "Site will be left without a chief" });
    // Without automatic mode, nothing is said about it.
    expect(dialog.textContent).not.toContain("Automatic mode");
    expect(fake.bots.has(chiefId)).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete anyway" }));
    await waitFor(() => expect(fake.bots.has(chiefId)).toBe(false));
    expect(lead(fake, crew.id)).toBeNull();
  });

  test("archiving the chief asks once more, and cancelling keeps it", async () => {
    const { fake, chiefId } = await site();
    await fromChiefMenu("Archive agent");
    const first = screen.getByRole("dialog", { name: "Archive Chief?" });
    fireEvent.click(within(first).getByRole("button", { name: "Archive agent" }));

    const dialog = await screen.findByRole("dialog", { name: "Site will be left without a chief" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fake.bots.get(chiefId)?.archivedAt).toBeNull();
  });

  test("the crew's menu gives it a new agent as chief", async () => {
    const { fake, crew, chiefId } = await site();
    fireEvent.click(screen.getByRole("button", { name: "More crew actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Chief…" }));
    const dialog = screen.getByRole("dialog", { name: "Crew chief" });
    chooseChief(dialog, "A new agent as chief…");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    const form = await screen.findByRole("dialog", { name: "New chief" });
    expect((within(form).getByLabelText("Name") as HTMLInputElement).value).toBe("Chief");
    expect(form.textContent).toContain("Chief stops being the chief and stays in the crew.");
    // It looks like a chief already: the star in the crown.
    expect(form.textContent).toContain("As the crew's chief, it wears the crown.");
    fireEvent.change(within(form).getByLabelText("Name"), { target: { value: "Boss" } });
    fireEvent.change(within(form).getByLabelText("Instructions"), {
      target: { value: "Keep the bakery's site up" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Create agent" }));

    await waitFor(() => expect(lead(fake, crew.id)).not.toBe(chiefId));
    const made = fake.calls.find(
      (call) => call.method === "bots.create" && (call.params as { lead?: boolean }).lead,
    );
    expect(made?.params).toMatchObject({ crewId: crew.id, name: "Boss", lead: true });
    expect(fake.bots.get(lead(fake, crew.id) as string)?.name).toBe("Boss");
  });

  test("the crew's edit dialog moves the chief, and asks before leaving none", async () => {
    const { fake, crew, writer } = await site();
    const editCrew = () => {
      fireEvent.click(screen.getByRole("button", { name: "More crew actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Edit crew" }));
      return screen.getByRole("dialog", { name: "Edit crew" });
    };
    let dialog = editCrew();
    chooseChief(dialog, "Writer");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(lead(fake, crew.id)).toBe(writer.id));

    dialog = editCrew();
    chooseChief(dialog, "No chief");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    fireEvent.click(within(asked()).getByRole("button", { name: "Leave without a chief" }));
    await waitFor(() => expect(lead(fake, crew.id)).toBeNull());
  });
});

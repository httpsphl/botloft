import { describe, expect, test } from "vitest";
import { asksYesOrNo, replyChoices } from "./writtenChoices";

describe("the choices written in a reply", () => {
  test("a numbered list before the question", () => {
    expect(
      replyChoices(
        "There are 30 logs.\n\n1. **Delete** the old ones\n2. Move them to `archive/`\n3. Leave them\n\nWhich one do you prefer?",
      ),
    ).toEqual(["Delete the old ones", "Move them to archive/", "Leave them"]);
  });

  test("the question can come before, and letters count too", () => {
    expect(replyChoices("Qual você prefere?\n\na) Informal\nb) Formal")).toEqual([
      "Informal",
      "Formal",
    ]);
  });

  test("a question right above the list can name the thing", () => {
    expect(replyChoices("Which tone do you want for the posts?\n\n1. Formal\n2. Informal")).toEqual(
      ["Formal", "Informal"],
    );
    expect(replyChoices("O que faço com os logs?\n1. Apagar\n2. Guardar")).toEqual([
      "Apagar",
      "Guardar",
    ]);
    // Below it, the same question may be about something else.
    expect(replyChoices("1. node\n2. pnpm\n\nQual versão do Python você usa?")).toEqual([]);
    // What was done is never an answer.
    expect(replyChoices("1. Fiz a arte\n2. Escrevi o texto\n\nQual você prefere?")).toEqual([]);
  });

  test("however the agent marks them", () => {
    const both = ["Keep them", "Delete them"];
    expect(replyChoices("- A) Keep them\n- B) Delete them\n\nA ou B?")).toEqual(both);
    expect(replyChoices("**1.** Keep them\n**2.** Delete them\n\n1 or 2?")).toEqual(both);
    expect(
      replyChoices("**Opção A:** Keep them\n\n**Opção B:** Delete them\n\nQual delas?"),
    ).toEqual(both);
  });

  test("a list that asks no choice gives none", () => {
    // What was done, then a question about something else.
    expect(
      replyChoices("1. Fiz a arte\n2. Fiz o texto\n\nQuer que eu publique, ou prefere revisar?"),
    ).toEqual([]);
    for (const question of [
      "Qual é o e-mail da cliente?",
      "Qual é o e-mail destes clientes?",
      "Which email do you want me to send it to?",
      "Is everything done?",
      "¿Cuál es el correo de la clienta?",
    ]) {
      expect(replyChoices(`1. Fiz a arte\n2. Fiz o texto\n\n${question}`)).toEqual([]);
    }
    // Steps, then an unrelated offer.
    expect(replyChoices("1. Open the page\n2. Click Save\n\nAll good?")).toEqual([]);
    expect(replyChoices("What I did:\n1. Read it\n2. Wrote it")).toEqual([]);
    // Questions, not answers.
    expect(
      replyChoices("Which of these can you tell me?\n1. What is the date?\n2. Who comes?"),
    ).toEqual([]);
    // One item, too many, the same twice.
    expect(replyChoices("Which one?\n1. This")).toEqual([]);
    expect(
      replyChoices(`Which one?\n${[1, 2, 3, 4, 5, 6].map((n) => `${n}. x${n}`).join("\n")}`),
    ).toEqual([]);
    expect(replyChoices("Which one?\n1. This\n2. This")).toEqual([]);
  });

  test("only the last list, never one inside code", () => {
    expect(
      replyChoices(
        "1. Read it\n2. Wrote it\n\nWhich option?\n\n1. Keep\n   it as it is\n2. Change it",
      ),
    ).toEqual(["Keep it as it is", "Change it"]);
    expect(replyChoices("Which option?\n```\n1. a\n2. b\n```")).toEqual([]);
  });
});

test("two ways inside the question itself", () => {
  expect(
    replyChoices(
      "Achei o Marcos. Antes de escrever, você prefere que eu trate o Marcos por **senhor** (formal) ou por **você** (informal)?",
    ),
  ).toEqual(["senhor", "você"]);
  expect(replyChoices('Do I call him **"sir"** or **"you"**?')).toEqual(["sir", "you"]);
  expect(replyChoices('Do I call him "sir" or "you"?')).toEqual(["sir", "you"]);
  // Nothing marked, or marks that are not the two ways.
  expect(replyChoices("Do I publish it or wait?")).toEqual([]);
  expect(replyChoices("Is **Marcos** in **Ops**, or somewhere else?")).toEqual([]);
  expect(replyChoices("Is **Marcos** in **Ops** or **Sales**?")).toEqual([]);
  // "o" is "the" in Portuguese, "or" in Spanish.
  expect(replyChoices("Devo mandar o **post** e o **banner** agora ou depois?")).toEqual([]);
  expect(replyChoices("¿Lo trato de **usted** o de **tú**?")).toEqual(["usted", "tú"]);
  expect(replyChoices("Uso **azul**, **verde** ou **cinza**?")).toEqual(["azul", "verde", "cinza"]);
});

test("a question that a yes or a no answers", () => {
  expect(asksYesOrNo("The post is ready.\n\nShould I publish it now?")).toBe(true);
  expect(asksYesOrNo("Está pronto. **Posso publicar?**")).toBe(true);
  expect(asksYesOrNo("Listo. ¿Quieres que lo publique?")).toBe(true);
  expect(asksYesOrNo("Quer que eu publique, ou prefere revisar?")).toBe(false);
  expect(asksYesOrNo("Posso publicar o post agora?")).toBe(true);
  expect(asksYesOrNo("Devo enviar o e-mail para o cliente?")).toBe(true);
  expect(asksYesOrNo("¿Quieres publicarlo hoy o mañana?")).toBe(false);
  expect(asksYesOrNo("Should I tell the crew?")).toBe(true);
  expect(asksYesOrNo("Quer que eu avise quando terminar?")).toBe(true);
  expect(asksYesOrNo("Quer que eu veja qual é mais barato?")).toBe(true);
  // It asks for words, politely.
  expect(asksYesOrNo("Quer me dizer o nome da cliente?")).toBe(false);
  expect(asksYesOrNo("Quieres decirme el nombre?")).toBe(false);
  expect(asksYesOrNo("Can you tell me the client's e-mail?")).toBe(false);
  expect(asksYesOrNo("Posso saber o nome da cliente?")).toBe(false);
  expect(asksYesOrNo("¿Puedo saber el nombre?")).toBe(false);
  expect(asksYesOrNo("Qual é a data?")).toBe(false);
  expect(asksYesOrNo("Se quiser, posso publicar.")).toBe(false);
});

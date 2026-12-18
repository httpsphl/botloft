import { describe, expect, test } from "vitest";
import { areSteps, asksToPick, asksYesNo } from "./askedChoice";

describe("what a question asks for", () => {
  test.each([
    "Qual você prefere?",
    "Qual você quer?",
    "Qual delas?",
    "Qual das opções?",
    "Qual das duas você quer que eu siga?",
    "Qual é a melhor?",
    "Qual vai ser?",
    "O que você prefere?",
    "Como prefere seguir?",
    "Qual versão você prefere?",
    "Antes de continuar, qual você prefere?",
    "Pode me dizer qual delas você prefere?",
    "Opção 1 ou 2?",
    "A, B ou C?",
    "Which one?",
    "Which of these do you prefer?",
    "Which one should I use?",
    "Which approach do you prefer?",
    "What do you prefer?",
    "Which sounds better?",
    "1 or 2?",
    "¿Cuál quieres?",
    "¿Cuál de las dos opciones prefieres?",
    "¿Qué camino prefieres?",
    "¿Cómo prefieres seguir?",
    "¿A o B?",
  ])("to pick from the list: %s", (question) => {
    expect(asksToPick(question)).toBe(true);
    expect(asksYesNo(question)).toBe(false);
  });

  test.each([
    "Qual versão do Python você usa?",
    "Qual caminho da pasta de destino?",
    "Qual opção de pagamento seu cliente usa?",
    "Qual é o e-mail destes clientes?",
    "Quais dos testes falharam aí?",
    "Você tem 1 ou 2 contas?",
    "Quantas contas você tem, 1 ou 2?",
    "Está tudo certo com A o B?",
    "Which one of the repos should I push to?",
    "Which of the tests failed for you?",
    "Which way do you want me to name it?",
    "Which email do you want me to use?",
    "Do you have 2, 3 or more accounts?",
    "Should I deploy to staging or A, B?",
    "Is everything done?",
    "¿Cuál versión de Python usas?",
    "¿Cuál es el correo de la clienta?",
  ])("something that is not in the list: %s", (question) => {
    expect(asksToPick(question)).toBe(false);
  });

  test.each([
    "Posso publicar o post agora?",
    "Devo enviar o e-mail para o cliente?",
    "Quer que eu avise quando terminar?",
    "Quer que eu veja qual é mais barato?",
    "Should I tell the crew?",
    "May I proceed?",
    "Can I go ahead and delete it?",
    "¿Quieres que lo publique?",
    "Quieres que lo publique?",
  ])("a yes or a no: %s", (question) => {
    expect(asksYesNo(question)).toBe(true);
    expect(asksToPick(question)).toBe(false);
  });

  test.each([
    "Posso saber o nome da cliente?",
    "Posso te perguntar o nome do projeto?",
    "Gostaria de saber o nome?",
    "Quer me dizer o nome da cliente?",
    "Can you tell me the client's e-mail?",
    "Can you share the address?",
    "Can I have the file?",
    "¿Puedo saber el nombre?",
    "Quieres decirme el nombre?",
    "¿Quieres publicarlo hoy o mañana?",
    "Quieres que use el archivo nuevo o el otro?",
    "Quer que eu publique, ou prefere revisar?",
  ])("words, or one way or the other: %s", (question) => {
    expect(asksYesNo(question)).toBe(false);
  });
});

test("what is already done is not a way to go", () => {
  expect(areSteps(["Fiz a arte", "Escrevi o texto", "Publiquei"])).toBe(true);
  expect(areSteps(["Fixed the login", "Wrote the tests"])).toBe(true);
  expect(areSteps(["Borré los archivos", "Escribí el texto"])).toBe(true);
  expect(areSteps(["Keep them", "Delete them"])).toBe(false);
  expect(areSteps(["Informal", "Formal"])).toBe(false);
  expect(areSteps(["Red", "Blue"])).toBe(false);
});

test("a very long question takes no time", () => {
  const long = `${"a, 1 ou ".repeat(4000)}qual delas${" x".repeat(8000)}?`;
  const start = performance.now();
  asksToPick(long);
  asksYesNo(long);
  expect(performance.now() - start).toBeLessThan(500);
});

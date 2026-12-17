// What the question at the end of a reply asks for, in the app's three
// languages: to pick from the list above it, a yes or a no, or words. A
// wrong button is worse than none, so a question counts only when all of it
// is known: "which version do you prefer?", not "which version of Python do
// you use?".

/** Lowercase, without accents: `\b` and the words below need only a-z. */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .trim();
}

const END = String.raw`\s*(?:\?|$)`;
/** "Which one", with no name of a thing after it, then who picks. */
const PICKS = [
  String.raw`(?:qual|quais)(?: (?:del[ae]s|dest[ae]s|dess[ae]s|d[ao]s (?:dois|duas|tres|quatro|cinco|opcoes|alternativas)))?(?: (?:opcao|opcoes|alternativa))?(?:${END}| (?:(?:voce|tu) )?(?:prefere|quer|deseja|escolhe|acha melhor)\b| (?:seguimos|sigo|fica|vai ser|seria melhor|e (?:a |o )?melhor|(?:e )?a sua preferencia)\b)`,
  String.raw`(?:(?:o )?que|como)(?: (?:opcao|caminho))?(?: voce)? prefere\b`,
  String.raw`qual (?:versao|caminho|jeito|estilo|tom)(?: voce)? prefere\b`,
  String.raw`which(?: ones?| of (?:these|them|the (?:two|three|four|five|options)))?(?: options?)?(?:${END}| (?:do|would) you (?:prefer|want|like|choose|pick)\b| should (?:i|we) (?:use|choose|pick|go|do|follow)\b| (?:is|sounds|works) (?:best|better)\b)`,
  String.raw`(?:what|which (?:approach|way|version|path|style|tone)|how) (?:do|would) you prefer\b`,
  String.raw`(?:cual|cuales)(?: de (?:ell[ao]s|est[ao]s|es[ao]s|l[ao]s (?:dos|tres|cuatro|cinco|opciones)(?: opciones)?))?(?: (?:opcion|opciones|alternativa))?(?:${END}| (?:prefieres?|quieres?|eliges|deseas|te gusta mas|sigo|(?:es|seria) (?:la |el )?mejor)\b)`,
  String.raw`(?:que|como)(?: (?:opcion|camino))? prefieres?\b`,
  String.raw`(?:escolha|escolhe|choose|pick|elige|elija|escoge)(?: entre)? (?:um|uma|one|un|una)\b`,
].map((pick) => new RegExp(String.raw`(?:^|[\s,;:(¿])${pick}`));

/** The marks of the list, as the end of the question: "1 or 2?", "A, B ou C?". */
const MARKS =
  /(?:^|[\s,;:(¿])(?:[ao] |the |op[çc][ãa]o |option )?([1-5A-E])(?:, ?[1-5A-E])*,? (?:ou|or|o) (?:[ao] |the )?([1-5A-E])\s*\?/;
/** "How many accounts, 1 or 2?" asks for a number. */
const COUNTS = /\b(?:quant[ao]s?|how many|how much|cuant[ao]s?)\b/;

/** Words only Spanish has, for when it comes without its "¿". */
const SPANISH =
  /¿|\b(?:quieres?|prefieres?|deseas|puedo|debo|confirmas|autorizas|el|los|las|una)\b/;

/** The start of a question a yes or a no answers. */
const YES_NO =
  /^(?:quer|deseja|gostaria|posso|podemos|devo|confirma|autoriza|tudo bem|shall|should|(?:can|may|could) (?:i|we)|do you want|would you like|want me|is it ok|quieres|deseas|puedo|debo|confirmas|autorizas)\b/;
/** "May I know ...", "Do you want to tell me ...": polite, but it asks for words. */
const ASKS_WORDS =
  /^(?:posso|podemos|puedo|(?:can|may|could) (?:i|we)|gostaria de) (?:saber|know|have|get|ask|perguntar|te perguntar|preguntar|preguntarte)\b|^\w+ (?:qual|quais|cual|cuales)\b|\b(?:tell (?:me|us)|me (?:diz|dizer|falar|passar|informar|contar|dices|pasas)|(?:decir|pasar|contar)me)\b/;

/**
 * Whether `words`, part of `question`, offer another way ("... or ...").
 * "o" is "or" in Spanish and "the" in Portuguese.
 */
export function offersAnother(words: string, question: string): boolean {
  return /\s(?:ou|or)\s/i.test(words) || (SPANISH.test(plain(question)) && /\s[ou]\s/i.test(words));
}

/** Whether `question` asks to pick one of a list, and nothing else. */
export function asksToPick(question: string): boolean {
  const asked = plain(question);
  const opener = asked.replace(/^[^a-z0-9]+/, "");
  if (YES_NO.test(opener)) {
    return false;
  }
  const marks = MARKS.test(question) && !COUNTS.test(asked) && offersAnother(question, question);
  return marks || PICKS.some((pick) => pick.test(asked));
}

/** Whether `question`, with a list right under it, asks for one of it. */
export function asksWhich(question: string): boolean {
  return /^(?:qual|quais|(?:o )?que|como|which|what|how|cual|cuales)\b/.test(
    plain(question).replace(/^[^a-z0-9]+/, ""),
  );
}

/** Whether a yes or a no answers `question`. */
export function asksYesNo(question: string): boolean {
  const opener = plain(question).replace(/^[^a-z0-9]+/, "");
  return YES_NO.test(opener) && !ASKS_WORDS.test(opener) && !offersAnother(question, question);
}

/** First words of what is already done: "Criei", "Wrote", "Fixed", "Hice". */
const DONE =
  /^(?:\p{L}+ei|fiz|li|vi|\p{L}{2,}(?:evi|eti|edi|ui|igi|ibi)|\p{L}{2,}ed|did|read|wrote|made|sent|ran|built|set|put|found|got|took|went|kept|hice|\p{L}{2,}[éí])$/iu;

/** Whether `items` are the steps it took, not ways to go. */
export function areSteps(items: string[]): boolean {
  return items.every((item) => DONE.test(/^\p{L}+/u.exec(item)?.[0] ?? ""));
}

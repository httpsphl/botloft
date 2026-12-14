// Búsqueda en los chats (spec 8.8).

import type { Messages } from "../en";

export const search: Messages["search"] = {
  label: "Buscar",
  open: "Buscar o ir a un agente, equipo o ajuste (Ctrl+K)",
  field: "Buscar en los chats",
  placeholder: "Busca palabras en tus chats",
  scope: "Dónde buscar",
  allCrews: "Todos los equipos",
  jumpTo: "Ir a",
  jumpCrew: "Equipo",
  jumpLabel: (name: string, where: string) => (where ? `${name}, ${where}` : name),
  jumpCount: (n: number) => (n === 0 ? "Ningún lugar" : n === 1 ? "1 lugar" : `${n} lugares`),
  hintJump:
    "Escribe el nombre de un agente, de un equipo o de una parte de la Configuración para ir allí. Usa las flechas para elegir y Enter para abrir.",
  hint: "Encuentra palabras en lo que tú, otros agentes y Botloft escribieron a tus agentes, en lo que respondieron y en sus preguntas.",
  tooShort: "Escribe al menos 2 letras",
  results: "Resultados",
  nothing: (query: string) => `No se encontró nada para “${query}”`,
  more: "Mostrar más",
  failed: "No se pudo buscar",
  searching: "Buscando…",
  inCrew: (crew: string) => `en ${crew}`,
  you: "Tú",
  botloft: "Botloft",
  goneBot: "Un agente que ya no está en el equipo",
  openHere: (bot: string) => `Abrir el chat con ${bot} en este punto`,
};

// Los lugares de la barra que reúnen lo que también está en otras pantallas
// (spec 15.1): Crear, la agencia y las herramientas.

import type { Messages } from "../en";

export const places: Messages["places"] = {
  create: {
    label: "Crear",
    crew: "Equipo",
    alone: "Sin equipo, un asistente solo tuyo",
  },
  agency: {
    lead: "Agentes listos para cada trabajo. Elige uno y después cambia lo que quieras.",
    into: "Añadir a",
    alone: "Mis asistentes, sin equipo",
  },
  tools: {
    lead: "Lo que tus agentes pueden usar además de la computadora, y quién usa cada cosa.",
    kinds: "Tipos de herramienta",
  },
};

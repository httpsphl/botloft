// Os lugares da barra que juntam o que também está em outras telas (spec
// 15.1): Criar, a agência e as ferramentas.

import type { Messages } from "../en";

export const places: Messages["places"] = {
  create: {
    label: "Criar",
    crew: "Equipe",
    alone: "Sem equipe, um assistente só seu",
  },
  agency: {
    lead: "Agentes prontos para cada trabalho. Escolha um e depois mude o que quiser nele.",
    into: "Adicionar em",
    alone: "Meus assistentes, sem equipe",
  },
  tools: {
    lead: "O que seus agentes podem usar além do computador, e quem usa cada coisa.",
    kinds: "Tipos de ferramenta",
  },
};

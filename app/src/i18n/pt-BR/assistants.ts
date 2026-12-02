import type { Messages } from "../en";

export const assistants: Messages["assistants"] = {
  title: "Assistentes",
  place: "Assistente",
  intro: "Agentes só seus, sem equipe: cada um com a sua pasta, bom numa coisa só.",
  new: "Novo assistente",
  add: "Adicionar como assistente",
  colorUnset: "Sem escolha, ele ganha a próxima cor dos seus assistentes.",
  section: {
    open: "Ver os assistentes",
    collapse: "Recolher os assistentes",
    expand: "Expandir os assistentes",
    waiting: "um assistente precisa de você",
  },
  page: {
    empty: "Nenhum assistente ainda",
    emptyBody:
      "Crie um para o que não precisa de equipe: a sua agenda, as contas, um idioma para praticar.",
    roles: "Comece por um papel da Agência",
    rolesBody: "Cada um vira um assistente seu, com chat e pasta próprios.",
  },
  joined: (name) => `${name} agora é seu assistente`,
  archived: (when) => `Assistente · arquivado ${when}`,
};

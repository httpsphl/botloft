// A biblioteca (spec 51): o que todos os agentes fizeram, num lugar só.

import type { Messages } from "../en";

export const library: Messages["library"] = {
  title: "Biblioteca",
  lead: "Documentos, imagens e arquivos de todos os seus agentes, do mais novo ao mais antigo.",
  search: "Buscar na biblioteca",
  from: "De quem",
  anywhere: "Todos os agentes",
  list: "Na biblioteca",
  today: "Hoje",
  yesterday: "Ontem",
  crewFolder: (crew) => `Pasta de ${crew}`,
  loading: "Olhando as pastas dos seus agentes…",
  more: "Mostrar mais",
  back: "Voltar para a biblioteca",
  openChat: "Abrir a conversa",
  emptyTitle: "Nada por aqui ainda",
  emptyBody: "Relatórios, imagens e planilhas que seus agentes fizerem aparecem aqui sozinhos.",
  nothing: "Nada na biblioteca combina com isso.",
  loadFailed: "Não foi possível abrir a biblioteca",
  tooOld: {
    title: "A biblioteca ainda não funciona aqui",
    body: "O Botloft onde seus agentes rodam é de uma versão anterior. Atualize-o lá e a biblioteca abre.",
  },
};

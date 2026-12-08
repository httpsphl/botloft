import type { Messages } from "../en";

export const phoneCreate: Messages["phoneCreate"] = {
  newAgent: "Novo agente",
  newRoutine: "Nova rotina",
  crew: "Equipe",
  noCrew: "Nenhuma (um assistente)",
  color: "Cor",
  colorAuto: "Qualquer",
  create: "Criar",
  creating: "Criando…",
  needsPin:
    "Com um PIN neste celular, você também poderia criar agentes e rotinas daqui. Ligue o PIN em Mais.",
  offHere:
    "Seu computador está configurado para este celular não criar agentes nem rotinas. Dá para mudar lá.",
  failed: {
    invalid: "Confira o que você preencheu.",
    rate_limited: "Muitos de uma vez. Espere um minuto e tente de novo.",
    needs_pin: "Isto precisa dos poderes do PIN. Ligue o PIN em Mais.",
    failed: "Não deu para criar. Tente de novo.",
  },
  made: (name) => `${name} está pronto`,
};

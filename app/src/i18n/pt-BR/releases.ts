import type { Messages } from "../en";

export const releases: Messages["releases"] = {
  "0.28.0": {
    engines: {
      title: "Escolha onde seus agentes rodam",
      body: "Claude Code, Antigravity, Codex ou qualquer mistura, cada um com a sua chave. O Botloft diz se achou cada um no computador e ajuda quando não achou. Numa equipe, cada agente pode rodar num diferente.",
    },
    otherEngines: {
      title: "Antigravity e Codex fazem muito mais",
      body: "Os agentes neles perguntam antes de agir, param quando você manda, têm várias conversas e usam suas skills e seus plugins. Seu assistente principal também pode rodar neles.",
    },
    logins: {
      title: "Entre num site uma vez só",
      body: "Quando um agente perde o login de um site, agora ele oferece salvar esse login no Botloft. Depois disso, os agentes que você escolher não pedem mais.",
    },
    pictures: {
      title: "Veja a imagem nascer e chegue perto dela",
      body: "Um agente no Antigravity que cria imagens agora mostra um quadro que ganha vida e vira a imagem. Clique em qualquer foto para dar zoom no ponto que quiser, com a roda do mouse, arrastando ou com dois dedos.",
    },
    models: {
      title: "Troque de modelo sem sair do chat",
      body: "O menu de modelos mostra os de cada IA que você ligou e para que serve cada um. Na troca, o agente leva as últimas mensagens. Modelos novos entram na lista sozinhos.",
    },
    phone: {
      title: "Escolha a IA pelo celular",
      body: "Os ajustes de um agente no celular agora têm os modelos de cada IA que você ligou e o quanto ele pensa.",
    },
    usage: {
      title: "Veja os limites de todas as suas IAs",
      body: "Uso, em Configurações, lê o plano de cada IA que você ligou: quanto já foi e quando volta, mesmo antes de um agente trabalhar.",
    },
    memory: {
      title: "Veja o que um agente lembra e faça ele esquecer",
      body: "Os detalhes do agente mostram a memória nota por nota, com quem disse cada coisa. Esquecer tira uma delas.",
    },
    why: {
      title: "Saiba por que um agente fez algo",
      body: "Todo pedido mostra a mensagem que o agente estava atendendo, e a visão geral lista o que ele fez fora das pastas dele.",
    },
  },
  "0.27.0": {
    questions: {
      title: "Menos perguntas, respostas mais fáceis",
      body: "Os agentes resolvem mais coisas sozinhos. Quando perguntam, as opções vêm em botões, e a resposta pode ficar guardada para a próxima vez.",
    },
    look: {
      title: "Um visual mais calmo e o tema Preto",
      body: "Tons de cinza neutros, com a cor vinda dos seus agentes. O Preto se junta ao Claro e ao Escuro.",
    },
    library: {
      title: "Criar e Biblioteca na esquerda",
      body: "Criar faz um agente, uma equipe ou uma rotina de qualquer tela. A Biblioteca acha todo arquivo que seus agentes fizeram.",
    },
    support: {
      title: "Conte para nós quando algo quebrar",
      body: "O Suporte, em Configurações, leva uma mensagem até nós. Você lê tudo antes de enviar.",
    },
  },
};

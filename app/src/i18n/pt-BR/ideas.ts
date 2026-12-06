import type { Messages } from "../en";

export const ideas: Messages["ideas"] = {
  tab: "Ideias",
  intro:
    "Coisas que você pode pedir. Escolha uma e ela começa no chat, onde os detalhes são acertados.",
  suggestions: "Algumas ideias para começar",
  uses: "Usa",
  go: "Vamos lá",
  sendFailed: "Não foi possível enviar a ideia",
  before: "Antes de começar, me pergunte o que você precisa saber.",
  groups: {
    day: "Meu dia",
    computer: "Meu computador",
    web: "Na internet",
    money: "Contas e papéis",
    learn: "Aprender e manter hábitos",
  },
  kinds: {
    ask: { tag: "Uma vez", how: "Ele pergunta os detalhes no chat e depois faz." },
    routine: {
      tag: "Se repete",
      how: "Ele pergunta os detalhes no chat e depois sugere uma rotina para você aprovar.",
    },
    watch: {
      tag: "Fica de olho",
      how: "Ele pergunta os detalhes no chat e depois sugere de quanto em quanto tempo conferir, para você aprovar.",
    },
  },
  needs: {
    browser: "o navegador dele",
    chrome: "o seu Chrome, com você logado",
    files: "as pastas que você indicar",
    desktop: "os programas deste computador, com a sua permissão",
    tools: "um serviço que você ligou em Ferramentas, como e-mail ou agenda",
  },
  items: {
    morningBrief: {
      title: "Um resumo toda manhã",
      how: "A sua agenda do dia e os e-mails que importam, em poucas linhas.",
      start:
        "Quero um resumo curto toda manhã: o que tenho na agenda e quais e-mails precisam de mim.",
    },
    inboxSort: {
      title: "Organizar meu e-mail",
      how: "Ele separa o que precisa de resposta e deixa as respostas em rascunho para você rever.",
      start:
        "Me ajude a organizar meu e-mail: mostre o que precisa de resposta e deixe as respostas em rascunho para eu rever.",
    },
    meetingPrep: {
      title: "Me preparar para uma reunião",
      how: "Quem vai estar, o que já foi conversado e o que levar, num documento só.",
      start:
        "Tenho uma reunião chegando e quero chegar preparado: quem vai estar, o que já foi conversado e o que devo levar.",
    },
    weekPlan: {
      title: "Planejar minha semana",
      how: "Toda segunda, um plano com os prazos e o que vem primeiro.",
      start:
        "Quero um plano da minha semana toda segunda, com os meus prazos e o que vem primeiro.",
    },
    remindMe: {
      title: "Me lembrar de algo",
      how: "Uma mensagem no chat na hora que você escolher.",
      start: "Quero que você me lembre de uma coisa numa hora marcada.",
    },
    tidyFolder: {
      title: "Arrumar uma pasta",
      how: "Ele mostra o plano antes e depois separa os arquivos por tipo e data.",
      start:
        "Quero arrumar uma pasta deste computador. Me mostre o plano antes de mover qualquer coisa.",
    },
    findFile: {
      title: "Achar um arquivo",
      how: "Diga o que você lembra: ele procura nas pastas que você indicar.",
      start: "Estou procurando um arquivo e só lembro de parte dele. Me ajude a achar.",
    },
    renameBatch: {
      title: "Renomear vários arquivos de uma vez",
      how: "Fotos, digitalizações, downloads: uma regra de nome, mostrada antes de valer.",
      start:
        "Tenho muitos arquivos para renomear com uma regra só. Me mostre como os nomes vão ficar antes de mudar.",
    },
    folderCheck: {
      title: "Conferir uma pasta toda semana",
      how: "O que entrou, o que mudou e o que está ocupando espaço.",
      start:
        "Quero uma conferida numa pasta toda semana: o que entrou, o que mudou e o que ocupa mais espaço.",
    },
    appChore: {
      title: "Uma tarefa repetida num programa",
      how: "Explique uma vez: ele faz os passos no programa enquanto você acompanha.",
      start:
        "Tem uma tarefa repetida que eu faço num programa deste computador e quero que você faça por mim.",
    },
    research: {
      title: "Pesquisar um assunto",
      how: "Ele lê várias fontes e escreve um relatório com os links.",
      start: "Quero que você pesquise um assunto e me escreva um relatório com as fontes.",
    },
    priceWatch: {
      title: "Vigiar um preço",
      how: "Ele confere a página de tempos em tempos e avisa quando o preço cair.",
      start: "Quero que você fique de olho no preço de uma coisa e me avise quando cair.",
    },
    pageWatch: {
      title: "Me avisar quando uma página mudar",
      how: "Uma vaga, um edital, ingressos: ele olha de novo e conta o que tem de novo.",
      start:
        "Quero saber quando uma página mudar. Olhe de tempos em tempos e me conte o que tem de novo.",
    },
    compare: {
      title: "Comparar antes de comprar",
      how: "Uma tabela com as opções, os preços e o que muda entre elas.",
      start:
        "Vou comprar uma coisa e quero uma comparação das opções, com os preços e o que muda entre elas.",
    },
    tripPlan: {
      title: "Planejar uma viagem",
      how: "Um roteiro com horários, lugares e quanto deve custar.",
      start:
        "Me ajude a planejar uma viagem: um roteiro com horários, lugares e quanto deve custar.",
    },
    invoices: {
      title: "Juntar as notas fiscais do mês",
      how: "Ele reúne tudo numa pasta e lista numa planilha.",
      start:
        "Quero as notas fiscais e os recibos do mês reunidos numa pasta e listados numa planilha.",
    },
    billsDue: {
      title: "Contas perto de vencer",
      how: "Toda semana, o que vence nos próximos dias e quanto é.",
      start:
        "Quero uma lista toda semana das contas que estão perto de vencer, com as datas e os valores.",
    },
    statement: {
      title: "Entender um extrato",
      how: "Entregue o arquivo: ele agrupa os gastos e mostra para onde o dinheiro foi.",
      start: "Tenho um extrato do banco ou do cartão e quero entender para onde o dinheiro foi.",
    },
    subscriptions: {
      title: "Listar minhas assinaturas",
      how: "O que você paga todo mês, quanto dá no total e o que pode sair.",
      start:
        "Quero uma lista do que eu pago todo mês, quanto dá no total e o que eu poderia cancelar.",
    },
    formFill: {
      title: "Preencher um cadastro chato",
      how: "No seu Chrome, com a sua conta. Ele para antes de enviar para você conferir.",
      start:
        "Tenho um cadastro longo para preencher num site. Preencha comigo e pare antes de enviar, para eu conferir.",
    },
    language: {
      title: "Praticar um idioma",
      how: "Uma conversa curta todo dia, com os seus erros explicados no fim.",
      start:
        "Quero praticar um idioma um pouco todo dia, com uma conversa curta e os meus erros explicados.",
    },
    studyPlan: {
      title: "Um plano de estudos",
      how: "O assunto dividido em semanas, com o que revisar e quando.",
      start:
        "Quero um plano de estudos de um assunto, dividido em semanas, com o que revisar e quando.",
    },
    summarize: {
      title: "Resumir um texto longo",
      how: "Os pontos principais primeiro, depois o que vale ler inteiro.",
      start: "Tenho um texto longo e quero os pontos principais, e o que vale ler inteiro.",
    },
    habit: {
      title: "Manter um hábito",
      how: "Ele pergunta como foi nos dias que você escolher e guarda a contagem.",
      start:
        "Quero manter um hábito. Me pergunte como foi nos dias que a gente combinar e guarde a contagem.",
    },
    draft: {
      title: "Escrever um documento",
      how: "Uma primeira versão para você ler aqui, mudar e salvar.",
      start: "Preciso escrever um documento e quero uma primeira versão sua para eu rever.",
    },
  },
};

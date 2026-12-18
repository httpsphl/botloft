import type { Messages } from "../en";

export const support: Messages["support"] = {
  sendReport: "Enviar relatório",
  title: { problem: "Relatar o problema", message: "Mensagem ao suporte" },
  problemIntro:
    "O Botloft esbarrou num problema. Mande para quem conserta. Nada é enviado até você clicar em Enviar.",
  settings: {
    name: "Suporte",
    title: "Falar com o suporte",
    intro: "Escreva para quem faz o Botloft.",
    answerAt: (email: string) => `Se houver resposta, ela chega por e-mail, em ${email}.`,
    answerByMail: "Se houver resposta, ela chega por e-mail, no endereço da sua conta.",
  },
  detailsNote: "Texto técnico, em inglês, para quem vai consertar.",
  box: {
    noteProblem: "O que você estava fazendo?",
    noteProblemHint: "Opcional. Algumas palavras ajudam quem vai consertar.",
    noteMessage: "Sua mensagem",
    noteMessageHint: "Uma dúvida, uma ideia ou um problema: escreva o que precisar.",
    includeDetails: "Incluir dados técnicos",
    whatGoes: "O que vai junto",
    nothingTechnical: "Vão só a sua mensagem e o seu idioma, sem dados técnicos.",
    emailNote:
      "O e-mail da sua conta vai junto, para a resposta chegar até você. O Botloft não inclui conversa, arquivo nem chave; o texto de um erro pode, raramente, repetir algo que estava na tela, por isso você pode ler tudo antes de enviar.",
    send: "Enviar",
    sending: "Enviando…",
    copy: "Copiar",
    copied: "Copiado",
    copyFailed: "Não deu para copiar. Selecione o texto em “O que vai junto” e copie você mesmo.",
    copyFailedNote: "Não deu para copiar. Selecione a sua mensagem e copie você mesmo.",
    sent: "Enviado. Se houver resposta, ela chega no e-mail da sua conta.",
  },
  failures: {
    offline: "Não deu para falar com o servidor da sua conta. Confira a internet e tente de novo.",
    rate_limited:
      "Muitos envios em pouco tempo. Tente de novo mais tarde; use Copiar para não perder o texto.",
    mail_failed: "O servidor não conseguiu repassar a sua mensagem. Tente de novo daqui a pouco.",
    no_support:
      "O envio ao suporte não está disponível neste Botloft. Use Copiar para não perder o texto.",
    not_signed_in: "Entre na sua conta do Botloft e envie de novo.",
    signed_out: "Sua conta saiu deste computador. Entre de novo e envie outra vez.",
    no_server:
      "Este Botloft não está ligado a uma conta, então não há para onde enviar. Use Copiar para não perder o texto.",
    cloud_error:
      "O envio não está disponível agora. Tente de novo mais tarde; use Copiar para não perder o texto.",
    too_big: "Está grande demais para enviar. Encurte a sua nota e tente de novo.",
    bad_report: "Ainda não há o que enviar. Escreva a sua mensagem primeiro.",
    unreachable:
      "Não foi possível conectar ao Botloft para enviar. Copie o texto, recarregue a janela e tente de novo.",
    other: "Não foi possível enviar. Tente de novo, ou copie o texto.",
  },
};

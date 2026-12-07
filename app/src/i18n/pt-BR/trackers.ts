import type { Messages } from "../en";

export const trackers: Messages["trackers"] = {
  title: (bot) => `${bot} quer acompanhar isto para você`,
  kindWatch: "Algo que pode mudar",
  kindGoal: "Uma meta sua",
  fieldTitle: "O que acompanhar",
  fieldCheck: (bot) => `O que ${bot} deve olhar a cada vez?`,
  explain: (bot) =>
    `${bot} confere por conta própria nos horários abaixo e avisa quando algo mudar. Cada conferência usa o seu plano. Você pode pausar ou parar depois.`,
  noteLabel: (bot) => `O que dizer a ${bot} se você recusar`,
  notePlaceholder: (bot) => `Se recusar, diga a ${bot} o porquê (opcional)`,
  follow: "Acompanhar",
  decline: "Agora não",
  followFailed: "Não foi possível começar a acompanhar",
  declineFailed: "Não foi possível enviar a resposta",
  followed: (title) => `Você aceitou: acompanhar ${title}`,
  declined: (title) => `Você recusou: acompanhar ${title}`,
  expired: (title) => `Sem resposta a tempo: acompanhar ${title}`,
};

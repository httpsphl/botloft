// O portão da conta (spec 47.7): o que o Botloft pede antes de tudo.

import type { Messages } from "../en";

export const gate: Messages["gate"] = {
  title: "Entre no Botloft",
  intro:
    "Sua conta traz seus agentes de volta em qualquer computador em que você entrar. As cópias deles são trancadas com a chave da sua conta, e nem o servidor do Botloft consegue abri-las.",
  keyTitle: "Traga a chave das suas cópias",
  keyIntro:
    "Sua conta já tem agentes guardados. Para abri-los aqui, este computador precisa da chave que está no seu outro computador, ou do seu código de recuperação.",
  recoveryTitle: "Guarde um código de recuperação",
  recoveryIntro:
    "Com ele, um computador novo abre suas cópias mesmo sem outro à mão. Guarde num lugar seguro, fora deste computador.",
  recoveryIntroNoDrive:
    "O Botloft não recebeu acesso ao seu Google Drive, então a chave das suas cópias está só neste computador. Com um código de recuperação, um computador novo abre suas cópias mesmo sem outro à mão. Guarde num lugar seguro, fora deste computador.",
  reading: "Lendo a sua conta…",
  next: "Continuar",
  later: "Fazer isso depois",
  looking: "Procurando seus agentes…",
  bringing: "Trazendo seus agentes…",
  bringingNote: "O Botloft reinicia quando eles chegarem.",
  restoreTitle: "Sua conta tem agentes de outro computador",
  restoreIntro: (device: string, when: string) =>
    `${device} os guardou ${when}. Traga-os para cá no lugar dos agentes deste computador, ou fique com estes.`,
  anotherComputer: "Outro computador",
  bringThem: "Trazer para cá",
  keepThese: "Ficar com os deste computador",
  restoreFailed: "Não deu para trazer os agentes",
  copiesFailed: "Não foi possível carregar as cópias dos seus agentes",
  continueWithout: "Continuar sem trazê-los",
};

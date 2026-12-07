import type { drive as en } from "../en/accountDrive";

export const drive: typeof en = {
  title: "Backup completo no Google Drive",
  intro:
    "Guarda tudo: conversas, documentos, memória, rotinas, configurações e os arquivos nas pastas dos agentes. Ele fica numa pasta escondida do seu próprio Google Drive, trancado com a chave da sua conta, então nem o Google nem o servidor do Botloft conseguem ler. Pode ficar grande e levar um tempo.",
  unavailable: "O backup completo no Google Drive não está disponível neste Botloft.",
  chooseAccount:
    "Quando a página do Google abrir, escolha a conta Google que vai guardar os backups. Pode ser qualquer uma, até um Gmail diferente do e-mail da sua conta.",
  account: (email: string) => `Os backups vão para o Google Drive de ${email}.`,
  switchAccount: "Trocar conta",
  switchFailed: "Não deu para trocar a conta",
  backUp: "Fazer backup agora",
  backingUp: "Fazendo o backup…",
  preparing: "Preparando…",
  sendingLabel: "Enviando o backup",
  sending: (sent: string, total: string) => `Enviando… ${sent} de ${total}`,
  done: (size: string) => `Backup feito: ${size}.`,
  failed: "Não deu para fazer o backup",
  openList: "Restaurar um backup",
  listTitle: "Backups no seu Google Drive",
  loading: "Procurando no seu Google Drive…",
  none: "Ainda não há backups no seu Google Drive.",
  restoreNote:
    "Restaurar troca tudo o que há neste computador pelo backup. No outro computador os agentes continuam rodando: pause-os lá para as rotinas não rodarem duas vezes.",
  row: (when: string, size: string) => `${when} · ${size}`,
  rowFromDevice: (device: string, when: string, size: string) => `${device} · ${when} · ${size}`,
  fromHere: "deste computador",
  restore: "Restaurar",
  bringingLabel: "Trazendo o backup",
  bringing: "Trazendo o backup…",
  received: (sent: string, total: string) => `Trazendo o backup… ${sent} de ${total}`,
  remove: "Apagar",
  removeTitle: "Apagar este backup?",
  removeText:
    "Ele é apagado do seu Google Drive e não dá para recuperar. O Botloft deste computador continua como está.",
  googleWaiting: "Termine na página do Google, no seu navegador. O Botloft percebe sozinho.",
  googleOpenAgain: "Abrir a página de novo",
  cancel: "Cancelar",
  problem: "Algo deu errado",
  reasons: {
    needs_google: "O Google não deu acesso ao seu Drive. Tente de novo.",
    no_google: "Entrar com Google não está disponível neste Botloft.",
    no_drive:
      "O Botloft não consegue usar o seu Google Drive. O Drive precisa ficar marcado na página do Google. Tente de novo.",
    no_key: "Este computador ainda não tem a chave das suas cópias.",
    drive_full: "Seu Google Drive está cheio. Libere espaço lá e tente de novo.",
    offline: "Não deu para falar com o Google. Veja a conexão e tente de novo.",
    google_failed: "O Google não terminou. Tente de novo.",
    google_refused: "Foi cancelado na página do Google.",
    not_found: "Esse backup não está mais lá.",
  } as Record<string, string>,
};

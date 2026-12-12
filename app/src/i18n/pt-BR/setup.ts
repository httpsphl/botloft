import type { Messages } from "../en";

export const setup: Messages["setup"] = {
  tagline: "Agentes sempre ligados, trabalhando juntos para você.",
  install: "Instalar",
  update: "Atualizar",
  forYou: "Instala só para você, sem pedir administrador.",
  older: (installed: string, version: string) => `Você tem a ${installed}. Esta é a ${version}.`,
  same: "O Botloft já está instalado.",
  newer: (installed: string) => `Você já tem uma versão mais nova (${installed}).`,
  open: "Abrir o Botloft",
  reinstall: "Instalar de novo",
  appOpen: "O Botloft está aberto e fecha para instalar. Seus agentes continuam trabalhando.",
  installing: "Instalando o Botloft…",
  installingLine: "Leva só alguns segundos.",
  progress: "Instalando",
  done: "Tudo pronto.",
  opening: "Abrindo o Botloft…",
  openFailed: "O Botloft está instalado. Abra pelo menu Iniciar.",
  failed: "Não deu para instalar o Botloft.",
  failedLine: "Tente de novo ou use o instalador clássico.",
  retry: "Tentar de novo",
  classic: "Usar o instalador clássico",
  folder: (path: string) => `Pasta: ${path}`,
  version: (version: string) => `Versão: ${version}`,
  exitCode: (code: number) => `Código de saída: ${code}`,
  crash: {
    title: "Algo deu errado",
    body: "Esta janela parou. Recarregue, ou feche e abra de novo.",
    installing:
      "O Botloft ainda está sendo instalado. Espere terminar: os botões aparecem aqui depois.",
    reload: "Recarregar",
  },
};

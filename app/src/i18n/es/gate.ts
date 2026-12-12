// La puerta de la cuenta (spec 47.7): lo que Botloft pide antes de nada.

import type { Messages } from "../en";

export const gate: Messages["gate"] = {
  title: "Entra en Botloft",
  intro:
    "Tu cuenta trae tus agentes de vuelta en cualquier ordenador en el que entres. Sus copias se cierran con la llave de tu cuenta, y ni el servidor de Botloft puede abrirlas.",
  keyTitle: "Trae la llave de tus copias",
  keyIntro:
    "Tu cuenta ya tiene agentes guardados. Para abrirlos aquí, este ordenador necesita la llave de tu otro ordenador, o tu código de recuperación.",
  recoveryTitle: "Guarda un código de recuperación",
  recoveryIntro:
    "Con él, un ordenador nuevo abre tus copias aunque no haya otro a mano. Guárdalo en un lugar seguro, fuera de este ordenador.",
  recoveryIntroNoDrive:
    "Botloft no recibió acceso a tu Google Drive, así que la llave de tus copias está solo en este ordenador. Con un código de recuperación, un ordenador nuevo abre tus copias aunque no haya otro a mano. Guárdalo en un lugar seguro, fuera de este ordenador.",
  reading: "Leyendo tu cuenta…",
  next: "Continuar",
  later: "Hacerlo después",
  looking: "Buscando tus agentes…",
  bringing: "Trayendo tus agentes…",
  bringingNote: "Botloft se reinicia cuando lleguen.",
  restoreTitle: "Tu cuenta tiene agentes de otro ordenador",
  restoreIntro: (device: string, when: string) =>
    `${device} los guardó ${when}. Tráelos aquí en lugar de los agentes de este ordenador, o quédate con estos.`,
  anotherComputer: "Otro ordenador",
  bringThem: "Traerlos aquí",
  keepThese: "Quedarme con los de este ordenador",
  restoreFailed: "No se pudieron traer los agentes",
  copiesFailed: "No se pudieron cargar las copias de tus agentes",
  continueWithout: "Continuar sin traerlos",
};

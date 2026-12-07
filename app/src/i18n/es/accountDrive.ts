import type { drive as en } from "../en/accountDrive";

export const drive: typeof en = {
  title: "Copia completa en Google Drive",
  intro:
    "Guarda todo: conversaciones, documentos, memoria, rutinas, ajustes y los archivos de las carpetas de los agentes. Queda en una carpeta oculta de tu propio Google Drive, cerrada con la llave de tu cuenta, así que ni Google ni el servidor de Botloft pueden leerla. Puede ser grande y tardar un rato.",
  unavailable: "La copia completa en Google Drive no está disponible en este Botloft.",
  chooseAccount:
    "Cuando se abra la página de Google, elige la cuenta de Google que guardará las copias. Sirve cualquiera, incluso un Gmail distinto del correo de tu cuenta.",
  account: (email: string) => `Las copias van al Google Drive de ${email}.`,
  switchAccount: "Cambiar de cuenta",
  switchFailed: "No se pudo cambiar de cuenta",
  backUp: "Hacer la copia ahora",
  backingUp: "Haciendo la copia…",
  preparing: "Preparando…",
  sendingLabel: "Enviando la copia",
  sending: (sent: string, total: string) => `Enviando… ${sent} de ${total}`,
  done: (size: string) => `Copia hecha: ${size}.`,
  failed: "No se pudo hacer la copia",
  openList: "Restaurar una copia",
  listTitle: "Copias en tu Google Drive",
  loading: "Buscando en tu Google Drive…",
  none: "Todavía no hay copias en tu Google Drive.",
  restoreNote:
    "Restaurar reemplaza todo lo que hay en este ordenador por la copia. En el otro ordenador los agentes siguen funcionando: ponlos en pausa allí para que las rutinas no se ejecuten dos veces.",
  row: (when: string, size: string) => `${when} · ${size}`,
  rowFromDevice: (device: string, when: string, size: string) => `${device} · ${when} · ${size}`,
  fromHere: "de este ordenador",
  restore: "Restaurar",
  bringingLabel: "Trayendo la copia",
  bringing: "Trayendo la copia…",
  received: (sent: string, total: string) => `Trayendo la copia… ${sent} de ${total}`,
  remove: "Borrar",
  removeTitle: "¿Borrar esta copia?",
  removeText:
    "Se borra de tu Google Drive y no se puede recuperar. Botloft en este ordenador queda como está.",
  googleWaiting: "Termina en la página de Google, en tu navegador. Botloft lo nota solo.",
  googleOpenAgain: "Abrir la página otra vez",
  cancel: "Cancelar",
  problem: "Algo salió mal",
  reasons: {
    needs_google: "Google no dio acceso a tu Drive. Inténtalo de nuevo.",
    no_google: "Entrar con Google no está disponible en este Botloft.",
    no_drive:
      "Botloft no puede usar tu Google Drive. Drive tiene que quedar marcado en la página de Google. Inténtalo de nuevo.",
    no_key: "Este ordenador aún no tiene la llave de tus copias.",
    drive_full: "Tu Google Drive está lleno. Libera espacio allí e inténtalo de nuevo.",
    offline: "No se pudo llegar a Google. Revisa la conexión e inténtalo de nuevo.",
    google_failed: "Google no terminó. Inténtalo de nuevo.",
    google_refused: "Se canceló en la página de Google.",
    not_found: "Esa copia ya no está.",
  } as Record<string, string>,
};

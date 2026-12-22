import type { logins as en } from "../en/logins";

export const logins: typeof en = {
  title: "Inicios de sesión",
  intro:
    "Inicia sesión una vez en un sitio y elige qué agentes usan ese inicio de sesión. Quien elijas actúa en el sitio como tú.",
  signIn: "Iniciar sesión en un sitio",
  address: "Dirección del sitio",
  placeholder: "reddit.com",
  open: "Abrir ventana",
  inWindow: (site) =>
    `Inicia sesión en ${site} en la ventana que se abrió y ciérrala al terminar. La sesión se guarda cuando la ventana se cierra.`,
  signedIn: (site) => `Iniciaste sesión en ${site}. Elige quién puede usarla.`,
  nothing: (site) =>
    `No se encontró una sesión en ${site}. Inicia sesión antes de cerrar la ventana.`,
  none: "Aún no hay inicios de sesión. Inicia sesión en un sitio para dárselo a tus agentes.",
  loadFailed: "No se pudieron cargar los inicios de sesión",
  list: "Tus inicios de sesión",
  signedAt: (when) => `Sesión iniciada ${when}`,
  agents: (count) => (count === 1 ? "1 agente" : `${count} agentes`),
  noAgent: "Ningún agente aún",
  who: "Quién puede usarlo",
  warning:
    "Quien elijas abre el sitio ya dentro de tu cuenta. Lee con libertad y te pregunta antes de publicar, enviar, comprar o cambiar un ajuste.",
  canUse: (bot) => `${bot} puede usarlo`,
  noAgents: "Aún no hay agentes.",
  request: {
    title: (bot, site) => `${bot} necesita estar en tu cuenta de ${site}`,
    why: (bot) =>
      `Inicia sesión una vez y Botloft la guarda. ${bot} sigue por su cuenta y no vuelve a pedirla mientras el sitio te recuerde.`,
    saved: (bot, site) =>
      `Ya guardaste un inicio de sesión de ${site} en Botloft. Dáselo a ${bot}, que sigue por su cuenta.`,
    expired: (bot, site) =>
      `El inicio de sesión guardado de ${site} dejó de valer. Inicia sesión una vez más: vuelve a ${bot} y a los demás agentes que lo usan.`,
    keptOut: (bot, site) =>
      `El inicio de sesión de ${site} se acaba de guardar y el sitio lo pidió otra vez: no acepta uno copiado. Inicia sesión en el navegador de ${bot}, que sigue dentro de la cuenta.`,
    signIn: "Iniciar sesión y guardarla",
    useSaved: "Usar la sesión guardada",
    justOnce: "Iniciar sesión solo esta vez",
    inBrowser: (bot) => `Iniciar sesión en el navegador de ${bot}`,
    inWindow: (bot, site) =>
      `Inicia sesión en ${site} en la ventana que se abrió y luego ciérrala. ${bot} sigue por su cuenta.`,
    nothing: (site) => `La ventana se cerró sin una sesión en ${site}. Inténtalo de nuevo.`,
  },
  giving: "Dando el inicio de sesión…",
  taking: "Quitando el inicio de sesión…",
  refusals: {
    window: "Su navegador está abierto en una ventana. Ciérrala y haz clic de nuevo.",
    busy: "Te espera en su chat o está usando el navegador. Respóndele allí y haz clic de nuevo.",
    browser: "Su navegador no se abrió. Haz clic para intentarlo de nuevo.",
  },
  reasons: {
    login_window: "hay una ventana de inicio de sesión abierta. Ciérrala primero",
    logins_busy: "otro inicio de sesión aún se está copiando. Inténtalo de nuevo en un momento",
    login_gone: "este inicio de sesión ya no está guardado. Usa Iniciar sesión de nuevo",
    agent_window: "el navegador de un agente está abierto en una ventana. Ciérrala primero",
    agent_busy: "un agente te espera en su chat. Respóndele primero",
    agent_browser: "el navegador de un agente no se abrió. Inténtalo de nuevo",
  },
  again: "Iniciar sesión de nuevo",
  remove: "Quitar inicio de sesión",
  removing: {
    title: (site) => `¿Quitar el inicio de sesión de ${site}?`,
    text: "Cada agente que lo tiene cierra la sesión en ese sitio.",
    confirm: "Quitar",
  },
  failed: "No se pudo cambiar quién usa el inicio de sesión",
  openFailed: "No se pudo abrir la ventana",
  removeFailed: "No se pudo quitar el inicio de sesión",
};

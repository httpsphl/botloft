// El sitio público (spec 39).

import type { SiteMessages } from "../en/site";
import { siteDemos } from "./siteDemos";
import { sitePolicy } from "./sitePolicy";

export const site: SiteMessages = {
  meta: {
    title: "Botloft: tus agentes de IA, siempre encendidos, trabajando juntos",
    description:
      "Una app para la computadora, gratis para uso personal, que mantiene un equipo de agentes de IA trabajando, en Claude Code, Antigravity o Codex. Se pasan trabajo entre ellos, siguen después de que cierras la ventana y piden permiso antes de actuar.",
  },
  skip: "Ir al contenido",
  nav: {
    label: "Secciones",
    features: "Funciones",
    how: "Cómo empezar",
    privacy: "Privacidad",
    faq: "Preguntas",
    github: "GitHub",
    language: "Idioma",
  },
  download: {
    windows: "Descargar para Windows",
    macos: "Descargar para macOS",
    linux: "Descargar para Linux",
    phone: "Descárgalo en tu computadora",
    short: "Descargar",
    all: "Todas las descargas",
    windowsFile: "Windows 10 u 11",
    macosFile: "macOS, Apple Silicon (versión preliminar)",
    debFile: "Linux .deb (versión preliminar)",
    appImageFile: "Linux AppImage (versión preliminar)",
  },
  hero: {
    badge: "Gratis para uso personal · Windows, Linux y macOS",
    title: "Tus agentes de IA, siempre encendidos, trabajando juntos.",
    lead: "Botloft mantiene un equipo de agentes trabajando en tu computadora, cada uno en la IA que elijas: Claude Code, Antigravity o Codex. Se pasan trabajo entre ellos, siguen después de que cierras la ventana y te piden permiso antes de actuar.",
    needs: "Botloft instala la IA que elijas. Inicias sesión con tu propio plan.",
    needsLink: "Cómo funciona",
    demo: "Un equipo trabajando en Botloft: Scout pide usar un sitio, encuentra las fuentes y se las pasa a Writer",
  },
  facts: {
    label: "En resumen",
    items: [
      "Funciona en tu computadora",
      "Sigue cuando lo cierras",
      "Pide permiso antes de actuar",
      "Claude Code, Antigravity, Codex",
      "Gratis para uso personal",
    ],
  },
  cards: {
    title: "Un equipo que trabaja mientras haces otra cosa",
    lead: "Cada agente tiene su carpeta, su memoria y su conversación. Hablas con cada uno como en una app de mensajes y decides qué pueden hacer.",
    browser: {
      title: "Míralos trabajar",
      body: "Ve en vivo cada página que abre un agente y toma el control para iniciar sesión por él.",
    },
    ask: {
      title: "Tú decides qué pueden hacer",
      body: "Un comando, una edición de archivo, un sitio nuevo: una tarjeta te pregunta antes, salvo que ya lo hayas permitido.",
    },
    handoff: {
      title: "Se pasan trabajo entre ellos",
      body: "Los agentes se envían mensajes y tareas. Cada uno se guarda antes de salir y se reintenta hasta que llega.",
    },
    routines: {
      title: "Rutinas con horario",
      body: "Las mañanas de días hábiles, cada dos horas o el horario que quieras. O un atajo que se ejecuta con un clic.",
    },
    phone: {
      title: "Desde tu teléfono",
      body: "Aprueba, responde y conversa desde cualquier lugar, todo sellado de extremo a extremo entre el teléfono y tu computadora.",
    },
    maker: {
      title: "El Creador arma por ti",
      body: "Pide equipos, agentes y rutinas con tus palabras. Ves el plan completo antes de que se cree nada, y Deshacer lo revierte.",
    },
    sleep: {
      title: "Siempre encendidos, sin estorbar",
      body: "Los agentes siguen después de cerrar Botloft. Los inactivos duermen, sin gastar memoria, y despiertan con la misma conversación.",
    },
  },
  demos: siteDemos,
  policy: sitePolicy,
  also: {
    title: "Y más",
    lead: "Detalles que marcan la diferencia en el día a día.",
    items: {
      conversations: {
        title: "Conversaciones",
        body: "Empieza un tema nuevo con un agente sin perder el anterior, y vuelve a cualquiera después.",
      },
      tasks: {
        title: "Lista de tareas en vivo",
        body: "Mientras un agente trabaja, ves sus pasos marcándose, en el momento.",
      },
      assistants: {
        title: "Asistentes sueltos",
        body: "Un agente no necesita equipo. Ten un asistente personal solo para tus tareas.",
      },
      connections: {
        title: "Quién habla con quién",
        body: "Un mapa de tus agentes. Arrastra para conectarlos y elige quién puede enviar mensajes o archivos a quién.",
      },
      setup: {
        title: "Sin configuración",
        body: "Sin terminal, sin archivo de configuración. Botloft instala lo que necesita y lo explica con palabras simples.",
      },
      server: {
        title: "También en tu servidor",
        body: "¿Lo quieres encendido día y noche? Instala Botloft en un servidor Linux y úsalo desde la app y el móvil.",
      },
    },
  },
  steps: {
    title: "Listo en tres pasos",
    items: {
      app: {
        title: "Descarga Botloft",
        body: "Ábrelo y se prepara solo: no hay nada que configurar. También se actualiza solo.",
      },
      engine: {
        title: "Elige dónde funcionan tus agentes",
        body: "Claude Code, Antigravity, Codex o una mezcla. Un clic instala cada uno; luego inicia sesión una vez, y tus agentes usan tu plan.",
        byHand: "O instálalos a mano:",
      },
      crew: {
        title: "Crea tu primer equipo",
        body: "Di para qué sirve, con tus palabras, y conoce los agentes que sugiere.",
      },
    },
  },
  engines: {
    title: "Elige el motor",
    lead: "Cada agente funciona sobre el motor de IA para programar que elijas, instalado en tu computadora y con tu propia cuenta.",
    claude: {
      title: "Claude Code",
      tag: "Experiencia completa",
      body: "Todas las funciones: pide permiso antes de cada herramienta, con “permitir siempre”, el navegador en vivo, las rutinas y cuánto queda de tu plan.",
    },
    others: {
      title: "Antigravity y Codex",
      tag: "Experimentales",
      body: "Actívalos junto con Claude Code o en su lugar. Conversan, preguntan antes de actuar, reciben tareas y trabajan en el mismo equipo; algunas funciones aún no se comprobaron con ellos.",
    },
  },
  privacy: {
    title: "Tuyo, en tu computadora",
    lead: "Botloft funciona en tu computadora. Tu cuenta trae tus agentes de vuelta en cualquier computadora, y nuestro servidor no puede abrir lo que guarda.",
    policy: "Lee la política de privacidad",
    items: {
      local: {
        title: "Sin telemetría",
        body: "Sin anuncios ni rastreo. Además de tu cuenta, Botloft usa la red solo para las actualizaciones, el trabajo de tus agentes y los informes de problema y mensajes al soporte que elijas enviarnos.",
      },
      sealed: {
        title: "Copias selladas",
        body: "Las copias de tus agentes van selladas con la clave de tu cuenta, que se queda en tus computadoras, en tu propio Google Drive o en un código de recuperación. El servidor no puede abrirlas.",
      },
      keys: {
        title: "Claves fuera de la conversación",
        body: "Cuando un agente necesita una contraseña o un token, lo escribes en un campo oculto. Nunca entra en la conversación.",
      },
      updates: {
        title: "Actualizaciones firmadas",
        body: "Cada actualización se firma con la clave propia de Botloft, y la app la comprueba antes de instalar nada.",
      },
    },
  },
  faq: {
    title: "Preguntas",
    items: {
      cost: {
        q: "¿Botloft cuesta algo?",
        a: "Para uso personal, no: en casa, Botloft es gratis. Para usarlo en el trabajo o en una empresa, pide permiso antes en euphelipelorran@gmail.com. Los agentes funcionan sobre el motor que elijas con tu propia cuenta, así que usan los límites de tu plan, y Botloft muestra cuánto queda de cada uno.",
      },
      window: {
        q: "¿Tengo que dejar la ventana abierta?",
        a: "No. Los agentes funcionan en segundo plano, incluso después de cerrar Botloft, y arrancan cuando inicias sesión en tu computadora.",
      },
      systems: {
        q: "¿En qué computadoras funciona?",
        a: "Windows 10 y 11 (64 bits). Linux (64 bits, .deb o AppImage) y macOS con Apple Silicon lo ejecutan como versión preliminar; las Mac con Intel aún no son compatibles.",
      },
      warning: {
        q: "¿Por qué mi computadora me avisa al instalarlo?",
        a: "El instalador de Windows aún no tiene firma de código, así que SmartScreen no conoce a quien lo publica: elige “Más información” y luego “Ejecutar de todas formas”. Apple tampoco certificó aún la app de macOS: permítela una vez en Ajustes del Sistema, Privacidad y seguridad. Las actualizaciones se firman y se comprueban antes de instalarse, y cada versión incluye el SHA-256 de todos sus archivos.",
      },
      anthropic: {
        q: "¿Botloft lo hace Anthropic?",
        a: "No. Botloft es un proyecto independiente. Usa Claude Code, Antigravity y Codex tal como están instalados en tu computadora y no tiene relación ni respaldo de Anthropic, Google ni OpenAI. Los nombres y logos son de ellos y solo muestran dónde funciona cada agente. Si uno es tuyo y quieres cambiarlo o quitarlo, escríbenos en github.com/httpsphl/botloft/issues.",
      },
    },
  },
  closing: {
    title: "Dale a tus agentes un lugar para trabajar.",
    body: "Gratis para uso personal, y listo en un par de minutos.",
  },
  missing: {
    title: "Esta página no existe",
    body: "Puede que la dirección esté mal escrita, o que la página haya cambiado de lugar.",
    back: "Ir al inicio",
    meta: "Botloft: página no encontrada",
  },
  footer: {
    links: "Enlaces",
    tagline: "Tus agentes de IA, siempre encendidos, trabajando juntos.",
    releases: "Versiones",
    license: "Licencia",
    signing: "Política de firma de código",
    security: "Seguridad",
    privacy: "Política de privacidad",
    notAffiliated: "Sin relación con Anthropic, Google ni OpenAI.",
  },
};

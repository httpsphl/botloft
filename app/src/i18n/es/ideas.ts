import type { Messages } from "../en";

export const ideas: Messages["ideas"] = {
  tab: "Ideas",
  intro: "Cosas que puedes pedir. Elige una y empieza en el chat, donde se acuerdan los detalles.",
  suggestions: "Algunas ideas para empezar",
  uses: "Usa",
  go: "Vamos",
  sendFailed: "No se pudo enviar la idea",
  before: "Antes de empezar, pregúntame lo que necesites saber.",
  groups: {
    day: "Mi día",
    computer: "Mi computadora",
    web: "En internet",
    money: "Cuentas y papeles",
    learn: "Aprender y mantener hábitos",
  },
  kinds: {
    ask: { tag: "Una vez", how: "Te pregunta los detalles en el chat y después lo hace." },
    routine: {
      tag: "Se repite",
      how: "Te pregunta los detalles en el chat y después sugiere una rutina para que la apruebes.",
    },
    watch: {
      tag: "Vigila",
      how: "Te pregunta los detalles en el chat y después sugiere cada cuánto revisar, para que lo apruebes.",
    },
  },
  needs: {
    browser: "su propio navegador",
    chrome: "tu Chrome, con tu sesión iniciada",
    files: "las carpetas que le indiques",
    desktop: "los programas de esta computadora, con tu permiso",
    tools: "un servicio que activaste en Herramientas, como el correo o el calendario",
  },
  items: {
    morningBrief: {
      title: "Un resumen cada mañana",
      how: "Tu calendario del día y los correos que importan, en pocas líneas.",
      start:
        "Quiero un resumen corto cada mañana: qué tengo en el calendario y qué correos me necesitan.",
    },
    inboxSort: {
      title: "Ordenar mi correo",
      how: "Separa lo que necesita respuesta y deja las respuestas en borrador para que las revises.",
      start:
        "Ayúdame a ordenar mi correo: muéstrame lo que necesita respuesta y deja las respuestas en borrador para que yo las revise.",
    },
    meetingPrep: {
      title: "Prepararme para una reunión",
      how: "Quién va a estar, qué se habló antes y qué llevar, en un solo documento.",
      start:
        "Tengo una reunión pronto y quiero llegar preparado: quién va a estar, qué se habló antes y qué debo llevar.",
    },
    weekPlan: {
      title: "Planear mi semana",
      how: "Cada lunes, un plan con los plazos y lo que va primero.",
      start: "Quiero un plan de mi semana cada lunes, con mis plazos y lo que va primero.",
    },
    remindMe: {
      title: "Recordarme algo",
      how: "Un mensaje en el chat a la hora que elijas.",
      start: "Quiero que me recuerdes algo a una hora fija.",
    },
    tidyFolder: {
      title: "Ordenar una carpeta",
      how: "Muestra el plan antes y después separa los archivos por tipo y fecha.",
      start:
        "Quiero ordenar una carpeta de esta computadora. Muéstrame el plan antes de mover nada.",
    },
    findFile: {
      title: "Encontrar un archivo",
      how: "Dile lo que recuerdas: busca en las carpetas que le indiques.",
      start: "Estoy buscando un archivo y solo recuerdo una parte. Ayúdame a encontrarlo.",
    },
    renameBatch: {
      title: "Renombrar muchos archivos a la vez",
      how: "Fotos, escaneos, descargas: una regla de nombre, mostrada antes de aplicarla.",
      start:
        "Tengo muchos archivos para renombrar con una sola regla. Muéstrame cómo quedarán los nombres antes de cambiarlos.",
    },
    folderCheck: {
      title: "Revisar una carpeta cada semana",
      how: "Qué entró, qué cambió y qué está ocupando espacio.",
      start:
        "Quiero una revisión de una carpeta cada semana: qué entró, qué cambió y qué ocupa más espacio.",
    },
    appChore: {
      title: "Una tarea repetida en un programa",
      how: "Explícala una vez: hace los pasos en el programa mientras tú miras.",
      start:
        "Hay una tarea repetida que hago en un programa de esta computadora y quiero que la hagas por mí.",
    },
    research: {
      title: "Investigar un tema",
      how: "Lee varias fuentes y escribe un informe con los enlaces.",
      start: "Quiero que investigues un tema y me escribas un informe con las fuentes.",
    },
    priceWatch: {
      title: "Vigilar un precio",
      how: "Revisa la página cada cierto tiempo y avisa cuando el precio baje.",
      start: "Quiero que vigiles el precio de algo y me avises cuando baje.",
    },
    pageWatch: {
      title: "Avisarme cuando una página cambie",
      how: "Una vacante, una convocatoria, entradas: vuelve a mirar y cuenta qué hay de nuevo.",
      start:
        "Quiero saber cuando una página cambie. Mírala cada cierto tiempo y cuéntame qué hay de nuevo.",
    },
    compare: {
      title: "Comparar antes de comprar",
      how: "Una tabla con las opciones, los precios y lo que las distingue.",
      start:
        "Voy a comprar algo y quiero una comparación de las opciones, con los precios y lo que las distingue.",
    },
    tripPlan: {
      title: "Planear un viaje",
      how: "Un itinerario con horarios, lugares y cuánto debería costar.",
      start:
        "Ayúdame a planear un viaje: un itinerario con horarios, lugares y cuánto debería costar.",
    },
    invoices: {
      title: "Reunir las facturas del mes",
      how: "Las junta en una carpeta y las lista en una hoja de cálculo.",
      start:
        "Quiero las facturas y los recibos del mes reunidos en una carpeta y listados en una hoja de cálculo.",
    },
    billsDue: {
      title: "Cuentas por vencer",
      how: "Cada semana, lo que vence en los próximos días y cuánto es.",
      start:
        "Quiero una lista cada semana de las cuentas que están por vencer, con las fechas y los montos.",
    },
    statement: {
      title: "Entender un estado de cuenta",
      how: "Dale el archivo: agrupa los gastos y muestra adónde se fue el dinero.",
      start:
        "Tengo un estado de cuenta del banco o de la tarjeta y quiero entender adónde se fue el dinero.",
    },
    subscriptions: {
      title: "Listar mis suscripciones",
      how: "Lo que pagas cada mes, cuánto suma y qué podría irse.",
      start: "Quiero una lista de lo que pago cada mes, cuánto suma y qué podría cancelar.",
    },
    formFill: {
      title: "Llenar un formulario pesado",
      how: "En tu Chrome, con tu cuenta. Se detiene antes de enviar para que revises.",
      start:
        "Tengo un formulario largo para llenar en un sitio. Llénalo conmigo y detente antes de enviar, para que yo revise.",
    },
    language: {
      title: "Practicar un idioma",
      how: "Una conversación corta cada día, con tus errores explicados al final.",
      start:
        "Quiero practicar un idioma un poco cada día, con una conversación corta y mis errores explicados.",
    },
    studyPlan: {
      title: "Un plan de estudio",
      how: "El tema dividido en semanas, con qué repasar y cuándo.",
      start: "Quiero un plan de estudio de un tema, dividido en semanas, con qué repasar y cuándo.",
    },
    summarize: {
      title: "Resumir un texto largo",
      how: "Los puntos principales primero, después lo que vale la pena leer entero.",
      start:
        "Tengo un texto largo y quiero los puntos principales, y lo que vale la pena leer entero.",
    },
    habit: {
      title: "Mantener un hábito",
      how: "Pregunta cómo te fue los días que elijas y lleva la cuenta.",
      start:
        "Quiero mantener un hábito. Pregúntame cómo me fue los días que acordemos y lleva la cuenta.",
    },
    draft: {
      title: "Escribir un documento",
      how: "Una primera versión para que la leas aquí, la cambies y la guardes.",
      start: "Necesito escribir un documento y quiero una primera versión tuya para revisarla.",
    },
  },
};

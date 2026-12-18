// La política de privacidad del sitio (spec 39.7).

import type { SiteMessages } from "../en/site";

export const sitePolicy: SiteMessages["policy"] = {
  meta: {
    title: "Política de privacidad · Botloft",
    description:
      "Qué guarda Botloft, qué puede y qué no puede ver su servidor, y qué hace con el inicio de sesión de Google.",
  },
  title: "Política de privacidad",
  updated: "Actualizada el 18 de diciembre de 2026",
  lead: "Botloft funciona en tu computadora. Esta página dice qué sale de ella, qué guarda nuestro servidor, qué no puede ver el servidor y cómo borrarlo todo.",
  sections: {
    who: {
      title: "Quiénes somos",
      body: [
        "Botloft es un proyecto independiente de Phelipe Lorran, con el código público en [GitHub](https://github.com/httpsphl/botloft). “Nosotros”, en esta página, quiere decir el proyecto y el servidor de la cuenta que mantiene en botloft.comitium.com.br. Botloft no está vinculado con Anthropic, Google ni OpenAI.",
      ],
    },
    computer: {
      title: "En tu computadora",
      body: [
        "Tus agentes, sus conversaciones, archivos, memoria y claves viven en la carpeta de Botloft en tu computadora. Botloft no tiene telemetría, anuncios ni rastreo.",
        "Además de tu cuenta, usa la red para buscar actualizaciones (en GitHub) y para el trabajo de tus agentes: lo que envían al motor que elegiste (Claude Code, Antigravity o Codex), según los términos de ese proveedor, y los sitios y herramientas que usan.",
        "Un informe de problema o un mensaje al soporte solo sale de tu computadora cuando haces clic en Enviar, y puedes leer el texto completo antes. Lleva la versión de Botloft, tu sistema, tu idioma, el tema de la app, la versión de Claude Code, el tipo de página que tenías abierta (nunca su nombre), la hora, lo que falló (texto técnico), lo que escribiste y el correo de tu cuenta, para poder responderte. Botloft no incluye conversaciones, archivos ni claves; el texto técnico de un error puede, raras veces, repetir algo que estaba en tu pantalla, y por eso puedes leerlo todo antes de enviar.",
      ],
    },
    account: {
      title: "Tu cuenta",
      body: [
        "Botloft te pide que inicies sesión, con Google o con un enlace enviado por correo, para que tus agentes vuelvan en cualquier computadora que uses. El servidor guarda:",
        "Nunca guarda una contraseña: no hay contraseña.",
      ],
      list: [
        "tu correo, y el nombre y la foto que le des a la cuenta (con Google, para empezar, tu nombre y tu foto de Google);",
        "con Google, el número que distingue una cuenta de Google de otra, para que la misma persona siempre entre en la misma cuenta;",
        "las computadoras y teléfonos en los que iniciaste sesión, con su nombre y cuándo se usó cada uno por última vez;",
        "copias ligeras de tus equipos, agentes, ajustes, rutinas, logotipos y memoria, selladas en tu computadora, con su tamaño, su fecha y la computadora que las envió (las conversaciones y los archivos no van en ellas);",
        "una huella corta de la clave de tus copias, nunca la clave, y, si creaste un código de recuperación, la clave sellada con ese código;",
        "mientras una computadora nueva le pide la clave a una de las tuyas, el pedido y su respuesta sellada, durante 10 minutos como máximo.",
      ],
    },
    sealed: {
      title: "Lo que el servidor no puede ver",
      body: [
        "Cada copia se sella en tu computadora con la clave de tu cuenta antes de enviarse. Esa clave se queda en tus computadoras, en una carpeta oculta de tu propio Google Drive (si inicias sesión con Google) o en un código de recuperación que solo tú tienes. El servidor nunca la recibe, así que no puede abrir tus copias, y tampoco podría quien se apoderara del servidor.",
        "Cuando una computadora nueva pide la clave, las dos computadoras muestran el mismo código de seis dígitos. Un pedido falso, o cambiado en el camino, mostraría un código que no coincide.",
      ],
    },
    google: {
      title: "Iniciar sesión con Google",
      body: [
        "Si eliges Google, Botloft le pide a Google tu nombre, tu correo y tu foto, y permiso para guardar archivos en una carpeta oculta de tu Google Drive que solo Botloft usa (la carpeta de datos de la app). No puede ver ningún otro archivo de tu Drive.",
        "Botloft guarda allí la clave de tus copias, para que una computadora nueva en la que inicies sesión pueda abrirlas. Tu nombre y tu foto aparecen en Botloft y en tus otras computadoras; tu correo identifica tu cuenta.",
        "Si pides una copia de seguridad completa, va a una carpeta oculta como esa: tus agentes, sus conversaciones, archivos y memoria, sellados en tu computadora con la clave de tus copias antes de salir. Cada copia completa lleva el nombre de la computadora que la hizo y la fecha. En la página de Google eliges qué cuenta de Google guarda las copias. Puede ser otra distinta de tu cuenta de Botloft, y una cuenta creada con correo también puede usarla; a esa cuenta de Google Botloft solo le pide el correo y esa carpeta.",
        "Tu computadora habla directamente con Google. Nuestro servidor solo recibe la prueba firmada por Google de quién eres, y la verifica. Nunca ve tu Drive, ni tus copias completas, ni el acceso que Google le da a tu computadora. Ese acceso queda solo en la memoria de tu computadora, durante una hora como máximo, y nunca se guarda.",
        "El uso y la transferencia, por parte de Botloft, de la información recibida de las API de Google a cualquier otra app cumplirán la [Política de Datos del Usuario de los Servicios de API de Google](https://developers.google.com/terms/api-services-user-data-policy), incluidos los requisitos de Uso Limitado. No la vendemos, no la usamos para anuncios y no dejamos que nadie la lea.",
        "Puedes quitarle el acceso a Botloft cuando quieras en [tu Cuenta de Google](https://myaccount.google.com/connections). Cada copia completa se puede borrar en Botloft, en Ajustes, Historial y copias. Para borrar de una vez la clave y todas las copias completas, elige “Eliminar datos ocultos de la app” para Botloft en la configuración de Google Drive, en “Administrar apps”.",
      ],
    },
    phone: {
      title: "Tu teléfono",
      body: [
        "Si conectas un teléfono, lo que él y tu computadora se dicen pasa por el servidor sellado de extremo a extremo: el servidor no puede leerlo, solo ve cuándo hablan y cuánto. Los archivos que envía tu teléfono esperan en el servidor, sellados, hasta que tu computadora los recoge, durante 2 horas como máximo. Los avisos llegan a tu teléfono por el servicio push de su navegador y no llevan contenido.",
      ],
    },
    others: {
      title: "Quién más participa",
      body: [
        "Cada uno de estos ve solo lo que necesita para su parte, según sus propios términos de privacidad:",
        "No compartimos nada más con nadie y nunca vendemos datos.",
      ],
      list: [
        "Hostinger mantiene la máquina en la que funciona el servidor;",
        "Cloudflare lleva el tráfico del sitio y guarda las copias selladas y los archivos del teléfono;",
        "Resend entrega los correos de inicio de sesión y de confirmación, y lleva a nuestro buzón de correo los informes de problema y los mensajes al soporte que nos envías;",
        "Google, si inicias sesión con Google o haces una copia completa en tu Drive, y porque nuestro buzón de correo, donde llegan los informes de problema y los mensajes al soporte, está en Gmail;",
        "GitHub aloja el código, las descargas y las actualizaciones.",
      ],
    },
    keep: {
      title: "Cuánto tiempo lo guardamos",
      body: [
        "Tu cuenta se queda hasta que la borres. Guarda sus 5 copias más nuevas: cada nueva quita la más antigua. Tu Drive guarda las 3 copias completas más nuevas: cada nueva quita la más antigua. Son tuyas y se quedan allí hasta que las borres, aunque borres la cuenta. El proxy delante del servidor guarda la IP de quien visita durante 7 días, para frenar abusos.",
        "Borrar la cuenta, en los Ajustes de Botloft, en Cuenta, envía una confirmación a tu correo. Confirmar borra de una vez la cuenta, sus computadoras y teléfonos y todas las copias. Cerrar sesión en una computadora quita solo el acceso de esa computadora; sus agentes se quedan en ella.",
        "Un informe de problema o un mensaje al soporte no se guarda en el servidor: va por correo a la bandeja de entrada del equipo de Botloft, en Gmail, donde queda para poder responderte. El servidor guarda solo la cuenta de cuántos se enviaron, sin el texto, durante alrededor de un día.",
      ],
    },
    site: {
      title: "Este sitio",
      body: [
        "Este sitio no tiene cookies, contador de visitas ni nada de otras empresas. Tu navegador solo recuerda el idioma que elegiste.",
      ],
    },
    choices: {
      title: "Tus opciones",
      body: [
        "En Botloft puedes cambiar tu nombre y tu foto, ver las computadoras y teléfonos de tu cuenta y quitar cualquiera, y borrar la cuenta con todo lo que tiene. También puedes pedirnos qué guardamos sobre ti, una copia de eso, o que lo corrijamos o borremos, vivas donde vivas.",
      ],
    },
    changes: {
      title: "Cambios",
      body: [
        "Cuando esta página cambia, la fecha de arriba también cambia. Un cambio en lo que guardamos también se cuenta en las notas de la versión.",
      ],
    },
    contact: {
      title: "Contacto",
      body: [
        "Escríbenos en un [issue en GitHub](https://github.com/httpsphl/botloft/issues) o, para algo privado, en un [informe privado](https://github.com/httpsphl/botloft/security/advisories/new). También puedes escribirnos desde la app, en Configuración > Soporte.",
      ],
    },
  },
  back: "Volver a Botloft",
};

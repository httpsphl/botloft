import type { Messages } from "../en";

export const phoneCreate: Messages["phoneCreate"] = {
  newAgent: "Nuevo agente",
  newRoutine: "Nueva rutina",
  crew: "Equipo",
  noCrew: "Ninguno (un asistente)",
  color: "Color",
  colorAuto: "Cualquiera",
  create: "Crear",
  creating: "Creando…",
  needsPin:
    "Con un PIN en este teléfono, también podrías crear agentes y rutinas desde aquí. Activa el PIN en Más.",
  offHere:
    "Tu computadora está configurada para que este teléfono no cree agentes ni rutinas. Puedes cambiarlo allí.",
  failed: {
    invalid: "Revisa lo que completaste.",
    rate_limited: "Demasiados a la vez. Espera un minuto y vuelve a intentarlo.",
    needs_pin: "Esto necesita los poderes del PIN. Activa el PIN en Más.",
    failed: "No se pudo crear. Vuelve a intentarlo.",
  },
  made: (name) => `${name} está listo`,
};

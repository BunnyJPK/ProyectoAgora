import { createClient } from "./server";
import { codigoDesconocido, duplicada, esUuid, resultado } from "../acceso/entrada";

export class ErrorAcceso extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

export async function autorizarEvento(eventoId, cuentaEsperada) {
  if (!esUuid(eventoId)) throw new ErrorAcceso(400, "El evento no es válido.");
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error && error.status >= 500) throw new ErrorAcceso(503, "No se pudo verificar la sesión.");
  if (!user || error) throw new ErrorAcceso(401, "Inicia sesión para continuar.");
  if (cuentaEsperada && cuentaEsperada !== user.id) {
    throw new ErrorAcceso(403, "La sesión corresponde a otro organizador.");
  }
  const consulta = await supabase.from("eventos").select("id")
    .eq("id", eventoId).eq("organizador_id", user.id).maybeSingle();
  if (consulta.error) throw new ErrorAcceso(503, "No se pudo consultar el evento.");
  if (!consulta.data) throw new ErrorAcceso(403, "No tienes acceso a este evento.");
  return { supabase, usuarioId: user.id };
}

export async function procesarEntrada(eventoId, operacion) {
  const { usuarioId, codigoQR, asistenteId, operacionId, registradoEn, origen } = operacion ?? {};
  if (!esUuid(operacionId) || !esUuid(codigoQR) || (asistenteId != null && !esUuid(asistenteId)) ||
      (usuarioId != null && !esUuid(usuarioId)) || !["online", "offline"].includes(origen) ||
      typeof registradoEn !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(registradoEn) ||
      !Number.isFinite(Date.parse(registradoEn))) {
    throw new ErrorAcceso(400, "Revisa el código y los datos de la entrada.");
  }

  const { supabase } = await autorizarEvento(eventoId, usuarioId);
  const identificar = await supabase.from("asistentes").select("id, nombre_completo, correo")
    .eq("evento_id", eventoId).eq("qr_token", codigoQR).maybeSingle();
  if (identificar.error) throw new ErrorAcceso(503, "No se pudo validar la acreditación.");
  const asistente = identificar.data;
  if (!asistente || (asistenteId && asistenteId !== asistente.id)) {
    return { ...codigoDesconocido(), resolucion: "rechazada", operacionId };
  }
  const persona = { nombre: asistente.nombre_completo, correo: asistente.correo };
  const confirmacion = resultado("success", "Acceso registrado", "La entrada se registró correctamente.",
    { ...persona, resolucion: "confirmada", operacionId });

  // Las restricciones únicas arbitran incluso dos peticiones simultáneas.
  const { error } = await supabase.from("checkins").insert({
    evento_id: eventoId, asistente_id: asistente.id, operacion_id: operacionId,
    registrado_en: registradoEn, origen,
  });
  if (!error) return confirmacion;
  if (error.code !== "23505") throw new ErrorAcceso(503, "No se pudo confirmar la entrada.");

  const previa = await supabase.from("checkins").select("operacion_id")
    .eq("evento_id", eventoId).eq("asistente_id", asistente.id).maybeSingle();
  if (previa.error) throw new ErrorAcceso(503, "No se pudo comprobar la entrada anterior.");
  if (previa.data?.operacion_id === operacionId) return confirmacion;
  if (previa.data) return { ...duplicada(persona), resolucion: "duplicada", operacionId };
  return resultado("warning", "Operación en conflicto", "El identificador ya pertenece a otra entrada.",
    { resolucion: "rechazada", operacionId });
}

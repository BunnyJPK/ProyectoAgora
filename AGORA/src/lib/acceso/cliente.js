import { codigoDesconocido, esUuid, resultado } from "./entrada";
import { guardarCatalogo, pendientesDeUsuario, reservarEntrada, confirmarRespuesta } from "./almacen";

const enCurso = new Map();
const preparando = new Map();

function ruta(eventoId) {
  return "/api/eventos/" + encodeURIComponent(eventoId) + "/acceso";
}

async function consultar(url, opciones) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { ...opciones, cache: "no-store", credentials: "same-origin", signal: controller.signal });
    const datos = await res.json();
    if (!res.ok) {
      const error = new Error(datos.descripcion || "No se pudo contactar con el servidor.");
      error.status = res.status;
      throw error;
    }
    return datos;
  } finally {
    clearTimeout(timeout);
  }
}

export function prepararEvento(usuarioId, eventoId) {
  const clave = usuarioId + "/" + eventoId;
  if (preparando.has(clave)) return preparando.get(clave);
  const iniciadoEn = Date.now();
  const trabajo = (async () => {
    const datos = await consultar(ruta(eventoId));
    if (datos.usuarioId !== usuarioId || datos.eventoId !== eventoId || !Array.isArray(datos.asistentes)) {
      throw new Error("El catálogo recibido no corresponde a tu cuenta o al evento.");
    }
    await guardarCatalogo(usuarioId, eventoId, datos.asistentes, iniciadoEn);
    return datos.asistentes.length;
  })().finally(() => preparando.delete(clave));
  preparando.set(clave, trabajo);
  return trabajo;
}

async function enviar(entrada) {
  const { usuarioId, operacionId, codigoQR, asistenteId, registradoEn, origen } = entrada;
  const respuesta = await consultar(ruta(entrada.eventoId), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuarioId, operacionId, codigoQR, asistenteId, registradoEn, origen }),
  });
  if (respuesta.operacionId !== operacionId || !["confirmada", "duplicada", "rechazada"].includes(respuesta.resolucion)) {
    throw new Error("El servidor no confirmó esta operación.");
  }
  return respuesta;
}

export async function registrarLectura(usuarioId, eventoId, valor) {
  const codigoQR = String(valor ?? "").trim().toLowerCase();
  if (!esUuid(codigoQR)) return resultado("error", "Código inválido", "Revisa el código de la acreditación.");
  const online = navigator.onLine;
  const operacion = { usuarioId, eventoId, codigoQR, operacionId: crypto.randomUUID(),
    registradoEn: new Date().toISOString(), origen: online ? "online" : "offline" };
  let local;
  try {
    local = await reservarEntrada(operacion);
  } catch {
    if (!online) return resultado("error", "No se pudo guardar la entrada", "Comprueba el almacenamiento del navegador y vuelve a escanear.");
  }
  if (local?.respuesta) return local.respuesta;
  if (online) {
    try {
      const respuesta = await enviar(local?.entrada ?? operacion);
      if (local?.entrada) await confirmarRespuesta(local.entrada, respuesta);
      return respuesta;
    } catch (error) {
      if (error.status && error.status < 500) {
        return resultado("error", "No se pudo confirmar la entrada",
          error.message + (local?.entrada ? " La operación sigue pendiente en este dispositivo." : ""));
      }
      if (!local?.entrada && !local?.motivo) {
        return resultado("error", "No se pudo confirmar la entrada", "Reintenta cuando haya conexión.");
      }
    }
  }
  if (local?.entrada) {
    return resultado("success", "Entrada guardada en el dispositivo", "Pendiente de confirmar con el servidor.", local.detalle);
  }
  if (local?.motivo === "desconocido") {
    return { ...codigoDesconocido(), descripcion: "Este código no aparece en la lista guardada del evento." };
  }
  return resultado("error", "Lista local no disponible", "Abre Check-in con conexión para descargar la lista de este evento.");
}

export function sincronizarUsuario(usuarioId) {
  if (enCurso.has(usuarioId)) return enCurso.get(usuarioId);
  const trabajo = (async () => {
    const pendientes = await pendientesDeUsuario(usuarioId);
    let fallo;
    for (const entrada of pendientes) {
      try {
        const respuesta = await enviar(entrada);
        await confirmarRespuesta(entrada, respuesta);
      } catch (error) {
        fallo = error;
        if (!error.status || error.status === 401) break;
        // Un evento inaccesible no impide confirmar las entradas de otro evento.
      }
    }
    if (fallo) throw fallo;
    return pendientes.length;
  })().finally(() => enCurso.delete(usuarioId));
  enCurso.set(usuarioId, trabajo);
  return trabajo;
}

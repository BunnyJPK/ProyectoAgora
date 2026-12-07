import { openDB } from "idb";
import { duplicada } from "./entrada";

const TABLAS = ["catalogos", "asistentes", "operaciones"];
const CAMBIO = "agora-acceso-cambio";
let conexion;
let canal;

function abrir() {
  if (!conexion) {
    conexion = openDB("agora-acceso", 1, {
      upgrade(db) {
        const catalogos = db.createObjectStore("catalogos", { keyPath: ["usuarioId", "eventoId"] });
        catalogos.createIndex("usuario", "usuarioId");
        const asistentes = db.createObjectStore("asistentes", { keyPath: ["usuarioId", "eventoId", "qrToken"] });
        asistentes.createIndex("evento", ["usuarioId", "eventoId"]);
        asistentes.createIndex("usuario", "usuarioId");
        const operaciones = db.createObjectStore("operaciones", { keyPath: "operacionId" });
        operaciones.createIndex("evento", ["usuarioId", "eventoId"]);
        operaciones.createIndex("pendientes", ["usuarioId", "estado"]);
        operaciones.createIndex("persona", ["usuarioId", "eventoId", "asistenteId"]);
      },
      blocking() {
        conexion?.then(db => db.close());
        conexion = undefined;
      },
      terminated() { conexion = undefined; },
    }).catch(error => { conexion = undefined; throw error; });
  }
  return conexion;
}

function escucharPestanas() {
  if (!canal && typeof BroadcastChannel !== "undefined") {
    canal = new BroadcastChannel(CAMBIO);
    canal.onmessage = () => window.dispatchEvent(new Event(CAMBIO));
  }
}

function avisar() {
  escucharPestanas();
  window.dispatchEvent(new Event(CAMBIO));
  canal?.postMessage(null);
}

export function alCambiarDatos(fn) {
  escucharPestanas();
  window.addEventListener(CAMBIO, fn);
  return () => window.removeEventListener(CAMBIO, fn);
}

export async function guardarCatalogo(usuarioId, eventoId, lista, iniciadoEn) {
  const db = await abrir();
  const tx = db.transaction(["catalogos", "asistentes"], "readwrite");
  const catalogos = tx.objectStore("catalogos");
  const personas = tx.objectStore("asistentes");
  const clave = [usuarioId, eventoId];
  const anterior = await catalogos.get(clave);
  if (anterior?.iniciadoEn > iniciadoEn) return tx.done;

  const previos = await personas.index("evento").getAll(clave);
  const presentes = new Set(previos.filter(x => x.presente).map(x => x.id));
  const tokens = new Set(lista.map(x => x.qrToken));
  const escrituras = previos.filter(x => !tokens.has(x.qrToken))
    .map(x => personas.delete([usuarioId, eventoId, x.qrToken]));
  for (const persona of lista) {
    escrituras.push(personas.put({ usuarioId, eventoId, ...persona, presente: persona.presente || presentes.has(persona.id) }));
  }
  escrituras.push(catalogos.put({ ...anterior, usuarioId, eventoId, iniciadoEn,
    preparadoEn: new Date().toISOString() }));
  await Promise.all([...escrituras, tx.done]);
  avisar();
}

export async function leerEventoLocal(usuarioId, eventoId) {
  const tx = (await abrir()).transaction(TABLAS);
  const clave = [usuarioId, eventoId];
  const [catalogo, personas, operaciones] = await Promise.all([
    tx.objectStore("catalogos").get(clave),
    tx.objectStore("asistentes").index("evento").getAll(clave),
    tx.objectStore("operaciones").index("evento").getAll(clave),
  ]);
  const pendientes = operaciones.filter(x => x.estado === "pendiente");
  const porPersona = new Set(pendientes.map(x => x.asistenteId));
  const asistentes = personas.map(x => ({ ...x, pendiente: porPersona.has(x.id), presente: x.presente || porPersona.has(x.id) }));
  return { catalogo, asistentes, pendientes: pendientes.length, conflictos: operaciones.filter(x => x.estado === "conflicto") };
}

export async function reservarEntrada(operacion) {
  const { usuarioId, eventoId, codigoQR } = operacion;
  const tx = (await abrir()).transaction(TABLAS, "readwrite");
  const catalogo = await tx.objectStore("catalogos").get([usuarioId, eventoId]);
  if (!catalogo) return { motivo: "sin-lista" };
  const persona = await tx.objectStore("asistentes").get([usuarioId, eventoId, codigoQR]);
  if (!persona || persona.inhabilitado) return { motivo: "desconocido" };
  const operaciones = tx.objectStore("operaciones");
  const anteriores = await operaciones.index("persona").getAll([usuarioId, eventoId, persona.id]);
  const detalle = { nombre: persona.nombre, correo: persona.correo };
  if (persona.presente || anteriores.some(x => x.estado === "pendiente")) {
    return { motivo: "duplicada", respuesta: duplicada(detalle) };
  }
  // La operación pendiente también constituye la marca local de asistencia.
  const entrada = { ...operacion, asistenteId: persona.id, nombre: persona.nombre, estado: "pendiente" };
  await Promise.all([operaciones.add(entrada), tx.done]);
  avisar();
  return { entrada, detalle };
}

export async function pendientesDeUsuario(usuarioId) {
  const db = await abrir();
  return db.getAllFromIndex("operaciones", "pendientes", [usuarioId, "pendiente"]);
}

export async function confirmarRespuesta(entrada, respuesta) {
  if (respuesta.operacionId !== entrada.operacionId ||
      !["confirmada", "duplicada", "rechazada"].includes(respuesta.resolucion)) return false;
  const db = await abrir();
  const tx = db.transaction(TABLAS, "readwrite");
  const operaciones = tx.objectStore("operaciones");
  const actual = await operaciones.get(entrada.operacionId);
  if (!actual || actual.estado !== "pendiente" || actual.usuarioId !== entrada.usuarioId) return true;
  const clave = [actual.usuarioId, actual.eventoId];
  const personas = tx.objectStore("asistentes");
  const persona = await personas.get([...clave, actual.codigoQR]);
  const confirmada = respuesta.resolucion === "confirmada";
  const rechazada = respuesta.resolucion === "rechazada";
  const escrituras = [];
  if (persona?.id === actual.asistenteId) {
    escrituras.push(personas.put({ ...persona, presente: persona.presente || !rechazada, inhabilitado: rechazada }));
  }
  if (confirmada) escrituras.push(operaciones.delete(actual.operacionId));
  else escrituras.push(operaciones.put({ ...actual, estado: "conflicto", detalle: respuesta.titulo }));
  const catalogos = tx.objectStore("catalogos");
  const catalogo = await catalogos.get(clave);
  if (catalogo) escrituras.push(catalogos.put({ ...catalogo, sincronizadoEn: new Date().toISOString() }));
  await Promise.all([...escrituras, tx.done]);
  avisar();
  return true;
}

export async function limpiarCatalogos(usuarioId) {
  if (!usuarioId || !("indexedDB" in window)) return;
  const db = await abrir();
  const tx = db.transaction(["catalogos", "asistentes"], "readwrite");
  for (const nombre of ["catalogos", "asistentes"]) {
    const tabla = tx.objectStore(nombre);
    const claves = await tabla.index("usuario").getAllKeys(usuarioId);
    await Promise.all(claves.map(clave => tabla.delete(clave)));
  }
  await tx.done;
  avisar();
}

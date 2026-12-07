// Wait for the service worker to finish deleting private snapshots before logout.
import { limpiarCatalogos } from "../../lib/acceso/almacen";

export async function limpiarCachePrivada(usuarioId) {
  // Las entradas pendientes quedan vinculadas a su cuenta hasta recibir confirmación.
  await limpiarCatalogos(usuarioId);
  const sw = navigator.serviceWorker?.controller;
  if (sw) {
    await new Promise((resolve, reject) => {
      const canal = new MessageChannel();
      const timeout = setTimeout(() => { canal.port1.close(); reject(new Error("Sin respuesta del SW")); }, 4000);
      canal.port1.onmessage = ({ data }) => {
        clearTimeout(timeout); canal.port1.close();
        data?.ok ? resolve() : reject(new Error("Error al limpiar caché"));
      };
      sw.postMessage({ type: "AGORA_CERRAR_SESION" }, [canal.port2]);
    });
  } else if ("caches" in window) {
    await Promise.all((await caches.keys()).filter(n => n.startsWith("agora-paginas-") || n.startsWith("agora-meta-")).map(n => caches.delete(n)));
  }
}

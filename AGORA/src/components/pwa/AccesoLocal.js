"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { alCambiarDatos, leerEventoLocal } from "../../lib/acceso/almacen";
import { sincronizarUsuario } from "../../lib/acceso/cliente";

const Cuenta = createContext(null);

export function AccesoLocal({ usuarioId, children }) {
  useEffect(() => {
    function sincronizar() {
      if (navigator.onLine && !document.hidden) sincronizarUsuario(usuarioId).catch(() => {});
    }
    sincronizar();
    window.addEventListener("online", sincronizar);
    window.addEventListener("pageshow", sincronizar);
    document.addEventListener("visibilitychange", sincronizar);
    // Una red Wi-Fi puede recuperar Internet sin generar otro evento "online".
    const intervalo = setInterval(sincronizar, 30000);
    return () => {
      clearInterval(intervalo);
      window.removeEventListener("online", sincronizar);
      window.removeEventListener("pageshow", sincronizar);
      document.removeEventListener("visibilitychange", sincronizar);
    };
  }, [usuarioId]);

  return <Cuenta.Provider value={usuarioId}>{children}</Cuenta.Provider>;
}

export function useEventoLocal(eventoId) {
  const usuarioId = useContext(Cuenta);
  const [datos, setDatos] = useState(null);
  const [enLinea, setEnLinea] = useState(null);
  useEffect(() => {
    let activa = true;
    let lectura = 0;
    function leer() {
      const actual = ++lectura;
      setEnLinea(navigator.onLine);
      leerEventoLocal(usuarioId, eventoId).then(copia => {
        if (activa && lectura === actual) setDatos({ ...copia, usuarioId, eventoId });
      }).catch(() => { if (activa && lectura === actual) setDatos(null); });
    }
    leer();
    const quitar = alCambiarDatos(leer);
    window.addEventListener("online", leer);
    window.addEventListener("offline", leer);
    return () => {
      activa = false;
      quitar();
      window.removeEventListener("online", leer);
      window.removeEventListener("offline", leer);
    };
  }, [usuarioId, eventoId]);
  return { usuarioId, enLinea, datos: datos?.usuarioId === usuarioId && datos?.eventoId === eventoId ? datos : null };
}

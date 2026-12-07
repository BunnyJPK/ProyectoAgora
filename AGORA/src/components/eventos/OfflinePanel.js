/* eslint-disable @next/next/no-html-link-for-pages -- navegación de documento para el Service Worker */
"use client";

import { useEffect, useState } from "react";
import { prepararEvento, sincronizarUsuario } from "../../lib/acceso/cliente";
import { useEventoLocal } from "../pwa/AccesoLocal";
import EventPageHeader from "./EventPageHeader";

export default function OfflinePanel({ evento }) {
  const { datos, usuarioId, enLinea } = useEventoLocal(evento.id);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState("");
  const [accesoListo, setAccesoListo] = useState(false);
  const [baseOffline, setBaseOffline] = useState("comprobando");
  const [numeroPantallas, setNumeroPantallas] = useState(null);

  async function ejecutar(accion) {
    setOcupado(accion);
    setAviso("");
    try {
      if (accion === "preparar") {
        const total = await prepararEvento(usuarioId, evento.id);
        setAviso("Lista actualizada con " + total + " asistentes.");
      } else {
        await sincronizarUsuario(usuarioId);
        setAviso("Consulta los resultados de las entradas sincronizadas.");
      }
    } catch (error) {
      setAviso(error.message || "No se pudo completar la operación. Vuelve a intentarlo con conexión.");
    } finally {
      setOcupado("");
    }
  }

  // COMPROBAR LA BASE PWA (SIN DESCARGAR DATOS DE ASISTENTES)
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("caches" in window)) {
      setBaseOffline("no-disponible");
      return;
    }

    let activo = true;

    const comprobar = async () => {
      // Consulta informativa. El guardado se hace SOLO al visitar cada ruta;
      // no requiere abrir esta pantalla ni pulsar nada.
      const controller = navigator.serviceWorker.controller;
      if (controller) {
        controller.postMessage({ type: "AGORA_ESTADO_PANTALLAS", id: "panel", rutaAcceso: "/eventos/" + evento.id + "/acceso" });
      }
      try {
        const registro = await navigator.serviceWorker.getRegistration("/");
        const respaldo = await caches.match("/offline.html");
        if (activo) {
          setBaseOffline(registro?.active && respaldo ? "lista" : "pendiente");
        }
      } catch {
        if (activo) setBaseOffline("no-disponible");
      }
    };

    const falloRegistro = () => setBaseOffline("no-disponible");
    const recibirMensaje = (e) => {
      if (e.data?.type === "AGORA_ESTADO_RESULTADO" && e.data.id === "panel") {
        if (activo) { setNumeroPantallas(e.data.rutas?.length ?? 0); setAccesoListo(Boolean(e.data.accesoListo)); }
      } else if (e.data?.type === "AGORA_VISITA_RESULTADO") {
        comprobar();
      }
    };

    comprobar();
    window.addEventListener("agora-sw-listo", comprobar);
    window.addEventListener("agora-sw-error", falloRegistro);
    navigator.serviceWorker.addEventListener("controllerchange", comprobar);
    navigator.serviceWorker.addEventListener("message", recibirMensaje);

    return () => {
      activo = false;
      window.removeEventListener("agora-sw-listo", comprobar);
      window.removeEventListener("agora-sw-error", falloRegistro);
      navigator.serviceWorker.removeEventListener("controllerchange", comprobar);
      navigator.serviceWorker.removeEventListener("message", recibirMensaje);
    };
  }, [evento.id]);

  const rutaEvento = `/eventos/${encodeURIComponent(evento.id)}`;

  return (
    <section className="max-w-[1060px] motion-safe:animate-[aparecer_0.35s_ease-out_both]">
      <EventPageHeader
        evento={evento}
        titulo="Modo offline"
        descripcion="Consulta la interfaz de las pantallas que ya visitaste, aunque pierdas la conexión."
      />

      <div className="mt-9 rounded-[22px] bg-white p-5 shadow-[0_11px_28px_rgba(57,5,31,0.045)] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ciruela">Estado de conexión</h2>
            <p className="mt-2 text-[13px] leading-6 text-[#927986]">
              Información del dispositivo que estás utilizando.
            </p>
          </div>
          {enLinea === null ? (
            <span role="status" className="inline-flex items-center gap-2 rounded-full bg-[#f7f2f3] px-4 py-2 text-xs font-bold text-[#806674]">
              <i className="icon-spin1" aria-hidden="true" /> Comprobando red
            </span>
          ) : enLinea ? (
            <span role="status" className="inline-flex items-center gap-2 rounded-full bg-green-50 px-4 py-2 text-xs font-bold text-green-800">
              <i className="icon-ok-circled" aria-hidden="true" /> Red detectada
            </span>
          ) : (
            <span role="status" className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900">
              <i className="icon-attention" aria-hidden="true" /> Sin conexión detectada
            </span>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#eee4e8] pt-5">
          <div>
            <h3 className="text-sm font-semibold text-ciruela">Archivos básicos de ÁGORA</h3>
            <p className="mt-1 text-[13px] text-[#927986]">
              Al visitar una sección con Internet, se guarda automáticamente una copia de su pantalla real y sus recursos.
            </p>
          </div>
          <span role="status" className="text-xs font-semibold text-ciruela">
            {baseOffline === "lista"
              ? (numeroPantallas === null ? "Service Worker activo" : `${numeroPantallas} pantalla(s) visitada(s) guardada(s)`)
              : baseOffline === "comprobando"
                ? "Comprobando..."
                : baseOffline === "pendiente"
                  ? "Pendiente de instalar"
                  : "No disponible"}
          </span>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 lg:items-stretch">
        <article className="min-w-0 rounded-[22px] bg-white p-5 shadow-[0_11px_28px_rgba(57,5,31,0.045)] sm:p-8">
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#fff0ed] text-2xl text-ciruela" aria-hidden="true">
              <i className="icon-download" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-ciruela">Preparar dispositivo</h2>
              <p className="mt-2 text-[13px] leading-6 text-[#927986]">
                Antes del evento, descarga la lista de asistentes y los datos necesarios para verificar sus QR.
              </p>
            </div>
          </div>

          <dl className="mt-7 divide-y divide-[#eee4e8] rounded-xl border border-[#eee4e8] px-4 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-4 text-[13px]">
              <dt className="text-[#806674]">Lista local</dt>
              <dd className="font-semibold text-ciruela">{datos?.catalogo ? datos.asistentes.length + " asistentes" : "Sin preparar"}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-4 text-[13px]">
              <dt className="text-[#806674]">Última preparación</dt>
              <dd className="font-semibold text-[#927986]">{datos?.catalogo?.preparadoEn ? new Date(datos.catalogo.preparadoEn).toLocaleString("es-MX") : "—"}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={() => ejecutar("preparar")}
            disabled={!enLinea || Boolean(ocupado)}
            className="mt-7 inline-flex min-h-11 w-full disabled:cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-coral px-5 text-sm font-semibold text-white disabled:opacity-60"
          >
            <i className="icon-download" aria-hidden="true" />
            {ocupado === "preparar" ? "Actualizando…" : datos?.catalogo ? "Actualizar lista" : "Preparar este dispositivo"}
          </button>
          {datos?.catalogo && <p className="mt-3 text-xs text-[#805d6c]" role="status">
            {accesoListo ? "Dispositivo preparado para check-in sin conexión." : "Lista guardada. Abre Check-in con conexión para tener esa pantalla disponible."}
          </p>}

        </article>

        <article className="min-w-0 rounded-[22px] bg-white p-5 shadow-[0_11px_28px_rgba(57,5,31,0.045)] sm:p-8">
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#f7f2f3] text-2xl text-ciruela" aria-hidden="true">
              <i className="icon-arrows-ccw" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-ciruela">Sincronizar entradas</h2>
              <p className="mt-2 text-[13px] leading-6 text-[#927986]">
                Las entradas realizadas sin internet se enviarán cuando el dispositivo recupere la conexión.
              </p>
            </div>
          </div>

          <dl className="mt-7 divide-y divide-[#eee4e8] rounded-xl border border-[#eee4e8] px-4 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-4 text-[13px]">
              <dt className="text-[#806674]">Entradas pendientes</dt>
              <dd className="font-semibold text-[#927986]">{datos?.pendientes ?? "—"}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-4 text-[13px]">
              <dt className="text-[#806674]">Última sincronización</dt>
              <dd className="font-semibold text-[#927986]">{datos?.catalogo?.sincronizadoEn ? new Date(datos.catalogo.sincronizadoEn).toLocaleString("es-MX") : "—"}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={() => ejecutar("sincronizar")}
            disabled={!enLinea || Boolean(ocupado) || !datos?.pendientes}
            className="mt-7 inline-flex min-h-11 w-full disabled:cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-[#e9dee1] px-5 text-sm font-semibold text-ciruela disabled:opacity-60"
          >
            <i className="icon-arrows-ccw" aria-hidden="true" />
            {ocupado === "sincronizar" ? "Sincronizando…" : "Sincronizar ahora"}
          </button>

        </article>
      </div>

      {aviso && <p role="status" className="mt-4 text-sm text-ciruela">{aviso}</p>}
      {datos?.conflictos.length > 0 && <div className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
        <strong>Entradas que requieren revisión</strong>
        <ul>{datos.conflictos.map(op => <li key={op.operacionId}>{op.nombre} · {op.detalle}</li>)}</ul>
      </div>}
      <div className="mt-6 rounded-[22px] border border-[#eee4e8] bg-[#fffaf8] p-5 sm:p-7">
        <h2 className="font-display text-base font-bold text-ciruela">Cómo utilizar el modo offline</h2>
        <ol className="mt-4 grid gap-4 text-[13px] leading-6 text-[#805d6c] sm:grid-cols-3 sm:gap-6">
          <li className="flex items-start gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ciruela text-xs font-bold text-white">1</span>
            Visita con Internet las pantallas que quieras consultar después. Se guardan automáticamente.
          </li>
          <li className="flex items-start gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ciruela text-xs font-bold text-white">2</span>
            Al abrir Check-in con conexión se guarda la lista del evento. Después puedes escanear sin internet.
          </li>
          <li className="flex items-start gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ciruela text-xs font-bold text-white">3</span>
            Al reconectar, mantén ÁGORA abierta hasta que el contador de pendientes llegue a cero. Borrar los datos del navegador elimina las entradas pendientes.
          </li>
        </ol>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-end gap-4">
        <a
          href={`${rutaEvento}/acceso`}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-ciruela px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
        >
          <i className="icon-qrcode" aria-hidden="true" />
          Ir a Check-in
        </a>
      </div>
    </section>
  );
}

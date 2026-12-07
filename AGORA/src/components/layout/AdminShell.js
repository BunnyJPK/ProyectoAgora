"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "./Sidebar";
import { AccesoLocal } from "../pwa/AccesoLocal";
import MobileHeader from "./MobileHeader";
import GsapReveal from "../ui/GsapReveal";

export default function AdminShell({ children, eventos, nombreOrganizador, usuarioId }) {
  const ruta = usePathname();

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !usuarioId || !ruta) return;
    // Only the current, mounted real page. No prefetch of other routes.
    function informarVisita() {
      const controller = navigator.serviceWorker.controller;
      if (!controller || !navigator.onLine) return;
      const actual = location.pathname + location.search;
      if (location.pathname !== ruta) return;
      const recursos = [
        ...performance.getEntriesByType("resource").map(r => r.name),
        ...Array.from(document.querySelectorAll('script[src], link[href], img[src]'), el => el.src || el.href),
      ];
      controller.postMessage({ type: "AGORA_VISITA_CONFIRMADA", usuarioId, ruta: actual, recursos });
    }
    informarVisita();
    window.addEventListener("load", informarVisita);
    window.addEventListener("agora-sw-listo", informarVisita);
    window.addEventListener("online", informarVisita);
    navigator.serviceWorker.addEventListener("controllerchange", informarVisita);
    return () => {
      window.removeEventListener("load", informarVisita);
      window.removeEventListener("agora-sw-listo", informarVisita);
      window.removeEventListener("online", informarVisita);
      navigator.serviceWorker.removeEventListener("controllerchange", informarVisita);
    };
  }, [ruta, usuarioId]);

  const [menuAbierto, setMenuAbierto] = useState(false);

  return (
    <div data-agora-pagina="admin" className="min-h-svh bg-hueso text-ciruela lg:flex">
      <MobileHeader abrirMenu={() => setMenuAbierto(true)} menuAbierto={menuAbierto} />
      {menuAbierto && (
        <button type="button" onClick={() => setMenuAbierto(false)}
          aria-label="Cerrar menú"
          className="fixed inset-0 z-40 cursor-pointer bg-black/55 lg:hidden" />
      )}
      <Sidebar usuarioId={usuarioId} menuAbierto={menuAbierto} cerrarMenu={() => setMenuAbierto(false)}
        ruta={ruta} eventos={eventos} nombreOrganizador={nombreOrganizador} />
      <main className="min-w-0 flex-1 px-5 pt-10 pb-16 sm:px-7 sm:pt-12 lg:px-[clamp(32px,6.25vw,90px)] lg:pt-[77px] lg:pb-[90px]">
        <AccesoLocal usuarioId={usuarioId}>
          <GsapReveal key={ruta} className="w-full">{children}</GsapReveal>
        </AccesoLocal>
      </main>
    </div>
  );
}

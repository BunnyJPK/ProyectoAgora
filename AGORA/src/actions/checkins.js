"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { procesarEntrada, ErrorAcceso } from "../lib/supabase/acceso";
import { resultado } from "../lib/acceso/entrada";

export async function registrarCheckin(eventoId, codigoQR) {
  try {
    const respuesta = await procesarEntrada(eventoId, {
      codigoQR: String(codigoQR ?? "").trim().toLowerCase(),
      operacionId: randomUUID(), registradoEn: new Date().toISOString(), origen: "online",
    });
    if (respuesta.resolucion === "confirmada") revalidatePath("/eventos", "layout");
    return respuesta;
  } catch (error) {
    return resultado("error", "No se pudo validar la entrada",
      error instanceof ErrorAcceso ? error.message : "Inténtalo nuevamente.");
  }
}

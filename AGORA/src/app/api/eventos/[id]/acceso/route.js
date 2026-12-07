import { revalidatePath } from "next/cache";
import { obtenerCatalogoDelEvento } from "../../../../../actions/registros";
import { ErrorAcceso, procesarEntrada } from "../../../../../lib/supabase/acceso";
import { esUuid, resultado } from "../../../../../lib/acceso/entrada";

export const dynamic = "force-dynamic";

function json(datos, status = 200) {
  return Response.json(datos, { status, headers: { "Cache-Control": "private, no-store" } });
}

function fallo(error) {
  const conocido = error instanceof ErrorAcceso;
  return json(resultado("error", "No se pudo completar la operación",
    conocido ? error.message : "No se pudo contactar con el servidor. Intenta de nuevo."),
    conocido ? error.status : 503);
}

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    return json(await obtenerCatalogoDelEvento(id));
  } catch (error) {
    return fallo(error);
  }
}

export async function POST(request, { params }) {
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      request.headers.get("sec-fetch-site") === "cross-site") {
    return json(resultado("error", "Solicitud no válida", "Abre el check-in desde ÁGORA."), 400);
  }
  const operacion = await request.json().catch(() => null);
  if (!esUuid(operacion?.usuarioId)) {
    return json(resultado("error", "Solicitud no válida", "Vuelve a abrir el evento desde tu cuenta."), 400);
  }
  try {
    const { id } = await params;
    const respuesta = await procesarEntrada(id, operacion);
    if (respuesta.resolucion === "confirmada") revalidatePath("/eventos", "layout");
    return json(respuesta);
  } catch (error) {
    return fallo(error);
  }
}

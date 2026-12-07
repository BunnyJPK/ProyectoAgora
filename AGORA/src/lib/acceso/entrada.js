export const esUuid = valor => typeof valor === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor);

export function resultado(estado, titulo, descripcion, extra = {}) {
  return { estado, titulo, descripcion, ...extra };
}

export function duplicada(persona) {
  return resultado("warning", "Entrada ya registrada", "Esta acreditación ya fue utilizada.", persona);
}

export function codigoDesconocido() {
  return resultado("error", "Acreditación no válida", "Este código no corresponde al evento seleccionado.");
}

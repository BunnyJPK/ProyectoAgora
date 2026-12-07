import jsQR from "jsqr";

// Se incluye en el paquete de Check-in para que funcione desde el primer escaneo offline.
export function iniciarLector(obtenerVideo, alDetectar) {
  const lienzo = document.createElement("canvas");
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });
  let detector = null;
  try {
    if (typeof BarcodeDetector !== "undefined") detector = new BarcodeDetector({ formats: ["qr_code"] });
  } catch { /* El lector de imagen funciona también sin la API nativa. */ }

  let terminado = false;
  let timer;
  async function leer() {
    const video = obtenerVideo();
    if (video && video.readyState >= 2 && video.videoWidth && video.videoHeight) {
      let texto;
      if (detector) {
        try { texto = (await detector.detect(video))[0]?.rawValue; }
        catch { detector = null; }
      }
      if (!texto && !terminado && ctx) {
        const escala = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight));
        const ancho = Math.max(1, Math.round(video.videoWidth * escala));
        const alto = Math.max(1, Math.round(video.videoHeight * escala));
        if (lienzo.width !== ancho || lienzo.height !== alto) {
          lienzo.width = ancho;
          lienzo.height = alto;
        }
        try {
          ctx.drawImage(video, 0, 0, ancho, alto);
          const imagen = ctx.getImageData(0, 0, ancho, alto);
          texto = jsQR(imagen.data, ancho, alto, { inversionAttempts: "attemptBoth" })?.data;
        } catch { /* El siguiente fotograma puede estar listo tras rotar la cámara. */ }
      }
      if (texto && !terminado) {
        terminado = true;
        alDetectar(texto);
        return;
      }
    }
    if (!terminado) timer = setTimeout(leer, 160);
  }
  leer();
  return () => { terminado = true; clearTimeout(timer); };
}

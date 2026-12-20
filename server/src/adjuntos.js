import crypto from "crypto";

export const MAX_ADJUNTO_BYTES = 1_400_000;
export const MIME_ADJUNTOS = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function parseDataUrl(data) {
  const s = String(data || "").trim();
  const m = /^data:([^;]+);base64,(.+)$/i.exec(s);
  if (m) return { mime: m[1].toLowerCase(), b64: m[2] };
  return { mime: null, b64: s };
}

export function normalizarAdjuntoEntrada(raw) {
  if (!raw || typeof raw !== "object") return { error: "Adjunto inválido" };
  const nombre = String(raw.nombre || "documento").slice(0, 120);
  let mime = String(raw.mime || raw.tipo || "").toLowerCase();
  let b64 = raw.data_base64 || raw.data || "";
  if (typeof b64 !== "string") return { error: "Adjunto inválido" };
  const parsed = parseDataUrl(b64);
  if (parsed.mime) {
    mime = parsed.mime;
    b64 = parsed.b64;
  }
  b64 = b64.replace(/\s/g, "");
  if (!b64) return { error: "Falta el archivo" };
  if (!MIME_ADJUNTOS.has(mime)) {
    return { error: "Formato no permitido. Usá PDF o foto (JPG/PNG)." };
  }
  let buf;
  try {
    buf = Buffer.from(b64, "base64");
  } catch {
    return { error: "No se pudo leer el archivo" };
  }
  if (buf.length > MAX_ADJUNTO_BYTES) {
    return { error: `El archivo es muy grande (máx. ${Math.round(MAX_ADJUNTO_BYTES / 1024 / 1024)} MB).` };
  }
  if (buf.length < 32) return { error: "Archivo demasiado chico o corrupto" };
  return {
    ok: true,
    adjunto: {
      id: crypto.randomBytes(8).toString("hex"),
      nombre,
      mime,
      tamano: buf.length,
      creado_en: new Date().toISOString(),
      data_b64: buf.toString("base64"),
    },
  };
}

export function metaAdjuntos(adjuntos) {
  return (adjuntos || []).map((a) => ({
    id: a.id,
    nombre: a.nombre,
    mime: a.mime,
    tamano: a.tamano,
    creado_en: a.creado_en,
  }));
}
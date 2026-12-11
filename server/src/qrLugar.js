import crypto from "crypto";

export function codigoDiaLugar(lugarId, qrSecreto, cuando = new Date()) {
  const dia = cuando.toISOString().slice(0, 10);
  const digest = crypto.createHmac("sha256", qrSecreto).update(`${lugarId}:${dia}`).digest("hex");
  return String(parseInt(digest.slice(0, 8), 16) % 1_000_000).padStart(6, "0");
}

export function qrPayloadValido(lugarId, qrSecreto, token) {
  const t = (token || "").trim();
  if (!t) return false;
  const esperado = codigoDiaLugar(lugarId, qrSecreto);
  const parte = t.includes(":") ? t.split(":").pop() : t;
  try {
    return crypto.timingSafeEqual(Buffer.from(parte), Buffer.from(esperado));
  } catch {
    return false;
  }
}
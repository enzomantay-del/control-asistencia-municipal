import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, "..", ".env");

function loadEnv() {
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 1) continue;
    const k = t.slice(0, i);
    const v = t.slice(i + 1);
    if (!(k in process.env)) process.env[k] = v;
  }
}

loadEnv();

export const config = {
  port: Number(process.env.PORT || 8090),
  host: process.env.HOST || "0.0.0.0",
  jwtSecret: process.env.JWT_SECRET || "dev-only-change-me",
  adminUser: process.env.ADMIN_USER || "supervisor",
  adminPassword: process.env.ADMIN_PASSWORD || "Muni2026!",
  dbPath: process.env.DATABASE_PATH || join(__dirname, "..", "data", "asistencia.json"),
  /** URL pública con https, sin barra final. Ej: https://asistencia.midominio.gob.ar */
  publicUrl: (process.env.PUBLIC_URL || "").replace(/\/$/, ""),
};
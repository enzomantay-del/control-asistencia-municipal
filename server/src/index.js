import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

import { config } from "./config.js";
import {
  store,
  registrarFallo,
  initStore,
  snapshotState,
  replaceState,
  persistenceInfo,
  storeStatus,
  isStoreReady,
  getParametrosRrhh,
  updateParametrosRrhh,
  getHorariosSector,
  setHorarioSector,
  setFeriados,
} from "./db.js";
import { generarReporteRrhh, rangoMesActual, rangoSemanaActual } from "./reportes.js";
import { generarAlertas } from "./alertas.js";
import {
  TIPOS_AUSENCIA,
  ausenciaActivaEnFecha,
  ausenciaPublica,
  validarNuevaAusencia,
  normalizarFechaYmd,
  rangosSolapan,
  fechaLocalHoy,
  fechaLocalDeIso,
  etiquetaTipo,
} from "./ausencias.js";
import { normalizarAdjuntoEntrada } from "./adjuntos.js";
import { jornadaDeEmpleado, normalizarJornada, resumenJornadaTexto } from "./jornada.js";

function adjuntarSiHay(ausenciaId, adjuntoRaw) {
  if (!adjuntoRaw) return null;
  const norm = normalizarAdjuntoEntrada(adjuntoRaw);
  if (norm.error) return norm.error;
  const r = store.addAdjuntoAusencia(ausenciaId, norm.adjunto);
  if (r?.error) return r.error;
  return null;
}

function sendAdjuntoBin(res, adj) {
  res.setHeader("Content-Type", adj.mime);
  res.setHeader("Content-Disposition", `inline; filename="${String(adj.nombre).replace(/"/g, "")}"`);
  res.send(Buffer.from(adj.data_b64, "base64"));
}
import { lugarIdsDeEmpleado, nombresLugaresEmpleado, resolverLugarPorGps } from "./empleadoLugares.js";
import { SECTORES, normalizarSector, sectorValido } from "./sectors.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WEB = join(__dirname, "..", "..", "web");

function adminUiInfo() {
  try {
    const html = readFileSync(join(WEB, "admin", "index.html"), "utf8");
    return {
      panel_pestanas: html.includes("admin-tabs"),
      styles_query: html.match(/styles\.css\?v=(\d+)/)?.[1] || null,
    };
  } catch {
    return { panel_pestanas: false, styles_query: null };
  }
}

function encargadoUiInfo() {
  try {
    const html = readFileSync(join(WEB, "encargados", "index.html"), "utf8");
    const iAlert = html.indexOf("Alertas de tu equipo");
    const iHoy = html.indexOf('id="tbl-hoy"');
    return {
      hoy_debajo_alertas: iAlert >= 0 && iHoy > iAlert,
      historial_expandible: html.includes("marc-range-hint"),
      paneles_colapsables: html.includes("portal-panel"),
    };
  } catch {
    return { hoy_debajo_alertas: false, historial_expandible: false, paneles_colapsables: false };
  }
}

function deployMeta() {
  return {
    git_commit: process.env.RENDER_GIT_COMMIT || null,
    git_branch: process.env.RENDER_GIT_BRANCH || null,
  };
}

function sendWebHtml(res, ...segments) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.sendFile(join(WEB, ...segments));
}

const app = express();
app.set("trust proxy", 1);
app.use(cors());
app.use(express.json({ limit: "3mb" }));

app.use((req, res, next) => {
  if (!req.path.startsWith("/api/")) return next();
  if (req.path === "/api/public/info" || req.path === "/api/public/version") return next();
  if (!isStoreReady()) {
    return res.status(503).json({ detail: "Sistema iniciando. Esperá unos segundos y actualizá." });
  }
  next();
});

function urlSistema(req) {
  const base = config.publicUrl || `${req.protocol}://${req.get("host")}`;
  return `${base.replace(/\/$/, "")}/`;
}

app.get("/api/public/info", (req, res) => {
  const portal = urlSistema(req);
  res.json({
    portal_url: portal,
    empleado_url: portal,
    titulo: "Sistema de asistencia",
    mensaje_whatsapp:
      "Sistema de asistencia municipal — para marcar entrada y salida:\n" +
      "1) Abrí este enlace en el celular.\n" +
      "2) Chrome → menú ⋮ → «Instalar aplicación» o «Agregar a pantalla de inicio» (ícono «Asistencia»).\n" +
      "3) Entrá siempre por ese ícono, elegí «Personal» y usá tu legajo y PIN (cada uno el suyo).\n" +
      portal,
  });
});

app.get("/api/public/version", (_req, res) => {
  res.json({
    service: "asistencia-municipal",
    deploy: deployMeta(),
    ui_admin: adminUiInfo(),
    ui_encargado: encargadoUiInfo(),
  });
});

function authEmpleado(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ detail: "Falta autenticación" });
  try {
    const data = jwt.verify(token, config.jwtSecret);
    if (data.role !== "empleado") return res.status(403).json({ detail: "No autorizado" });
    const emp = store.findEmpleado(Number(data.sub));
    if (!emp || !emp.activo) return res.status(401).json({ detail: "Empleado inactivo" });
    req.empleado = emp;
    next();
  } catch {
    return res.status(401).json({ detail: "Sesión inválida" });
  }
}

function authAdmin(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ detail: "Falta autenticación" });
  try {
    const data = jwt.verify(token, config.jwtSecret);
    if (data.role !== "admin") return res.status(403).json({ detail: "Solo supervisor" });
    next();
  } catch {
    return res.status(401).json({ detail: "Sesión inválida" });
  }
}

function dispositivoIdHeader(req) {
  return String(req.headers["x-dispositivo-id"] || "").trim() || null;
}

function esSesionSupervisor(req) {
  const h = String(req.headers["x-supervisor-token"] || "").trim();
  if (!h) return false;
  try {
    const data = jwt.verify(h, config.jwtSecret);
    return data.role === "admin";
  } catch {
    return false;
  }
}

function liberarCelularEnOtrosEncargados(dispositivoId, exceptoId) {
  for (const e of store.encargados) {
    if (e.dispositivo_id === dispositivoId && e.id !== exceptoId) {
      store.updateEncargado(e.id, { dispositivo_id: null });
    }
  }
}

/** Misma regla por rol: un legajo o un encargado por celular, sin mezclar roles entre sí. */
function celularOcupadoEnRol(dispositivoId, rol, exceptId = null) {
  if (rol === "empleado") {
    const emp = store.findEmpleadoPorDispositivo(dispositivoId, exceptId);
    if (emp) return { etiqueta: `legajo ${emp.legajo}` };
    return null;
  }
  const enc = store.findEncargadoPorDispositivo(dispositivoId, exceptId);
  if (enc) return { etiqueta: `encargado/a ${enc.nombre}` };
  return null;
}

function authEncargado(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ detail: "Falta autenticación" });
  try {
    const data = jwt.verify(token, config.jwtSecret);
    if (data.role !== "encargado") return res.status(403).json({ detail: "No autorizado" });
    const enc = store.findEncargado(Number(data.sub));
    if (!enc || !enc.activo) return res.status(401).json({ detail: "Encargado inactivo" });
    req.encargado = enc;
    next();
  } catch {
    return res.status(401).json({ detail: "Sesión inválida" });
  }
}

function resumenHoyParaEmpleados(empleados) {
  const hoyLocal = fechaLocalHoy();
  return empleados.map((e) => {
    const marc = store.marcaciones
      .filter((m) => m.empleado_id === e.id && fechaLocalDeIso(m.registrado_en) === hoyLocal)
      .sort((a, b) => a.registrado_en.localeCompare(b.registrado_en));
    const entrada = marc.find((m) => m.tipo === "entrada");
    const salida = [...marc].reverse().find((m) => m.tipo === "salida");
    const ultimaEntrada = entrada
      ? store.findLugar(entrada.lugar_id)?.nombre || null
      : null;
    const aus = ausenciaActivaEnFecha(store.ausencias, e.id, hoyLocal);
    let estado = "ausente";
    if (aus) estado = "ausencia_justificada";
    else if (entrada && salida) estado = "ok";
    else if (entrada) estado = "en_turno";
    return {
      legajo: e.legajo,
      nombre: e.nombre,
      activo: e.activo,
      entrada: entrada?.registrado_en || null,
      salida: salida?.registrado_en || null,
      lugar_entrada: ultimaEntrada,
      estado,
      ausencia_tipo: aus ? etiquetaTipo(aus.tipo) : null,
    };
  });
}

function solapaAusenciaAprobada(empleadoId, desde, hasta, exceptId = null) {
  return store.ausencias.some(
    (a) =>
      a.empleado_id === empleadoId &&
      a.estado === "aprobada" &&
      a.id !== exceptId &&
      rangosSolapan(desde, hasta, a.desde, a.hasta)
  );
}

function mapAusenciasPublicas(rows) {
  return rows.map((a) => ausenciaPublica(a, store.empleados, store.encargados));
}

function lugarPublico(l) {
  return {
    id: l.id,
    nombre: l.nombre,
    lat: l.lat,
    lng: l.lng,
    radio_metros: l.radio_metros,
    activo: l.activo,
  };
}

app.get("/health", (_req, res) => {
  const st = storeStatus();
  res.status(200).json({
    ok: st.ready,
    starting: !st.ready,
    init_error: st.error,
    service: "asistencia-municipal",
    runtime: "node",
    persistence: persistenceInfo(),
    empleados: store.empleados.length,
    lugares: store.lugares.length,
    deploy: deployMeta(),
    ui_admin: adminUiInfo(),
    ui_encargado: encargadoUiInfo(),
  });
});

app.post("/api/empleado/login", (req, res) => {
  const { legajo, pin, dispositivo_id: dispositivoId } = req.body || {};
  const leg = String(legajo || "")
    .trim()
    .toUpperCase();
  const emp = store.findEmpleadoByLegajo(leg);
  if (!emp || !emp.activo || !bcrypt.compareSync(String(pin || ""), emp.pin_hash)) {
    registrarFallo(legajo, "login_incorrecto");
    return res.status(401).json({ detail: "Legajo o PIN incorrectos" });
  }
  if (!dispositivoId) {
    return res.status(400).json({
      detail: "No se detectó el celular. Cerrá la pestaña, volvé a abrir el link y permití el acceso.",
    });
  }

  const ocupado = celularOcupadoEnRol(dispositivoId, "empleado", emp.id);
  if (ocupado) {
    registrarFallo(emp.legajo, "celular_de_otro_empleado", ocupado.etiqueta);
    return res.status(403).json({
      detail: `Este celular ya está registrado para el ${ocupado.etiqueta}. Un celular, un legajo para marcar.`,
    });
  }

  /* Mismo legajo + PIN correcto: actualizar vínculo al navegador actual (ícono en pantalla, etc.).
     Sigue bloqueado que OTRO legajo use este mismo dispositivo_id (ocupado arriba). */
  if (!emp.dispositivo_id || emp.dispositivo_id !== dispositivoId) {
    store.updateEmpleado(emp.id, { dispositivo_id: dispositivoId });
    emp.dispositivo_id = dispositivoId;
  }
  const lugares = nombresLugaresEmpleado(emp, store);
  const token = jwt.sign(
    { sub: String(emp.id), legajo: emp.legajo, role: "empleado" },
    config.jwtSecret,
    { expiresIn: "12h" }
  );
  res.json({
    token,
    empleado: {
      legajo: emp.legajo,
      nombre: emp.nombre,
      lugar: lugares.join(" · ") || "",
      lugares,
    },
  });
});

app.post("/api/admin/login", (req, res) => {
  const { usuario, password } = req.body || {};
  if (usuario !== config.adminUser || password !== config.adminPassword) {
    return res.status(401).json({ detail: "Usuario o clave incorrectos" });
  }
  const token = jwt.sign({ sub: "admin", role: "admin" }, config.jwtSecret, { expiresIn: "8h" });
  res.json({ token });
});

app.get("/api/empleado/estado", authEmpleado, (req, res) => {
  const emp = req.empleado;
  const ultima = store.ultimaMarcacion(emp.id);
  const hoy = fechaLocalHoy();
  let siguiente = "entrada";
  if (ultima?.tipo === "entrada" && fechaLocalDeIso(ultima.registrado_en) === hoy) siguiente = "salida";
  const aus = ausenciaActivaEnFecha(store.ausencias, emp.id, hoy);
  const lugares = lugarIdsDeEmpleado(emp)
    .map((id) => store.findLugar(id))
    .filter((l) => l && l.activo)
    .map(lugarPublico);
  res.json({
    ultima_marcacion: ultima?.tipo || null,
    ultima_hora: ultima?.registrado_en || null,
    siguiente,
    lugares,
    lugares_nombres: lugares.map((l) => l.nombre),
    ausencia: aus
      ? { tipo: aus.tipo, etiqueta: etiquetaTipo(aus.tipo), hasta: aus.hasta }
      : null,
  });
});

app.post("/api/empleado/marcar", authEmpleado, (req, res) => {
  const emp = req.empleado;
  const { tipo, lat, lng, precision_metros: precision, dispositivo_id: dispositivoId } = req.body || {};

  const hoyLocal = fechaLocalHoy();
  const ausHoy = ausenciaActivaEnFecha(store.ausencias, emp.id, hoyLocal);
  if (ausHoy) {
    return res.status(400).json({
      detail: `Tenés ${etiquetaTipo(ausHoy.tipo)} hasta el ${ausHoy.hasta}. No hace falta marcar asistencia en esas fechas.`,
    });
  }

  if (dispositivoId && emp.dispositivo_id !== dispositivoId) {
    const otro = store.findEmpleadoPorDispositivo(dispositivoId, emp.id);
    if (otro) {
      registrarFallo(emp.legajo, "marcar_celular_otro_legajo", otro.legajo);
      return res.status(403).json({
        detail: `Este celular está en uso por el legajo ${otro.legajo}. No se puede marcar por otra persona.`,
      });
    }
    store.updateEmpleado(emp.id, { dispositivo_id: dispositivoId });
    emp.dispositivo_id = dispositivoId;
  }
  const resuelto = resolverLugarPorGps(emp, store, lat, lng, precision);
  if (!resuelto.ok) {
    registrarFallo(emp.legajo, "fuera_de_zona", resuelto.msg);
    return res.status(400).json({ detail: resuelto.msg });
  }
  const lugar = resuelto.lugar;

  const ultima = store.ultimaMarcacion(emp.id);

  if (tipo === "entrada") {
    if (ultima?.tipo === "entrada" && fechaLocalDeIso(ultima.registrado_en) === hoyLocal) {
      return res.status(400).json({ detail: "Ya registraste entrada hoy. Marcá salida." });
    }
  } else if (tipo === "salida") {
    if (!ultima || ultima.tipo !== "entrada") {
      return res.status(400).json({ detail: "Primero tenés que marcar entrada" });
    }
    if (fechaLocalDeIso(ultima.registrado_en) !== hoyLocal) {
      return res.status(400).json({ detail: "No hay entrada abierta para hoy" });
    }
  } else {
    return res.status(400).json({ detail: "Tipo inválido" });
  }

  const ahora = new Date().toISOString();
  store.addMarcacion({
    empleado_id: emp.id,
    lugar_id: lugar.id,
    tipo,
    registrado_en: ahora,
    lat,
    lng,
    precision_metros: precision ?? null,
    distancia_metros: resuelto.dist,
  });

  res.json({
    ok: true,
    tipo,
    hora: ahora,
    lugar: lugar.nombre,
    distancia_metros: Math.round(resuelto.dist * 10) / 10,
  });
});

app.get("/api/admin/parametros-rrhh", authAdmin, (_req, res) => {
  const snap = snapshotState();
  res.json({
    parametros: getParametrosRrhh(),
    horarios_sector: getHorariosSector(),
    feriados: snap.feriados || [],
  });
});

app.put("/api/admin/parametros-rrhh", authAdmin, (req, res) => {
  const { parametros, horarios_sector, feriados } = req.body || {};
  if (parametros && typeof parametros === "object") {
    const p = { ...parametros };
    if (p.tolerancia_minutos != null) p.tolerancia_minutos = Math.max(0, Math.min(120, Number(p.tolerancia_minutos)));
    updateParametrosRrhh(p);
  }
  if (horarios_sector && typeof horarios_sector === "object") {
    for (const [sec, h] of Object.entries(horarios_sector)) {
      setHorarioSector(sec, h);
    }
  }
  if (Array.isArray(feriados)) setFeriados(feriados);
  const snap = snapshotState();
  res.json({
    parametros: getParametrosRrhh(),
    horarios_sector: getHorariosSector(),
    feriados: snap.feriados || [],
  });
});

app.get("/api/admin/alertas", authAdmin, (req, res) => {
  const snap = snapshotState();
  res.json(generarAlertas(snap, { max: 100 }));
});

app.get("/api/admin/reportes/resumen", authAdmin, (req, res) => {
  try {
    let { desde, hasta, sector } = req.query;
    if (req.query.periodo === "semana") ({ desde, hasta } = rangoSemanaActual());
    else if (req.query.periodo === "mes") ({ desde, hasta } = rangoMesActual());
    if (!desde || !hasta) {
      ({ desde, hasta } = rangoMesActual());
    }
    const snap = snapshotState();
    const rep = generarReporteRrhh(snap, {
      desde,
      hasta,
      sector: sector ? normalizarSector(sector) : null,
    });
    res.json(rep);
  } catch (e) {
    res.status(400).json({ detail: e.message || "No se pudo generar el reporte" });
  }
});

app.get("/api/admin/ausencias/tipos", authAdmin, (_req, res) => {
  res.json(TIPOS_AUSENCIA);
});

app.get("/api/admin/ausencias", authAdmin, (req, res) => {
  let rows = [...store.ausencias];
  const estado = String(req.query.estado || "").trim();
  const empleadoId = req.query.empleado_id ? Number(req.query.empleado_id) : null;
  if (estado) rows = rows.filter((a) => a.estado === estado);
  if (empleadoId) rows = rows.filter((a) => a.empleado_id === empleadoId);
  rows.sort((a, b) => b.creado_en.localeCompare(a.creado_en));
  res.json(mapAusenciasPublicas(rows.slice(0, 300)));
});

app.post("/api/admin/ausencias", authAdmin, (req, res) => {
  const { empleado_id, tipo, desde, hasta, nota, aprobar, adjunto } = req.body || {};
  const empId = Number(empleado_id);
  const err = validarNuevaAusencia({ empleado_id: empId, tipo, desde, hasta });
  if (err) return res.status(400).json({ detail: err });
  const emp = store.findEmpleado(empId);
  if (!emp || !emp.activo) return res.status(400).json({ detail: "Empleado no encontrado" });
  const d0 = normalizarFechaYmd(desde);
  const d1 = normalizarFechaYmd(hasta);
  const estado = aprobar ? "aprobada" : "pendiente";
  if (estado === "aprobada" && solapaAusenciaAprobada(empId, d0, d1)) {
    return res.status(400).json({ detail: "Ya hay una ausencia aprobada que solapa esas fechas." });
  }
  const rec = store.addAusencia({
    empleado_id: empId,
    tipo,
    desde: d0,
    hasta: d1,
    nota: String(nota || "").slice(0, 500),
    estado,
    creado_por_rol: "admin",
    creado_por_id: null,
    revisado_en: estado === "aprobada" ? new Date().toISOString() : null,
  });
  const errAdj = adjuntarSiHay(rec.id, adjunto);
  if (errAdj) return res.status(400).json({ detail: errAdj });
  res.status(201).json(ausenciaPublica(store.findAusencia(rec.id), store.empleados, store.encargados));
});

app.get("/api/admin/ausencias/:aid/adjuntos/:adjid", authAdmin, (req, res) => {
  const aid = Number(req.params.aid);
  const adj = store.getAdjuntoAusencia(aid, req.params.adjid);
  if (!adj) return res.status(404).json({ detail: "Archivo no encontrado" });
  sendAdjuntoBin(res, adj);
});

app.patch("/api/admin/ausencias/:id", authAdmin, (req, res) => {
  const id = Number(req.params.id);
  const a = store.findAusencia(id);
  if (!a) return res.status(404).json({ detail: "No encontrado" });
  const { estado, motivo_rechazo, tipo, desde, hasta, nota } = req.body || {};
  const patch = {};
  if (tipo && TIPOS_AUSENCIA.includes(tipo)) patch.tipo = tipo;
  if (nota !== undefined) patch.nota = String(nota || "").slice(0, 500);
  const d0 = desde !== undefined ? normalizarFechaYmd(desde) : a.desde;
  const d1 = hasta !== undefined ? normalizarFechaYmd(hasta) : a.hasta;
  if (desde !== undefined || hasta !== undefined) {
    if (!d0 || !d1 || d0 > d1) return res.status(400).json({ detail: "Fechas inválidas" });
    patch.desde = d0;
    patch.hasta = d1;
  }
  if (estado === "aprobada" || estado === "rechazada" || estado === "pendiente") {
    patch.estado = estado;
    patch.revisado_en = new Date().toISOString();
    if (estado === "rechazada") {
      patch.motivo_rechazo = String(motivo_rechazo || "").slice(0, 300);
    }
  }
  const nuevoEstado = patch.estado || a.estado;
  const desdeF = patch.desde || a.desde;
  const hastaF = patch.hasta || a.hasta;
  if (nuevoEstado === "aprobada" && solapaAusenciaAprobada(a.empleado_id, desdeF, hastaF, id)) {
    return res.status(400).json({ detail: "Solapa con otra ausencia aprobada." });
  }
  const upd = store.updateAusencia(id, patch);
  res.json(ausenciaPublica(upd, store.empleados, store.encargados));
});

app.delete("/api/admin/ausencias/:id", authAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!store.deleteAusencia(id)) return res.status(404).json({ detail: "No encontrado" });
  res.json({ ok: true });
});

app.get("/api/encargado/empleados", authEncargado, (req, res) => {
  const ids = new Set(req.encargado.empleado_ids || []);
  res.json(
    store.empleados
      .filter((e) => ids.has(e.id) && e.activo)
      .map((e) => ({
        id: e.id,
        legajo: e.legajo,
        nombre: e.nombre,
        sector: e.sector || "",
        jornada: jornadaDeEmpleado(e),
        jornada_resumen: resumenJornadaTexto(e),
      }))
  );
});

function empleadoBajoEncargado(encargado, empId) {
  const ids = new Set(encargado.empleado_ids || []);
  return ids.has(empId);
}

app.patch("/api/encargado/empleados/:id/jornada", authEncargado, (req, res) => {
  const empId = Number(req.params.id);
  if (!empleadoBajoEncargado(req.encargado, empId)) {
    return res.status(403).json({ detail: "Ese agente no está bajo tu cargo." });
  }
  const emp = store.findEmpleado(empId);
  if (!emp || !emp.activo) return res.status(404).json({ detail: "No encontrado" });
  const jornada = normalizarJornada(req.body?.jornada ?? req.body);
  store.updateEmpleado(empId, { jornada });
  res.json({ ok: true, jornada, jornada_resumen: resumenJornadaTexto({ ...emp, jornada }) });
});

app.get("/api/encargado/ausencias", authEncargado, (req, res) => {
  const ids = new Set(req.encargado.empleado_ids || []);
  let rows = store.ausencias.filter((a) => ids.has(a.empleado_id));
  const estado = String(req.query.estado || "").trim();
  if (estado) rows = rows.filter((a) => a.estado === estado);
  rows.sort((a, b) => b.creado_en.localeCompare(a.creado_en));
  res.json(mapAusenciasPublicas(rows.slice(0, 120)));
});

app.post("/api/encargado/ausencias", authEncargado, (req, res) => {
  const { empleado_id, tipo, desde, hasta, nota, adjunto, es_justificacion } = req.body || {};
  const empId = Number(empleado_id);
  const ids = new Set(req.encargado.empleado_ids || []);
  if (!ids.has(empId)) {
    return res.status(403).json({ detail: "Ese agente no está bajo tu cargo." });
  }
  const err = validarNuevaAusencia({ empleado_id: empId, tipo, desde, hasta });
  if (err) return res.status(400).json({ detail: err });
  const rec = store.addAusencia({
    empleado_id: empId,
    tipo: TIPOS_AUSENCIA.includes(tipo) ? tipo : "vacaciones",
    desde: normalizarFechaYmd(desde),
    hasta: normalizarFechaYmd(hasta),
    nota: String(nota || "").slice(0, 500),
    estado: "pendiente",
    creado_por_rol: "encargado",
    creado_por_id: req.encargado.id,
    es_justificacion: !!es_justificacion,
  });
  const errAdj = adjuntarSiHay(rec.id, adjunto);
  if (errAdj) return res.status(400).json({ detail: errAdj });
  res.status(201).json(ausenciaPublica(store.findAusencia(rec.id), store.empleados, store.encargados));
});

app.get("/api/encargado/ausencias/:aid/adjuntos/:adjid", authEncargado, (req, res) => {
  const aid = Number(req.params.aid);
  const a = store.findAusencia(aid);
  if (!a) return res.status(404).json({ detail: "No encontrado" });
  const ids = new Set(req.encargado.empleado_ids || []);
  if (!ids.has(a.empleado_id)) return res.status(403).json({ detail: "No autorizado" });
  const adj = store.getAdjuntoAusencia(aid, req.params.adjid);
  if (!adj) return res.status(404).json({ detail: "Archivo no encontrado" });
  sendAdjuntoBin(res, adj);
});

app.delete("/api/encargado/ausencias/:id", authEncargado, (req, res) => {
  const id = Number(req.params.id);
  const a = store.findAusencia(id);
  if (!a) return res.status(404).json({ detail: "No encontrado" });
  const ids = new Set(req.encargado.empleado_ids || []);
  if (!ids.has(a.empleado_id)) return res.status(403).json({ detail: "No autorizado" });
  if (a.estado !== "pendiente" || a.creado_por_rol !== "encargado" || a.creado_por_id !== req.encargado.id) {
    return res.status(400).json({ detail: "Solo podés cancelar solicitudes pendientes propias." });
  }
  store.deleteAusencia(id);
  res.json({ ok: true });
});

app.get("/api/empleado/ausencias", authEmpleado, (req, res) => {
  const empId = req.empleado.id;
  const rows = store.ausencias
    .filter((a) => a.empleado_id === empId)
    .sort((a, b) => b.creado_en.localeCompare(a.creado_en))
    .slice(0, 40);
  res.json(mapAusenciasPublicas(rows));
});

app.post("/api/empleado/ausencias", authEmpleado, (req, res) => {
  const emp = req.empleado;
  const { tipo, desde, hasta, nota, adjunto } = req.body || {};
  const tipoOk = TIPOS_AUSENCIA.includes(tipo) ? tipo : "licencia_medica";
  const err = validarNuevaAusencia({ empleado_id: emp.id, tipo: tipoOk, desde, hasta });
  if (err) return res.status(400).json({ detail: err });
  if (!adjunto && tipoOk === "licencia_medica") {
    return res.status(400).json({ detail: "Para licencia médica subí el certificado (PDF o foto)." });
  }
  const rec = store.addAusencia({
    empleado_id: emp.id,
    tipo: tipoOk,
    desde: normalizarFechaYmd(desde),
    hasta: normalizarFechaYmd(hasta),
    nota: String(nota || "").slice(0, 500),
    estado: "pendiente",
    creado_por_rol: "empleado",
    creado_por_id: emp.id,
    es_justificacion: true,
  });
  const errAdj = adjuntarSiHay(rec.id, adjunto);
  if (errAdj) {
    store.deleteAusencia(rec.id);
    return res.status(400).json({ detail: errAdj });
  }
  res.status(201).json(ausenciaPublica(store.findAusencia(rec.id), store.empleados, store.encargados));
});

app.get("/api/empleado/ausencias/:aid/adjuntos/:adjid", authEmpleado, (req, res) => {
  const aid = Number(req.params.aid);
  const a = store.findAusencia(aid);
  if (!a || a.empleado_id !== req.empleado.id) return res.status(404).json({ detail: "No encontrado" });
  const adj = store.getAdjuntoAusencia(aid, req.params.adjid);
  if (!adj) return res.status(404).json({ detail: "Archivo no encontrado" });
  sendAdjuntoBin(res, adj);
});

app.delete("/api/empleado/ausencias/:id", authEmpleado, (req, res) => {
  const id = Number(req.params.id);
  const a = store.findAusencia(id);
  if (!a || a.empleado_id !== req.empleado.id) return res.status(404).json({ detail: "No encontrado" });
  if (a.estado !== "pendiente" || a.creado_por_rol !== "empleado") {
    return res.status(400).json({ detail: "Solo podés cancelar solicitudes pendientes propias." });
  }
  store.deleteAusencia(id);
  res.json({ ok: true });
});

app.get("/api/admin/sectores", authAdmin, (_req, res) => {
  res.json(SECTORES);
});

app.get("/api/admin/lugares", authAdmin, (_req, res) => {
  res.json(store.lugares.map(lugarPublico));
});

app.post("/api/admin/lugares", authAdmin, (req, res) => {
  const { nombre, lat, lng, radio_metros: radio } = req.body || {};
  const id = store.addLugar({
    nombre,
    lat,
    lng,
    radio_metros: radio || 100,
    qr_secreto: crypto.randomBytes(16).toString("hex"),
  });
  res.json({ id });
});

app.patch("/api/admin/lugares/:id", authAdmin, (req, res) => {
  const lugar = store.findLugar(Number(req.params.id));
  if (!lugar) return res.status(404).json({ detail: "Lugar no encontrado" });
  const { nombre, lat, lng, radio_metros: radio, activo } = req.body || {};
  const patch = {};
  if (nombre != null) patch.nombre = String(nombre).trim();
  if (lat != null) patch.lat = Number(lat);
  if (lng != null) patch.lng = Number(lng);
  if (radio != null) patch.radio_metros = Number(radio) || 100;
  if (activo != null) patch.activo = !!activo;
  store.updateLugar(lugar.id, patch);
  res.json({ ok: true });
});

app.delete("/api/admin/lugares/:id", authAdmin, (req, res) => {
  const r = store.deleteLugar(Number(req.params.id));
  if (!r.ok) return res.status(400).json({ detail: r.reason });
  res.json({ ok: true });
});

app.get("/api/admin/empleados", authAdmin, (_req, res) => {
  res.json(
    store.empleados.map(({ pin_hash, ...e }) => ({
      ...e,
      lugar_ids: lugarIdsDeEmpleado(e),
    }))
  );
});

app.post("/api/admin/empleados/:id/liberar-celular", authAdmin, (req, res) => {
  const emp = store.findEmpleado(Number(req.params.id));
  if (!emp) return res.status(404).json({ detail: "Empleado no encontrado" });
  store.updateEmpleado(emp.id, { dispositivo_id: null });
  res.json({ ok: true, legajo: emp.legajo });
});

function normalizarLugarIds(body) {
  const ids = body.lugar_ids || (body.lugar_id != null ? [body.lugar_id] : []);
  return [...new Set(ids.map(Number).filter((n) => n > 0))];
}

app.post("/api/admin/empleados", authAdmin, (req, res) => {
  const { legajo, nombre, pin, sector } = req.body || {};
  const lugarIds = normalizarLugarIds(req.body || {});
  const leg = String(legajo || "")
    .trim()
    .toUpperCase();
  if (!leg || !String(nombre || "").trim()) {
    return res.status(400).json({ detail: "Faltan legajo o nombre" });
  }
  if (!sectorValido(sector)) {
    return res.status(400).json({ detail: "Elegí un sector válido" });
  }
  if (!pin || String(pin).length < 4) {
    return res.status(400).json({ detail: "El PIN debe tener al menos 4 caracteres" });
  }
  if (!lugarIds.length || !lugarIds.every((id) => store.findLugar(id))) {
    return res.status(400).json({ detail: "Elegí al menos un lugar válido" });
  }
  if (store.findEmpleadoByLegajo(leg)) {
    return res.status(400).json({ detail: "Legajo ya existe" });
  }
  const id = store.addEmpleado({
    legajo: leg,
    nombre: String(nombre).trim(),
    sector: normalizarSector(sector),
    pin_hash: bcrypt.hashSync(String(pin), 10),
    lugar_ids: lugarIds,
  });
  res.json({ id });
});

app.patch("/api/admin/empleados/:id", authAdmin, (req, res) => {
  const emp = store.findEmpleado(Number(req.params.id));
  if (!emp) return res.status(404).json({ detail: "Empleado no encontrado" });
  const { nombre, pin, activo, sector } = req.body || {};
  const patch = {};
  if (nombre != null) patch.nombre = String(nombre).trim();
  if (activo != null) patch.activo = !!activo;
  if (sector != null) {
    if (!sectorValido(sector)) {
      return res.status(400).json({ detail: "Sector inválido" });
    }
    patch.sector = normalizarSector(sector);
  }
  if (pin && String(pin).length >= 4) {
    patch.pin_hash = bcrypt.hashSync(String(pin), 10);
    patch.dispositivo_id = null;
  }
  const lugarIds = req.body?.lugar_ids != null ? normalizarLugarIds(req.body) : null;
  if (lugarIds != null) {
    if (!lugarIds.length || !lugarIds.every((id) => store.findLugar(id))) {
      return res.status(400).json({ detail: "Lugares inválidos" });
    }
    patch.lugar_ids = lugarIds;
  }
  if (req.body?.jornada != null) {
    patch.jornada = normalizarJornada(req.body.jornada);
  }
  store.updateEmpleado(emp.id, patch);
  res.json({ ok: true });
});

app.delete("/api/admin/empleados/:id", authAdmin, (req, res) => {
  const emp = store.findEmpleado(Number(req.params.id));
  if (!emp) return res.status(404).json({ detail: "No encontrado" });
  store.deleteEmpleado(emp.id);
  res.json({ ok: true });
});

app.get("/api/admin/encargados", authAdmin, (_req, res) => {
  res.json(
    store.encargados.map(({ password_hash, ...e }) => ({
      ...e,
      empleado_ids: e.empleado_ids || [],
    }))
  );
});

app.post("/api/admin/encargados", authAdmin, (req, res) => {
  const { usuario, nombre, password, empleado_ids: empIds, sector } = req.body || {};
  const u = String(usuario || "")
    .trim()
    .toLowerCase();
  if (!u || !String(nombre || "").trim() || !password || String(password).length < 4) {
    return res.status(400).json({ detail: "Usuario, nombre y clave (4+) obligatorios" });
  }
  if (!sectorValido(sector)) {
    return res.status(400).json({ detail: "Elegí un sector válido" });
  }
  if (store.findEncargadoByUsuario(u)) {
    return res.status(400).json({ detail: "Usuario ya existe" });
  }
  const ids = [...new Set((empIds || []).map(Number).filter((n) => n > 0))];
  const id = store.addEncargado({
    usuario: u,
    nombre: String(nombre).trim(),
    sector: normalizarSector(sector),
    password_hash: bcrypt.hashSync(String(password), 10),
    empleado_ids: ids,
  });
  res.json({ id });
});

app.patch("/api/admin/encargados/:id", authAdmin, (req, res) => {
  const enc = store.findEncargado(Number(req.params.id));
  if (!enc) return res.status(404).json({ detail: "No encontrado" });
  const { nombre, password, activo, empleado_ids: empIds, sector } = req.body || {};
  const patch = {};
  if (nombre != null) patch.nombre = String(nombre).trim();
  if (activo != null) patch.activo = !!activo;
  if (sector != null) {
    if (!sectorValido(sector)) {
      return res.status(400).json({ detail: "Sector inválido" });
    }
    patch.sector = normalizarSector(sector);
  }
  if (password && String(password).length >= 4) {
    patch.password_hash = bcrypt.hashSync(String(password), 10);
  }
  if (empIds != null) {
    patch.empleado_ids = [...new Set(empIds.map(Number).filter((n) => n > 0))];
  }
  store.updateEncargado(enc.id, patch);
  res.json({ ok: true });
});

app.delete("/api/admin/encargados/:id", authAdmin, (req, res) => {
  store.deleteEncargado(Number(req.params.id));
  res.json({ ok: true });
});

app.post("/api/admin/encargados/:id/liberar-celular", authAdmin, (req, res) => {
  const enc = store.findEncargado(Number(req.params.id));
  if (!enc) return res.status(404).json({ detail: "Encargado no encontrado" });
  store.updateEncargado(enc.id, { dispositivo_id: null });
  res.json({ ok: true, usuario: enc.usuario });
});

app.post("/api/encargado/login", (req, res) => {
  const { usuario, password, dispositivo_id: dispositivoId } = req.body || {};
  const enc = store.findEncargadoByUsuario(usuario);
  if (!enc || !enc.activo || !bcrypt.compareSync(String(password || ""), enc.password_hash)) {
    registrarFallo(usuario, "encargado_login_incorrecto");
    return res.status(401).json({ detail: "Usuario o clave incorrectos" });
  }
  if (!dispositivoId) {
    return res.status(400).json({
      detail: "No se detectó el celular. Cerrá la pestaña, volvé a abrir el link y permití el acceso.",
    });
  }

  const modoSupervisor = esSesionSupervisor(req);

  if (modoSupervisor) {
    liberarCelularEnOtrosEncargados(dispositivoId, enc.id);
    store.updateEncargado(enc.id, { dispositivo_id: dispositivoId });
    enc.dispositivo_id = dispositivoId;
  } else {
    const ocupado = celularOcupadoEnRol(dispositivoId, "encargado", enc.id);
    if (ocupado) {
      registrarFallo(enc.usuario, "encargado_celular_de_otro", ocupado.etiqueta);
      return res.status(403).json({
        detail: `En este celular ya hay otra sesión de ${ocupado.etiqueta}. Salí de esa cuenta o pedí «Liberar celular» en el panel supervisor.`,
      });
    }
    store.updateEncargado(enc.id, { dispositivo_id: dispositivoId });
  }

  const token = jwt.sign(
    { sub: String(enc.id), role: "encargado", nombre: enc.nombre },
    config.jwtSecret,
    { expiresIn: "8h" }
  );
  res.json({ token, encargado: { nombre: enc.nombre, usuario: enc.usuario } });
});

app.post("/api/encargado/logout", authEncargado, (req, res) => {
  store.updateEncargado(req.encargado.id, { dispositivo_id: null });
  res.json({ ok: true });
});

app.get("/api/encargado/alertas", authEncargado, (req, res) => {
  const ids = req.encargado.empleado_ids || [];
  const snap = snapshotState();
  res.json(generarAlertas(snap, { empleado_ids: ids, max: 60 }));
});

app.get("/api/encargado/reportes/resumen", authEncargado, (req, res) => {
  try {
    let { desde, hasta } = req.query;
    if (req.query.periodo === "semana") ({ desde, hasta } = rangoSemanaActual());
    else if (req.query.periodo === "mes") ({ desde, hasta } = rangoMesActual());
    if (!desde || !hasta) ({ desde, hasta } = rangoMesActual());
    const snap = snapshotState();
    const rep = generarReporteRrhh(snap, {
      desde,
      hasta,
      empleado_ids: req.encargado.empleado_ids || [],
    });
    res.json(rep);
  } catch (e) {
    res.status(400).json({ detail: e.message || "No se pudo generar el reporte" });
  }
});

app.get("/api/encargado/hoy", authEncargado, (req, res) => {
  const ids = new Set(req.encargado.empleado_ids || []);
  const lista = store.empleados.filter((e) => ids.has(e.id));
  res.json(resumenHoyParaEmpleados(lista));
});

app.get("/api/encargado/marcaciones", authEncargado, (req, res) => {
  const dias = Math.min(31, Math.max(1, Number(req.query.dias) || 7));
  const desde = new Date(Date.now() - dias * 86400000).toISOString();
  const ids = new Set(req.encargado.empleado_ids || []);
  const rows = store.marcaciones
    .filter((m) => ids.has(m.empleado_id) && m.registrado_en >= desde)
    .sort((a, b) => b.registrado_en.localeCompare(a.registrado_en))
    .map((m) => {
      const e = store.findEmpleado(m.empleado_id);
      const l = store.findLugar(m.lugar_id);
      return {
        legajo: e?.legajo,
        nombre: e?.nombre,
        lugar: l?.nombre,
        tipo: m.tipo,
        hora: m.registrado_en,
      };
    });
  res.json(rows);
});

app.get("/api/admin/hoy", authAdmin, (_req, res) => {
  res.json(resumenHoyParaEmpleados(store.empleados.filter((e) => e.activo)));
});

app.get("/api/admin/marcaciones", authAdmin, (_req, res) => {
  const rows = [...store.marcaciones]
    .sort((a, b) => b.registrado_en.localeCompare(a.registrado_en))
    .slice(0, 500)
    .map((m) => {
      const e = store.findEmpleado(m.empleado_id);
      const l = store.findLugar(m.lugar_id);
      return {
        id: m.id,
        legajo: e?.legajo,
        nombre: e?.nombre,
        lugar: l?.nombre,
        tipo: m.tipo,
        hora: m.registrado_en,
        distancia_metros: m.distancia_metros,
      };
    });
  res.json(rows);
});

app.get("/api/admin/export.csv", authAdmin, (_req, res) => {
  const desde = new Date(Date.now() - 31 * 86400000).toISOString();
  const rows = store.marcaciones
    .filter((m) => m.registrado_en >= desde)
    .sort((a, b) => a.registrado_en.localeCompare(b.registrado_en));
  const lines = ["legajo,nombre,lugar,tipo,hora_utc,distancia_m"];
  for (const m of rows) {
    const e = store.findEmpleado(m.empleado_id);
    const l = store.findLugar(m.lugar_id);
    lines.push(
      [e?.legajo, e?.nombre, l?.nombre, m.tipo, m.registrado_en, m.distancia_metros]
        .map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`)
        .join(",")
    );
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=marcaciones.csv");
  res.send(lines.join("\n"));
});

app.get("/api/admin/backup", authAdmin, (_req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="sistema-asistencia-backup.json"');
  res.send(
    JSON.stringify(
      {
        exportado_en: new Date().toISOString(),
        ...snapshotState(),
      },
      null,
      2
    )
  );
});

app.post("/api/admin/restore", authAdmin, (req, res) => {
  const body = req.body;
  if (!body || !Array.isArray(body.empleados) || !Array.isArray(body.lugares)) {
    return res.status(400).json({ detail: "JSON de respaldo inválido" });
  }
  try {
    replaceState(body);
    res.json({
      ok: true,
      empleados: store.empleados.length,
      lugares: store.lugares.length,
    });
  } catch (e) {
    res.status(400).json({ detail: e.message || "No se pudo restaurar" });
  }
});

app.get("/api/admin/intentos", authAdmin, (_req, res) => {
  res.json(
    store.intentos_fallidos.slice(0, 100).map((r) => ({
      legajo: r.legajo,
      motivo: r.motivo,
      detalle: r.detalle,
      cuando: r.creado_en,
    }))
  );
});

app.get("/shared/logo-municipalidad.svg", (_req, res) => {
  res.redirect(302, "/shared/logo-municipalidad.png?v=4");
});

app.get("/shared/logo-municipalidad.png", (_req, res) => {
  res.sendFile(join(WEB, "shared", "logo-municipalidad.png"));
});

app.get("/manifest.webmanifest", (_req, res) => {
  res.sendFile(join(WEB, "manifest.webmanifest"));
});
app.get("/empleado/manifest.webmanifest", (_req, res) => {
  res.sendFile(join(WEB, "empleado", "manifest.webmanifest"));
});
app.get("/encargados/manifest.webmanifest", (_req, res) => {
  res.sendFile(join(WEB, "encargados", "manifest.webmanifest"));
});
app.get("/sw.js", (_req, res) => {
  res.type("application/javascript").sendFile(join(WEB, "sw.js"));
});
app.use("/shared", express.static(join(WEB, "shared"), { maxAge: "1h" }));
app.get(["/admin", "/admin/", "/admin/index.html"], (_req, res) => sendWebHtml(res, "admin", "index.html"));
app.get(["/encargados", "/encargados/", "/encargados/index.html"], (_req, res) =>
  sendWebHtml(res, "encargados", "index.html")
);
app.get(["/empleado", "/empleado/", "/empleado/index.html"], (_req, res) =>
  sendWebHtml(res, "empleado", "index.html")
);
app.get("/", (_req, res) => sendWebHtml(res, "index.html"));
app.use("/empleado", express.static(join(WEB, "empleado")));
app.use("/encargados", express.static(join(WEB, "encargados")));
app.use("/admin", express.static(join(WEB, "admin")));

process.on("unhandledRejection", (err) => {
  console.error("[unhandledRejection]", err);
});

app.listen(config.port, config.host, () => {
  console.log(`Sistema:     http://127.0.0.1:${config.port}/`);
  console.log(`Supervisor:  http://127.0.0.1:${config.port}/admin/`);
  console.log(`Empleados:   http://127.0.0.1:${config.port}/empleado/`);
  initStore()
    .then(() => {
      const pinfo = persistenceInfo();
      console.log(`[store] Listo. Persistencia: ${pinfo.kind}`);
    })
    .catch((err) => {
      console.error("[store] Error al iniciar datos:", err);
    });
});
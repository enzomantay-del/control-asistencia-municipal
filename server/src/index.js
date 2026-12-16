import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

import { config } from "./config.js";
import { store, registrarFallo } from "./db.js";
import { dentroDeGeocerca } from "./geo.js";
import { codigoDiaLugar, qrPayloadValido } from "./qrLugar.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WEB = join(__dirname, "..", "..", "web");

const app = express();
app.set("trust proxy", 1);
app.use(cors());
app.use(express.json());

function urlEmpleados(req) {
  const base = config.publicUrl || `${req.protocol}://${req.get("host")}`;
  return `${base.replace(/\/$/, "")}/empleado/`;
}

app.get("/api/public/info", (req, res) => {
  res.json({
    empleado_url: urlEmpleados(req),
    titulo: "Asistencia municipal",
    mensaje_whatsapp:
      "Para marcar entrada y salida en tu puesto, abrí este link en el celular, agregalo a inicio si te lo pide, y entrá con tu legajo y PIN personal (cada uno el suyo):\n" +
      urlEmpleados(req),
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

function lugarConCodigo(l) {
  const codigo = codigoDiaLugar(l.id, l.qr_secreto);
  return { ...l, codigo_dia: codigo, qr_texto: `L${l.id}:${codigo}` };
}

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "asistencia-municipal", runtime: "node" });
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

  const titularDelCelular = store.findEmpleadoPorDispositivo(dispositivoId, emp.id);
  if (titularDelCelular) {
    registrarFallo(emp.legajo, "celular_de_otro_empleado", titularDelCelular.legajo);
    return res.status(403).json({
      detail: `Este celular ya está registrado para el legajo ${titularDelCelular.legajo}. Cada persona debe marcar desde su propio teléfono.`,
    });
  }

  if (emp.dispositivo_id && emp.dispositivo_id !== dispositivoId) {
    registrarFallo(emp.legajo, "celular_distinto", dispositivoId);
    return res.status(403).json({
      detail:
        "Tu legajo está vinculado a otro celular. Si cambiaste de teléfono, pedí al supervisor que toque «Liberar celular» en tu ficha.",
    });
  }

  if (!emp.dispositivo_id) {
    store.updateEmpleado(emp.id, { dispositivo_id: dispositivoId });
    emp.dispositivo_id = dispositivoId;
  }
  const lugar = store.findLugar(emp.lugar_id);
  const token = jwt.sign(
    { sub: String(emp.id), legajo: emp.legajo, role: "empleado" },
    config.jwtSecret,
    { expiresIn: "12h" }
  );
  res.json({
    token,
    empleado: { legajo: emp.legajo, nombre: emp.nombre, lugar: lugar?.nombre || "" },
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
  const lugar = store.findLugar(emp.lugar_id);
  const hoy = new Date().toISOString().slice(0, 10);
  let siguiente = "entrada";
  if (ultima?.tipo === "entrada" && ultima.registrado_en.slice(0, 10) === hoy) siguiente = "salida";
  res.json({
    ultima_marcacion: ultima?.tipo || null,
    ultima_hora: ultima?.registrado_en || null,
    siguiente,
    lugar: {
      id: lugar.id,
      nombre: lugar.nombre,
      lat: lugar.lat,
      lng: lugar.lng,
      radio_metros: lugar.radio_metros,
    },
  });
});

app.post("/api/empleado/marcar", authEmpleado, (req, res) => {
  const emp = req.empleado;
  const { tipo, lat, lng, precision_metros: precision, dispositivo_id: dispositivoId } = req.body || {};

  if (emp.dispositivo_id && dispositivoId && emp.dispositivo_id !== dispositivoId) {
    registrarFallo(emp.legajo, "marcar_celular_distinto", dispositivoId);
    return res.status(403).json({ detail: "Este celular no coincide con el registrado para tu legajo." });
  }
  const lugar = store.findLugar(emp.lugar_id);
  if (!lugar || !lugar.activo) return res.status(400).json({ detail: "Lugar no configurado" });

  const geo = dentroDeGeocerca(lat, lng, lugar.lat, lugar.lng, lugar.radio_metros, precision);
  if (!geo.ok) {
    registrarFallo(emp.legajo, "fuera_de_zona", geo.msg);
    return res.status(400).json({ detail: geo.msg });
  }

  const ultima = store.ultimaMarcacion(emp.id);
  const hoy = new Date().toISOString().slice(0, 10);

  if (tipo === "entrada") {
    if (ultima?.tipo === "entrada" && ultima.registrado_en.slice(0, 10) === hoy) {
      return res.status(400).json({ detail: "Ya registraste entrada hoy. Marcá salida." });
    }
  } else if (tipo === "salida") {
    if (!ultima || ultima.tipo !== "entrada") {
      return res.status(400).json({ detail: "Primero tenés que marcar entrada" });
    }
    if (ultima.registrado_en.slice(0, 10) !== hoy) {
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
    distancia_metros: geo.dist,
  });

  res.json({ ok: true, tipo, hora: ahora, distancia_metros: Math.round(geo.dist * 10) / 10 });
});

app.get("/api/admin/lugares", authAdmin, (_req, res) => {
  res.json(store.lugares.map(lugarConCodigo));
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

app.get("/api/admin/empleados", authAdmin, (_req, res) => {
  res.json(
    store.empleados.map(({ pin_hash, ...e }) => e)
  );
});

app.post("/api/admin/empleados/:id/liberar-celular", authAdmin, (req, res) => {
  const emp = store.findEmpleado(Number(req.params.id));
  if (!emp) return res.status(404).json({ detail: "Empleado no encontrado" });
  store.updateEmpleado(emp.id, { dispositivo_id: null });
  res.json({ ok: true, legajo: emp.legajo });
});

app.post("/api/admin/empleados", authAdmin, (req, res) => {
  const { legajo, nombre, pin, lugar_id: lugarId } = req.body || {};
  const leg = String(legajo || "")
    .trim()
    .toUpperCase();
  if (!leg || !String(nombre || "").trim()) {
    return res.status(400).json({ detail: "Faltan legajo o nombre" });
  }
  if (!pin || String(pin).length < 4) {
    return res.status(400).json({ detail: "El PIN debe tener al menos 4 caracteres" });
  }
  const lugar = store.findLugar(Number(lugarId));
  if (!lugar) {
    return res.status(400).json({ detail: "Elegí un lugar válido (primero guardá el lugar)" });
  }
  if (store.findEmpleadoByLegajo(leg)) {
    return res.status(400).json({ detail: "Legajo ya existe — usá otro número o borrá el anterior" });
  }
  const id = store.addEmpleado({
    legajo: leg,
    nombre,
    pin_hash: bcrypt.hashSync(String(pin), 10),
    lugar_id: lugarId,
  });
  res.json({ id });
});

app.get("/api/admin/hoy", authAdmin, (_req, res) => {
  const inicioIso = new Date().toISOString().slice(0, 10);
  const filas = store.empleados
    .filter((e) => e.activo)
    .map((e) => {
      const marc = store.marcaciones
        .filter((m) => m.empleado_id === e.id && m.registrado_en.slice(0, 10) >= inicioIso)
        .sort((a, b) => a.registrado_en.localeCompare(b.registrado_en));
      const entrada = marc.find((m) => m.tipo === "entrada");
      const salida = [...marc].reverse().find((m) => m.tipo === "salida");
      let estado = "ausente";
      if (entrada && salida) estado = "ok";
      else if (entrada) estado = "en_turno";
      return {
        legajo: e.legajo,
        nombre: e.nombre,
        entrada: entrada?.registrado_en || null,
        salida: salida?.registrado_en || null,
        estado,
      };
    });
  res.json(filas);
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

app.use("/shared", express.static(join(WEB, "shared")));
app.use("/empleado", express.static(join(WEB, "empleado"), { index: "index.html" }));
app.use("/admin", express.static(join(WEB, "admin"), { index: "index.html" }));
app.get("/", (_req, res) => res.sendFile(join(WEB, "index.html")));

app.listen(config.port, config.host, () => {
  console.log(`Supervisor:  http://127.0.0.1:${config.port}/admin/`);
  console.log(`Empleados:   http://127.0.0.1:${config.port}/empleado/  (mismo link para todos)`);
});
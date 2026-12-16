import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { dirname, join } from "path";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { config } from "./config.js";
import { lugarIdsDeEmpleado } from "./empleadoLugares.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataFile = config.dbPath.endsWith(".json")
  ? config.dbPath
  : join(dirname(config.dbPath), "asistencia.json");

mkdirSync(dirname(dataFile), { recursive: true });

const empty = () => ({
  lugares: [],
  empleados: [],
  encargados: [],
  marcaciones: [],
  intentos_fallidos: [],
  seq: { lugares: 1, empleados: 1, encargados: 1, marcaciones: 1, intentos_fallidos: 1 },
});

let state = empty();

function save() {
  writeFileSync(dataFile, JSON.stringify(state, null, 2), "utf8");
}

function migrate() {
  let dirty = false;
  if (!state.seq.encargados) {
    state.seq.encargados = 1;
    dirty = true;
  }
  if (!Array.isArray(state.encargados)) {
    state.encargados = [];
    dirty = true;
  }
  for (const e of state.empleados) {
    if (!Array.isArray(e.lugar_ids)) {
      e.lugar_ids = e.lugar_id != null ? [e.lugar_id] : [];
      dirty = true;
    }
    if (e.sector == null) {
      e.sector = "";
      dirty = true;
    }
  }
  for (const enc of state.encargados) {
    if (enc.sector == null) {
      enc.sector = "";
      dirty = true;
    }
  }
  if (dirty) save();
}

function load() {
  if (!existsSync(dataFile)) return seedDemo();
  try {
    state = { ...empty(), ...JSON.parse(readFileSync(dataFile, "utf8")) };
    migrate();
  } catch {
    state = empty();
    seedDemo();
  }
}

function nextId(table) {
  if (!state.seq[table]) state.seq[table] = 1;
  const id = state.seq[table]++;
  return id;
}

function seedDemo() {
  if (state.lugares.length) return;
  const lugarId = nextId("lugares");
  state.lugares.push({
    id: lugarId,
    nombre: "Puesto remoto — ejemplo",
    lat: -27.0431,
    lng: -55.2245,
    radio_metros: 120,
    qr_secreto: crypto.randomBytes(16).toString("hex"),
    activo: true,
  });
  state.empleados.push({
    id: nextId("empleados"),
    legajo: "DEMO001",
    nombre: "Agente de prueba",
    pin_hash: bcrypt.hashSync("1234", 10),
    lugar_ids: [lugarId],
    activo: true,
    dispositivo_id: null,
    sector: "Turismo",
  });
  save();
}

load();

export const store = {
  dataFile,
  reload: load,
  _save: save,
  get lugares() {
    return state.lugares;
  },
  get empleados() {
    return state.empleados;
  },
  get encargados() {
    return state.encargados;
  },
  get marcaciones() {
    return state.marcaciones;
  },
  get intentos_fallidos() {
    return state.intentos_fallidos;
  },
  findEmpleadoByLegajo(legajo) {
    return state.empleados.find((e) => e.legajo === legajo);
  },
  findEmpleadoPorDispositivo(dispositivoId, exceptoId = null) {
    if (!dispositivoId) return null;
    return state.empleados.find(
      (e) => e.activo && e.dispositivo_id === dispositivoId && e.id !== exceptoId
    );
  },
  findEmpleado(id) {
    return state.empleados.find((e) => e.id === id);
  },
  findEncargado(id) {
    return state.encargados.find((e) => e.id === id);
  },
  findEncargadoByUsuario(usuario) {
    const u = String(usuario || "").trim().toLowerCase();
    return state.encargados.find((e) => e.usuario === u);
  },
  findLugar(id) {
    return state.lugares.find((l) => l.id === id);
  },
  ultimaMarcacion(empleadoId) {
    return [...state.marcaciones]
      .filter((m) => m.empleado_id === empleadoId)
      .sort((a, b) => b.registrado_en.localeCompare(a.registrado_en))[0];
  },
  addMarcacion(row) {
    const id = nextId("marcaciones");
    state.marcaciones.push({ id, ...row });
    save();
    return id;
  },
  addLugar(row) {
    const id = nextId("lugares");
    state.lugares.push({
      id,
      activo: true,
      qr_secreto: crypto.randomBytes(16).toString("hex"),
      ...row,
    });
    save();
    return id;
  },
  updateLugar(id, patch) {
    const i = state.lugares.findIndex((l) => l.id === id);
    if (i < 0) return false;
    state.lugares[i] = { ...state.lugares[i], ...patch };
    save();
    return true;
  },
  deleteLugar(id) {
    const usado = state.empleados.some((e) => lugarIdsDeEmpleado(e).includes(id));
    if (usado) return { ok: false, reason: "Hay personal asignado a este lugar" };
    state.lugares = state.lugares.filter((l) => l.id !== id);
    save();
    return { ok: true };
  },
  addEmpleado(row) {
    const id = nextId("empleados");
    state.empleados.push({ id, activo: true, dispositivo_id: null, ...row });
    save();
    return id;
  },
  updateEmpleado(id, patch) {
    const i = state.empleados.findIndex((e) => e.id === id);
    if (i >= 0) {
      state.empleados[i] = { ...state.empleados[i], ...patch };
      save();
    }
  },
  deleteEmpleado(id) {
    state.empleados = state.empleados.filter((e) => e.id !== id);
    for (const enc of state.encargados) {
      enc.empleado_ids = (enc.empleado_ids || []).filter((x) => x !== id);
    }
    save();
  },
  addEncargado(row) {
    const id = nextId("encargados");
    state.encargados.push({ id, activo: true, empleado_ids: [], ...row });
    save();
    return id;
  },
  updateEncargado(id, patch) {
    const i = state.encargados.findIndex((e) => e.id === id);
    if (i >= 0) {
      state.encargados[i] = { ...state.encargados[i], ...patch };
      save();
    }
  },
  deleteEncargado(id) {
    state.encargados = state.encargados.filter((e) => e.id !== id);
    save();
  },
  addFallo(row) {
    state.intentos_fallidos.unshift({
      id: nextId("intentos_fallidos"),
      creado_en: new Date().toISOString(),
      ...row,
    });
    if (state.intentos_fallidos.length > 200) state.intentos_fallidos.length = 200;
    save();
  },
};

export function registrarFallo(legajo, motivo, detalle = null) {
  store.addFallo({ legajo: legajo || null, motivo, detalle });
}
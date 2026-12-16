import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { dirname, join } from "path";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { config } from "./config.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataFile = config.dbPath.endsWith(".json")
  ? config.dbPath
  : join(dirname(config.dbPath), "asistencia.json");

mkdirSync(dirname(dataFile), { recursive: true });

const empty = () => ({
  lugares: [],
  empleados: [],
  marcaciones: [],
  intentos_fallidos: [],
  seq: { lugares: 1, empleados: 1, marcaciones: 1, intentos_fallidos: 1 },
});

let state = empty();

function load() {
  if (!existsSync(dataFile)) return seedDemo();
  try {
    state = { ...empty(), ...JSON.parse(readFileSync(dataFile, "utf8")) };
  } catch {
    state = empty();
    seedDemo();
  }
}

function save() {
  writeFileSync(dataFile, JSON.stringify(state, null, 2), "utf8");
}

function nextId(table) {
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
    lugar_id: lugarId,
    activo: true,
    dispositivo_id: null,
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
    state.lugares.push({ id, activo: true, ...row });
    save();
    return id;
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
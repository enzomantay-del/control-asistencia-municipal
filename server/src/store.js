import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from "fs";
import { dirname, join } from "path";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { config } from "./config.js";
import { lugarIdsDeEmpleado } from "./empleadoLugares.js";
import { createPostgresPersistence } from "./persistence.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataFile = config.dbPath.endsWith(".json")
  ? config.dbPath
  : join(dirname(config.dbPath), "asistencia.json");

mkdirSync(dirname(dataFile), { recursive: true });

const defaultParametrosRrhh = () => ({
  tolerancia_minutos: 15,
  hora_entrada_default: "08:00",
  hora_salida_default: "16:00",
});

const empty = () => ({
  lugares: [],
  empleados: [],
  encargados: [],
  marcaciones: [],
  intentos_fallidos: [],
  parametros_rrhh: defaultParametrosRrhh(),
  horarios_sector: {},
  feriados: [],
  ausencias: [],
  seq: {
    lugares: 1,
    empleados: 1,
    encargados: 1,
    marcaciones: 1,
    intentos_fallidos: 1,
    ausencias: 1,
  },
});

let state = empty();
/** @type {ReturnType<createPostgresPersistence> | null} */
let pg = null;
let persistenceKind = "file";
let saveChain = Promise.resolve();
let storeReady = false;
let storeInitError = null;

export function persistenceInfo() {
  return { kind: persistenceKind, dataFile, postgres: !!pg };
}

function emptyState(s) {
  return !s.empleados?.length && !s.lugares?.length && !s.encargados?.length && !s.marcaciones?.length;
}

function migrate() {
  let dirty = false;
  if (!state.seq) state.seq = empty().seq;
  if (!state.seq.encargados) {
    state.seq.encargados = 1;
    dirty = true;
  }
  if (!Array.isArray(state.encargados)) {
    state.encargados = [];
    dirty = true;
  }
  if (!Array.isArray(state.empleados)) state.empleados = [];
  if (!Array.isArray(state.lugares)) state.lugares = [];
  for (const e of state.empleados) {
    if (!Array.isArray(e.lugar_ids)) {
      e.lugar_ids = e.lugar_id != null ? [e.lugar_id] : [];
      dirty = true;
    }
    if (e.sector == null) {
      e.sector = "";
      dirty = true;
    }
    if (e.jornada == null || typeof e.jornada !== "object") {
      e.jornada = undefined;
    }
  }
  for (const enc of state.encargados) {
    if (enc.sector == null) {
      enc.sector = "";
      dirty = true;
    }
    if (enc.dispositivo_id === undefined) {
      enc.dispositivo_id = null;
      dirty = true;
    }
  }
  if (!state.parametros_rrhh) {
    state.parametros_rrhh = defaultParametrosRrhh();
    dirty = true;
  } else {
    const d = defaultParametrosRrhh();
    for (const k of Object.keys(d)) {
      if (state.parametros_rrhh[k] == null) {
        state.parametros_rrhh[k] = d[k];
        dirty = true;
      }
    }
  }
  if (!state.horarios_sector || typeof state.horarios_sector !== "object") {
    state.horarios_sector = {};
    dirty = true;
  }
  if (!Array.isArray(state.feriados)) {
    state.feriados = [];
    dirty = true;
  }
  if (!Array.isArray(state.ausencias)) {
    state.ausencias = [];
    dirty = true;
  }
  if (!state.seq.ausencias) {
    state.seq.ausencias = 1;
    dirty = true;
  }
  for (const a of state.ausencias || []) {
    if (!Array.isArray(a.adjuntos)) {
      a.adjuntos = [];
      dirty = true;
    }
    if (a.es_justificacion === undefined) {
      a.es_justificacion = a.creado_por_rol === "empleado";
      dirty = true;
    }
  }
  if (dirty) saveSync();
}

export function storeStatus() {
  return {
    ready: storeReady,
    error: storeInitError ? String(storeInitError.message || storeInitError) : null,
  };
}

export function isStoreReady() {
  return storeReady;
}

function writeFileAtomic(targetPath, text) {
  const tmp = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, targetPath);
}

function loadFromFile() {
  if (!existsSync(dataFile)) return null;
  try {
    return { ...empty(), ...JSON.parse(readFileSync(dataFile, "utf8")) };
  } catch (err) {
    console.error("[store] Archivo JSON corrupto:", err.message);
    try {
      renameSync(dataFile, `${dataFile}.corrupt.${Date.now()}`);
    } catch (_) {}
    return null;
  }
}

function saveToFile() {
  try {
    writeFileAtomic(dataFile, JSON.stringify(state, null, 2));
  } catch (err) {
    console.error("[store] No se pudo guardar en disco:", err.message);
  }
}

function saveSync() {
  saveToFile();
  if (pg) {
    saveChain = saveChain.then(() => pg.save(state)).catch((err) => {
      console.error("[store] Error al guardar en Postgres:", err.message);
    });
  }
}

function seedDemo() {
  if (state.lugares.length || state.empleados.length) return;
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
  saveSync();
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`${label} (${ms}ms)`)), ms);
    }),
  ]);
}

async function bootstrapPostgres(dbUrl) {
  pg = createPostgresPersistence(dbUrl);
  const fromPg = await pg.load();
  if (fromPg && !emptyState(fromPg)) {
    state = { ...empty(), ...fromPg };
    migrate();
    saveToFile();
    console.log("[store] Datos cargados desde Postgres.");
    return;
  }
  const fromFile = loadFromFile();
  if (fromFile && !emptyState(fromFile)) {
    state = fromFile;
    migrate();
    await pg.save(state);
    console.log("[store] Datos importados del archivo local a Postgres.");
    return;
  }
  if (fromPg) {
    state = { ...empty(), ...fromPg };
    migrate();
    return;
  }
  seedDemo();
  await pg.save(state);
  console.log("[store] Base nueva en Postgres (demo).");
}

export async function initStore() {
  storeReady = false;
  storeInitError = null;
  try {
    const dbUrl = process.env.DATABASE_URL?.trim();
    if (dbUrl) {
      persistenceKind = "postgres";
      try {
        await withTimeout(bootstrapPostgres(dbUrl), 18_000, "Conexión Postgres");
        return;
      } catch (err) {
        console.error("[store] Postgres no disponible, usando archivo local:", err.message);
        pg = null;
        persistenceKind = "file-fallback";
      }
    }

    const fromFile = loadFromFile();
    if (fromFile) {
      state = fromFile;
      migrate();
      console.log("[store] Datos cargados desde archivo.");
      return;
    }
    seedDemo();
    console.log("[store] Base nueva en archivo (demo).");
  } catch (err) {
    storeInitError = err;
    console.error("[store] Error crítico al cargar datos:", err);
    if (emptyState(state)) {
      try {
        seedDemo();
      } catch (_) {}
    }
  } finally {
    storeReady = true;
  }
}

export function getParametrosRrhh() {
  return JSON.parse(JSON.stringify(state.parametros_rrhh || defaultParametrosRrhh()));
}

export function updateParametrosRrhh(patch) {
  state.parametros_rrhh = { ...defaultParametrosRrhh(), ...state.parametros_rrhh, ...patch };
  migrate();
  saveSync();
  return getParametrosRrhh();
}

export function getHorariosSector() {
  return JSON.parse(JSON.stringify(state.horarios_sector || {}));
}

export function setHorarioSector(sector, horario) {
  const s = String(sector || "").trim();
  if (!s) return getHorariosSector();
  const sinDatos =
    !horario ||
    ((!horario.entrada || horario.entrada === "") &&
      (!horario.salida || horario.salida === "") &&
      (horario.tolerancia_minutos == null || horario.tolerancia_minutos === ""));
  if (sinDatos) {
    delete state.horarios_sector[s];
  } else {
    const prev = state.horarios_sector[s] || {};
    state.horarios_sector[s] = {
      ...prev,
      entrada: horario.entrada || state.parametros_rrhh.hora_entrada_default,
      salida: horario.salida || state.parametros_rrhh.hora_salida_default,
    };
    if (horario.tolerancia_minutos != null && horario.tolerancia_minutos !== "") {
      const t = Math.max(0, Math.min(120, Number(horario.tolerancia_minutos)));
      state.horarios_sector[s].tolerancia_minutos = t;
    }
    for (const turno of ["manana", "tarde"]) {
      if (horario[turno] && typeof horario[turno] === "object") {
        state.horarios_sector[s][turno] = horario[turno];
      }
    }
  }
  saveSync();
  return getHorariosSector();
}

export function setFeriados(fechas) {
  const set = new Set();
  for (const f of fechas || []) {
    const t = String(f).trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) set.add(t);
  }
  state.feriados = [...set].sort();
  saveSync();
  return state.feriados;
}

export function listMarcaciones() {
  return state.marcaciones;
}

export function snapshotState() {
  return JSON.parse(JSON.stringify(state));
}

export function replaceState(raw) {
  if (!raw || typeof raw !== "object") throw new Error("Backup inválido");
  state = { ...empty(), ...raw };
  migrate();
  saveSync();
}

function nextId(table) {
  if (!state.seq[table]) state.seq[table] = 1;
  const id = state.seq[table]++;
  return id;
}

export const store = {
  dataFile,
  reload: async () => {
    await initStore();
  },
  _save: saveSync,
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
  get ausencias() {
    return state.ausencias;
  },
  findAusencia(id) {
    return state.ausencias.find((a) => a.id === id);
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
  findEncargadoPorDispositivo(dispositivoId, exceptoId = null) {
    if (!dispositivoId) return null;
    return state.encargados.find(
      (e) => e.activo && e.dispositivo_id === dispositivoId && e.id !== exceptoId
    );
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
    saveSync();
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
    saveSync();
    return id;
  },
  updateLugar(id, patch) {
    const i = state.lugares.findIndex((l) => l.id === id);
    if (i < 0) return false;
    state.lugares[i] = { ...state.lugares[i], ...patch };
    saveSync();
    return true;
  },
  deleteLugar(id) {
    const usado = state.empleados.some((e) => lugarIdsDeEmpleado(e).includes(id));
    if (usado) return { ok: false, reason: "Hay personal asignado a este lugar" };
    state.lugares = state.lugares.filter((l) => l.id !== id);
    saveSync();
    return { ok: true };
  },
  addEmpleado(row) {
    const id = nextId("empleados");
    state.empleados.push({ id, activo: true, dispositivo_id: null, ...row });
    saveSync();
    return id;
  },
  updateEmpleado(id, patch) {
    const i = state.empleados.findIndex((e) => e.id === id);
    if (i >= 0) {
      state.empleados[i] = { ...state.empleados[i], ...patch };
      saveSync();
    }
  },
  deleteEmpleado(id) {
    state.empleados = state.empleados.filter((e) => e.id !== id);
    for (const enc of state.encargados) {
      enc.empleado_ids = (enc.empleado_ids || []).filter((x) => x !== id);
    }
    saveSync();
  },
  addEncargado(row) {
    const id = nextId("encargados");
    state.encargados.push({
      id,
      activo: true,
      empleado_ids: [],
      dispositivo_id: null,
      ...row,
    });
    saveSync();
    return id;
  },
  updateEncargado(id, patch) {
    const i = state.encargados.findIndex((e) => e.id === id);
    if (i >= 0) {
      state.encargados[i] = { ...state.encargados[i], ...patch };
      saveSync();
    }
  },
  deleteEncargado(id) {
    state.encargados = state.encargados.filter((e) => e.id !== id);
    saveSync();
  },
  addFallo(row) {
    state.intentos_fallidos.unshift({
      id: nextId("intentos_fallidos"),
      creado_en: new Date().toISOString(),
      ...row,
    });
    if (state.intentos_fallidos.length > 200) state.intentos_fallidos.length = 200;
    saveSync();
  },
  addAusencia(row) {
    const id = nextId("ausencias");
    const rec = {
      id,
      estado: row.estado || "pendiente",
      nota: row.nota || "",
      motivo_rechazo: "",
      creado_en: new Date().toISOString(),
      revisado_en: null,
      adjuntos: [],
      es_justificacion: false,
      ...row,
    };
    if (!Array.isArray(rec.adjuntos)) rec.adjuntos = [];
    state.ausencias.push(rec);
    saveSync();
    return rec;
  },
  addAdjuntoAusencia(ausenciaId, adjunto) {
    const a = state.ausencias.find((x) => x.id === ausenciaId);
    if (!a) return null;
    if (!Array.isArray(a.adjuntos)) a.adjuntos = [];
    if (a.adjuntos.length >= 3) return { error: "Máximo 3 archivos por solicitud" };
    a.adjuntos.push(adjunto);
    saveSync();
    return adjunto;
  },
  getAdjuntoAusencia(ausenciaId, adjuntoId) {
    const a = state.ausencias.find((x) => x.id === ausenciaId);
    if (!a) return null;
    return (a.adjuntos || []).find((x) => x.id === adjuntoId) || null;
  },
  updateAusencia(id, patch) {
    const i = state.ausencias.findIndex((a) => a.id === id);
    if (i < 0) return null;
    state.ausencias[i] = { ...state.ausencias[i], ...patch };
    saveSync();
    return state.ausencias[i];
  },
  deleteAusencia(id) {
    const antes = state.ausencias.length;
    state.ausencias = state.ausencias.filter((a) => a.id !== id);
    if (state.ausencias.length !== antes) saveSync();
    return antes !== state.ausencias.length;
  },
};

export function registrarFallo(legajo, motivo, detalle = null) {
  store.addFallo({ legajo: legajo || null, motivo, detalle });
}
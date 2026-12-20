export const TIPOS_AUSENCIA = ["vacaciones", "licencia_medica", "licencia", "otro"];
export const ESTADOS_AUSENCIA = ["pendiente", "aprobada", "rechazada"];

const TZ = "America/Argentina/Cordoba";

export function fechaLocalHoy() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

export function fechaLocalDeIso(iso) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
}

export function normalizarFechaYmd(v) {
  const t = String(v || "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
}

export function etiquetaTipo(tipo) {
  const map = {
    vacaciones: "Vacaciones",
    licencia_medica: "Licencia médica",
    licencia: "Licencia",
    otro: "Otro",
  };
  return map[tipo] || tipo;
}

export function eachDayYmd(desdeYmd, hastaYmd, fn) {
  let cur = desdeYmd;
  while (cur <= hastaYmd) {
    fn(cur);
    const [y, m, d] = cur.split("-").map(Number);
    cur = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  }
}

export function ausenciaCubreDia(ausencia, diaYmd, soloAprobada = true) {
  if (!ausencia) return false;
  if (soloAprobada && ausencia.estado !== "aprobada") return false;
  const d = normalizarFechaYmd(diaYmd);
  const desde = normalizarFechaYmd(ausencia.desde);
  const hasta = normalizarFechaYmd(ausencia.hasta);
  if (!d || !desde || !hasta) return false;
  return d >= desde && d <= hasta;
}

/** Días (YYYY-MM-DD) con ausencia aprobada en el rango, para un empleado. */
export function diasAusenciaAprobada(ausencias, empleadoId, desdeYmd, hastaYmd) {
  const set = new Set();
  for (const a of ausencias || []) {
    if (a.empleado_id !== empleadoId || a.estado !== "aprobada") continue;
    const d0 = normalizarFechaYmd(a.desde);
    const d1 = normalizarFechaYmd(a.hasta);
    if (!d0 || !d1) continue;
    const ini = d0 > desdeYmd ? d0 : desdeYmd;
    const fin = d1 < hastaYmd ? d1 : hastaYmd;
    if (ini > fin) continue;
    eachDayYmd(ini, fin, (day) => set.add(day));
  }
  return set;
}

export function ausenciaActivaEnFecha(ausencias, empleadoId, fechaYmd) {
  return (ausencias || []).find(
    (a) => a.empleado_id === empleadoId && ausenciaCubreDia(a, fechaYmd, true)
  );
}

export function rangosSolapan(desdeA, hastaA, desdeB, hastaB) {
  return !(hastaA < desdeB || hastaB < desdeA);
}

export function validarNuevaAusencia({ empleado_id, tipo, desde, hasta }) {
  if (!empleado_id) return "Falta el empleado";
  if (!TIPOS_AUSENCIA.includes(tipo)) return "Tipo de ausencia inválido";
  const d0 = normalizarFechaYmd(desde);
  const d1 = normalizarFechaYmd(hasta);
  if (!d0 || !d1) return "Fechas inválidas (use AAAA-MM-DD)";
  if (d0 > d1) return "La fecha desde no puede ser posterior a hasta";
  return null;
}

export function ausenciaPublica(a, empleados, encargados) {
  const emp = empleados.find((e) => e.id === a.empleado_id);
  let creadoPor = null;
  if (a.creado_por_rol === "encargado") {
    const enc = encargados.find((e) => e.id === a.creado_por_id);
    creadoPor = enc ? `Encargado/a ${enc.nombre}` : "Encargado/a";
  } else if (a.creado_por_rol === "admin") {
    creadoPor = "Supervisor/a";
  } else if (a.creado_por_rol === "empleado") {
    creadoPor = emp ? `${emp.nombre} (personal)` : "Personal";
  }
  const adj = a.adjuntos || [];
  return {
    id: a.id,
    empleado_id: a.empleado_id,
    legajo: emp?.legajo,
    nombre: emp?.nombre,
    sector: emp?.sector || "",
    tipo: a.tipo,
    tipo_etiqueta: etiquetaTipo(a.tipo),
    desde: a.desde,
    hasta: a.hasta,
    estado: a.estado,
    nota: a.nota || "",
    motivo_rechazo: a.motivo_rechazo || "",
    creado_en: a.creado_en,
    creado_por: creadoPor,
    revisado_en: a.revisado_en || null,
    es_justificacion: !!a.es_justificacion,
    adjuntos: adj.map((x) => ({
      id: x.id,
      nombre: x.nombre,
      mime: x.mime,
      tamano: x.tamano,
      creado_en: x.creado_en,
    })),
    tiene_adjuntos: adj.length > 0,
  };
}
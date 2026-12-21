const TZ = "America/Argentina/Cordoba";

export function defaultJornada() {
  return {
    dias_semana: [1, 2, 3, 4, 5],
    trabaja_feriados: false,
    turno: "",
    entrada: "",
    salida: "",
    tolerancia_minutos: null,
  };
}

export function jornadaDeEmpleado(emp) {
  const j = emp?.jornada;
  if (!j || typeof j !== "object") return defaultJornada();
  return normalizarJornada(j);
}

/**
 * @param {object} raw desde API o formulario
 */
export function normalizarJornada(raw) {
  const d = defaultJornada();
  if (!raw || typeof raw !== "object") return d;

  if (Array.isArray(raw.dias_semana)) {
    const nums = raw.dias_semana.map((n) => Number(n)).filter((n) => n >= 0 && n <= 6);
    d.dias_semana = [...new Set(nums)].sort((a, b) => a - b);
    if (!d.dias_semana.length) d.dias_semana = [1, 2, 3, 4, 5];
  }

  if (raw.trabaja_feriados != null) d.trabaja_feriados = !!raw.trabaja_feriados;

  const turno = String(raw.turno || "").trim().toLowerCase();
  if (turno === "manana" || turno === "mañana") d.turno = "manana";
  else if (turno === "tarde") d.turno = "tarde";
  else d.turno = "";

  if (raw.entrada != null && String(raw.entrada).trim() !== "") {
    d.entrada = normalizarHm(String(raw.entrada).trim()) || d.entrada;
  }
  if (raw.salida != null && String(raw.salida).trim() !== "") {
    d.salida = normalizarHm(String(raw.salida).trim()) || d.salida;
  }
  if (raw.tolerancia_minutos != null && raw.tolerancia_minutos !== "") {
    d.tolerancia_minutos = Math.max(0, Math.min(120, Number(raw.tolerancia_minutos)));
  }

  return d;
}

function normalizarHm(hm) {
  if (!/^\d{1,2}:\d{2}$/.test(hm)) return null;
  const [h, m] = hm.split(":").map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function diaSemanaYmd(fechaYmd) {
  const [y, mo, d] = fechaYmd.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
}

export function diaEsLaborableParaEmpleado(emp, fechaYmd, feriadosSet) {
  const j = jornadaDeEmpleado(emp);
  const esFeriado = feriadosSet.has(fechaYmd);
  if (esFeriado) return j.trabaja_feriados;
  const wd = diaSemanaYmd(fechaYmd);
  return j.dias_semana.includes(wd);
}

export function diasLaborablesEmpleado(emp, desdeYmd, hastaYmd, feriadosSet) {
  const out = [];
  let cur = desdeYmd;
  while (cur <= hastaYmd) {
    if (diaEsLaborableParaEmpleado(emp, cur, feriadosSet)) out.push(cur);
    const [y, mo, d] = cur.split("-").map(Number);
    const next = new Date(Date.UTC(y, mo - 1, d + 1));
    cur = next.toISOString().slice(0, 10);
  }
  return out;
}

function parseHoraHm(hm) {
  const [h, m] = String(hm || "08:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function bloqueHorario(h) {
  if (!h || typeof h !== "object") return null;
  const entrada = h.entrada && String(h.entrada).trim();
  if (!entrada) return null;
  return {
    entrada: parseHoraHm(entrada),
    salida: parseHoraHm(h.salida || "16:00"),
    tolerancia_minutos:
      h.tolerancia_minutos != null && h.tolerancia_minutos !== ""
        ? Number(h.tolerancia_minutos)
        : null,
  };
}

/** Horario esperado de entrada/salida (minutos desde medianoche para entrada/salida). */
export function horarioParaEmpleado(emp, parametros, horariosSector) {
  const j = jornadaDeEmpleado(emp);
  const parametrosSafe = parametros || {};
  const toleranciaGlobal = Number(parametrosSafe.tolerancia_minutos) || 15;
  const sec = emp.sector || "";
  const hSec = horariosSector[sec] || {};

  if (j.entrada) {
    return {
      entrada: parseHoraHm(j.entrada),
      salida: parseHoraHm(j.salida || parametrosSafe.hora_salida_default || "16:00"),
      tolerancia_minutos: j.tolerancia_minutos ?? toleranciaGlobal,
    };
  }

  if (j.turno === "manana" && bloqueHorario(hSec.manana)) {
    const b = bloqueHorario(hSec.manana);
    return {
      entrada: b.entrada,
      salida: b.salida,
      tolerancia_minutos: b.tolerancia_minutos ?? toleranciaGlobal,
    };
  }
  if (j.turno === "tarde" && bloqueHorario(hSec.tarde)) {
    const b = bloqueHorario(hSec.tarde);
    return {
      entrada: b.entrada,
      salida: b.salida,
      tolerancia_minutos: b.tolerancia_minutos ?? toleranciaGlobal,
    };
  }

  const toleranciaSector =
    hSec.tolerancia_minutos != null && hSec.tolerancia_minutos !== ""
      ? Number(hSec.tolerancia_minutos)
      : null;

  return {
    entrada: parseHoraHm(hSec.entrada || parametrosSafe.hora_entrada_default || "08:00"),
    salida: parseHoraHm(hSec.salida || parametrosSafe.hora_salida_default || "16:00"),
    tolerancia_minutos: toleranciaSector ?? toleranciaGlobal,
  };
}

export function resumenJornadaTexto(emp) {
  const j = jornadaDeEmpleado(emp);
  const nombres = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sa"];
  const dias = j.dias_semana.map((d) => nombres[d]).join(" ");
  const turno = j.turno === "manana" ? "mañana" : j.turno === "tarde" ? "tarde" : "";
  const fer = j.trabaja_feriados ? " · feriados sí" : "";
  const hor = j.entrada ? ` · ${j.entrada}–${j.salida || "?"}` : turno ? ` · turno ${turno}` : "";
  return `${dias}${fer}${hor}`.trim();
}

export { TZ };
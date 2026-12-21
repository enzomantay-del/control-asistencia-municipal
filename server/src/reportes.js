import { diasAusenciaAprobada } from "./ausencias.js";

const TZ = "America/Argentina/Cordoba";

function fechaLocal(d) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}

function partesHoraLocal(iso) {
  const d = new Date(iso);
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(d);
  const h = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value || 0);
  return h * 60 + m;
}

function parseHoraHm(hm) {
  const [h, m] = String(hm || "08:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function esFinDeSemana(fechaYmd) {
  const [y, mo, d] = fechaYmd.split("-").map(Number);
  const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return wd === 0 || wd === 6;
}

function diasLaborables(desdeYmd, hastaYmd, feriadosSet) {
  const out = [];
  let cur = desdeYmd;
  while (cur <= hastaYmd) {
    if (!esFinDeSemana(cur) && !feriadosSet.has(cur)) out.push(cur);
    const [y, mo, d] = cur.split("-").map(Number);
    const next = new Date(Date.UTC(y, mo - 1, d + 1));
    cur = next.toISOString().slice(0, 10);
  }
  return out;
}

function horarioEsperado(emp, parametros, horariosSector) {
  const sec = emp.sector || "";
  const h = horariosSector[sec];
  const toleranciaSector =
    h?.tolerancia_minutos != null && h?.tolerancia_minutos !== ""
      ? Number(h.tolerancia_minutos)
      : null;
  return {
    entrada: parseHoraHm(h?.entrada || parametros.hora_entrada_default),
    salida: parseHoraHm(h?.salida || parametros.hora_salida_default),
    tolerancia_minutos: toleranciaSector,
  };
}

function marcacionesPorDia(marcaciones, empleadoId, desdeYmd, hastaYmd) {
  const porDia = new Map();
  for (const m of marcaciones) {
    if (m.empleado_id !== empleadoId) continue;
    const dia = fechaLocal(new Date(m.registrado_en));
    if (dia < desdeYmd || dia > hastaYmd) continue;
    if (!porDia.has(dia)) porDia.set(dia, { entrada: null, salida: null });
    const row = porDia.get(dia);
    if (m.tipo === "entrada") {
      if (!row.entrada || m.registrado_en < row.entrada) row.entrada = m.registrado_en;
    } else if (m.tipo === "salida") {
      if (!row.salida || m.registrado_en > row.salida) row.salida = m.registrado_en;
    }
  }
  return porDia;
}

function minutosTrabajados(entradaIso, salidaIso) {
  if (!entradaIso || !salidaIso) return 0;
  const ms = new Date(salidaIso) - new Date(entradaIso);
  if (ms <= 0) return 0;
  return Math.round(ms / 60000);
}

/**
 * @param {{ empleados: object[], marcaciones: object[], parametros_rrhh: object, horarios_sector: object, feriados: string[] }} data
 */
export function generarReporteRrhh(data, { desde, hasta, sector = null, empleado_ids = null }) {
  const desdeYmd = String(desde).slice(0, 10);
  const hastaYmd = String(hasta).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desdeYmd) || !/^\d{4}-\d{2}-\d{2}$/.test(hastaYmd)) {
    throw new Error("Fechas inválidas (use AAAA-MM-DD)");
  }
  if (desdeYmd > hastaYmd) throw new Error("La fecha desde no puede ser posterior a hasta");

  const parametros = data.parametros_rrhh || {};
  const horariosSector = data.horarios_sector || {};
  const feriadosSet = new Set(data.feriados || []);
  const tolerancia = Number(parametros.tolerancia_minutos) || 15;

  let empleados = (data.empleados || []).filter((e) => e.activo);
  if (sector) empleados = empleados.filter((e) => (e.sector || "") === sector);
  if (empleado_ids?.length) {
    const idSet = new Set(empleado_ids);
    empleados = empleados.filter((e) => idSet.has(e.id));
  }

  const laborables = diasLaborables(desdeYmd, hastaYmd, feriadosSet);
  const filas = [];

  for (const emp of empleados) {
    const esperado = horarioEsperado(emp, parametros, horariosSector);
    const porDia = marcacionesPorDia(data.marcaciones || [], emp.id, desdeYmd, hastaYmd);
    const diasJust = diasAusenciaAprobada(data.ausencias || [], emp.id, desdeYmd, hastaYmd);

    let diasConEntrada = 0;
    let diasPuntuales = 0;
    let diasTarde = 0;
    let minutosTotales = 0;
    let faltas = 0;
    let diasJustificados = 0;

    for (const dia of laborables) {
      if (diasJust.has(dia) && !porDia.get(dia)?.entrada) {
        diasJustificados += 1;
        continue;
      }
      const par = porDia.get(dia);
      if (!par?.entrada) {
        faltas += 1;
        continue;
      }
      diasConEntrada += 1;
      const minEntrada = partesHoraLocal(par.entrada);
      const tolEmp = esperado.tolerancia_minutos ?? tolerancia;
      const limite = esperado.entrada + tolEmp;
      if (minEntrada <= limite) diasPuntuales += 1;
      else diasTarde += 1;
      minutosTotales += minutosTrabajados(par.entrada, par.salida);
    }

    const diasLab = laborables.length || 1;
    const diasCuentaAsist = diasConEntrada + diasJustificados;
    filas.push({
      empleado_id: emp.id,
      legajo: emp.legajo,
      nombre: emp.nombre,
      sector: emp.sector || "",
      dias_laborables: laborables.length,
      dias_con_entrada: diasConEntrada,
      dias_justificados: diasJustificados,
      faltas_sin_marca: faltas,
      llegadas_tarde: diasTarde,
      dias_puntuales: diasPuntuales,
      pct_puntualidad: diasConEntrada ? Math.round((100 * diasPuntuales) / diasConEntrada) : null,
      pct_asistencia: Math.round((100 * diasCuentaAsist) / diasLab),
      horas_trabajadas: Math.round((minutosTotales / 60) * 10) / 10,
      minutos_trabajados: minutosTotales,
    });
  }

  const rankingPuntualidad = [...filas]
    .filter((f) => f.dias_con_entrada > 0)
    .sort((a, b) => {
      if (b.pct_puntualidad !== a.pct_puntualidad) return b.pct_puntualidad - a.pct_puntualidad;
      return b.dias_puntuales - a.dias_puntuales;
    });

  const rankingAsistencia = [...filas].sort((a, b) => {
    if (b.pct_asistencia !== a.pct_asistencia) return b.pct_asistencia - a.pct_asistencia;
    return a.faltas_sin_marca - b.faltas_sin_marca;
  });

  const rankingHoras = [...filas].sort((a, b) => b.minutos_trabajados - a.minutos_trabajados);

  return {
    desde: desdeYmd,
    hasta: hastaYmd,
    sector: sector || null,
    dias_laborables_en_periodo: laborables.length,
    tolerancia_minutos: tolerancia,
    filas,
    ranking_puntualidad: rankingPuntualidad.slice(0, 20),
    ranking_asistencia: rankingAsistencia.slice(0, 20),
    ranking_horas: rankingHoras.slice(0, 20),
  };
}

export function rangoMesActual() {
  const now = new Date();
  const ymd = fechaLocal(now);
  const [y, m] = ymd.split("-");
  const desde = `${y}-${m}-01`;
  return { desde, hasta: ymd };
}

export function rangoSemanaActual() {
  const now = new Date();
  const hoy = fechaLocal(now);
  const [y, mo, d] = hoy.split("-").map(Number);
  const utc = new Date(Date.UTC(y, mo - 1, d));
  const dow = utc.getUTCDay();
  const diff = dow === 0 ? 6 : dow - 1;
  const lunes = new Date(Date.UTC(y, mo - 1, d - diff));
  return { desde: lunes.toISOString().slice(0, 10), hasta: hoy };
}
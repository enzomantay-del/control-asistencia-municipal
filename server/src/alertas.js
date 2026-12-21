import { diasAusenciaAprobada, fechaLocalDeIso, fechaLocalHoy } from "./ausencias.js";

const TZ = "America/Argentina/Cordoba";

function esFinDeSemana(fechaYmd) {
  const [y, mo, d] = fechaYmd.split("-").map(Number);
  const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return wd === 0 || wd === 6;
}

function partesHoraLocal(isoOrDate) {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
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

function ayerYmd(hoyYmd) {
  const [y, mo, d] = hoyYmd.split("-").map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d - 1));
  return t.toISOString().slice(0, 10);
}

function horarioEmp(emp, parametros, horariosSector) {
  const h = horariosSector[emp.sector || ""] || {};
  const tolerancia =
    h.tolerancia_minutos != null && h.tolerancia_minutos !== ""
      ? Number(h.tolerancia_minutos)
      : Number(parametros.tolerancia_minutos) || 15;
  return {
    entrada: parseHoraHm(h.entrada || parametros.hora_entrada_default),
    tolerancia,
  };
}

function marcacionesHoy(marcaciones, empleadoId, hoy) {
  return marcaciones.filter(
    (m) => m.empleado_id === empleadoId && fechaLocalDeIso(m.registrado_en) === hoy
  );
}

/**
 * @param {object} data snapshot state
 * @param {{ empleado_ids?: number[] | null, max?: number }} opts
 */
export function generarAlertas(data, opts = {}) {
  const max = opts.max ?? 80;
  const hoy = fechaLocalHoy();
  const feriadosSet = new Set(data.feriados || []);
  const laborableHoy = !esFinDeSemana(hoy) && !feriadosSet.has(hoy);
  const parametros = data.parametros_rrhh || {};
  const horariosSector = data.horarios_sector || {};
  const minAhora = partesHoraLocal(new Date());

  let empleados = (data.empleados || []).filter((e) => e.activo);
  if (opts.empleado_ids?.length) {
    const set = new Set(opts.empleado_ids);
    empleados = empleados.filter((e) => set.has(e.id));
  }

  const alertas = [];
  if (!laborableHoy) {
    return {
      hoy,
      dia_laborable: false,
      alertas: [],
      resumen: { total: 0 },
    };
  }

  const ausenciasHoy = new Map();
  for (const emp of empleados) {
    const dias = diasAusenciaAprobada(data.ausencias || [], emp.id, hoy, hoy);
    if (dias.has(hoy)) ausenciasHoy.set(emp.id, true);
  }

  const ayer = ayerYmd(hoy);
  const laborableAyer = !esFinDeSemana(ayer) && !feriadosSet.has(ayer);

  for (const emp of empleados) {
    if (ausenciasHoy.get(emp.id)) continue;
    const { entrada, tolerancia } = horarioEmp(emp, parametros, horariosSector);
    const limiteTarde = entrada + tolerancia;
    const marHoy = marcacionesHoy(data.marcaciones || [], emp.id, hoy);
    const ent = marHoy.find((m) => m.tipo === "entrada");
    const sal = marHoy.find((m) => m.tipo === "salida");

    if (!ent && minAhora > limiteTarde) {
      alertas.push({
        prioridad: 3,
        tipo: "sin_entrada",
        legajo: emp.legajo,
        nombre: emp.nombre,
        sector: emp.sector || "",
        empleado_id: emp.id,
        mensaje: "Sin entrada hoy (pasó el horario esperado).",
      });
    } else if (ent && partesHoraLocal(ent.registrado_en) > limiteTarde) {
      alertas.push({
        prioridad: 2,
        tipo: "llegada_tarde",
        legajo: emp.legajo,
        nombre: emp.nombre,
        sector: emp.sector || "",
        empleado_id: emp.id,
        mensaje: "Llegada tarde hoy.",
      });
    }

    if (ent && !sal) {
      alertas.push({
        prioridad: 1,
        tipo: "en_turno",
        legajo: emp.legajo,
        nombre: emp.nombre,
        sector: emp.sector || "",
        empleado_id: emp.id,
        mensaje: "Marcó entrada; salida pendiente.",
      });
    }

    if (laborableAyer && !ausenciasHoy.get(emp.id)) {
      const diasAyer = diasAusenciaAprobada(data.ausencias || [], emp.id, ayer, ayer);
      if (!diasAyer.has(ayer)) {
        const marAyer = (data.marcaciones || []).filter(
          (m) => m.empleado_id === emp.id && fechaLocalDeIso(m.registrado_en) === ayer
        );
        const entA = marAyer.find((m) => m.tipo === "entrada");
        const salA = marAyer.find((m) => m.tipo === "salida");
        if (entA && !salA) {
          alertas.push({
            prioridad: 2,
            tipo: "sin_salida_ayer",
            legajo: emp.legajo,
            nombre: emp.nombre,
            sector: emp.sector || "",
            empleado_id: emp.id,
            mensaje: "Ayer marcó entrada y no marcó salida.",
          });
        }
      }
    }
  }

  alertas.sort((a, b) => b.prioridad - a.prioridad);
  return {
    hoy,
    dia_laborable: true,
    alertas: alertas.slice(0, max),
    resumen: {
      total: alertas.length,
      sin_entrada: alertas.filter((a) => a.tipo === "sin_entrada").length,
      tarde: alertas.filter((a) => a.tipo === "llegada_tarde").length,
      en_turno: alertas.filter((a) => a.tipo === "en_turno").length,
    },
  };
}
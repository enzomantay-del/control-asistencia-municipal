import { dentroDeGeocerca } from "./geo.js";

export function lugarIdsDeEmpleado(emp) {
  if (Array.isArray(emp?.lugar_ids) && emp.lugar_ids.length) return emp.lugar_ids.map(Number);
  if (emp?.lugar_id) return [Number(emp.lugar_id)];
  return [];
}

export function resolverLugarPorGps(emp, store, lat, lng, precision) {
  const ids = lugarIdsDeEmpleado(emp);
  if (!ids.length) {
    return { ok: false, msg: "No tenés lugares asignados. Pedí al supervisor que los cargue." };
  }
  const candidatos = [];
  for (const id of ids) {
    const lugar = store.findLugar(id);
    if (!lugar || !lugar.activo) continue;
    const geo = dentroDeGeocerca(lat, lng, lugar.lat, lugar.lng, lugar.radio_metros, precision);
    if (geo.ok) candidatos.push({ lugar, dist: geo.dist });
  }
  if (!candidatos.length) {
    return {
      ok: false,
      msg: "No estás dentro de ninguno de tus lugares de trabajo. Acercate al puesto y reintentá.",
    };
  }
  candidatos.sort((a, b) => a.dist - b.dist);
  return { ok: true, lugar: candidatos[0].lugar, dist: candidatos[0].dist };
}

export function nombresLugaresEmpleado(emp, store) {
  return lugarIdsDeEmpleado(emp)
    .map((id) => store.findLugar(id)?.nombre)
    .filter(Boolean);
}
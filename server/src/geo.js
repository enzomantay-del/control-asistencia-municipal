export function distanciaMetros(lat1, lng1, lat2, lng2) {
  const r = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dphi = ((lat2 - lat1) * Math.PI) / 180;
  const dlmb = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dphi / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dlmb / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

export function dentroDeGeocerca(lat, lng, centroLat, centroLng, radio, precision) {
  const d = distanciaMetros(lat, lng, centroLat, centroLng);
  if (precision != null && precision > Math.max(50, radio * 0.8)) {
    return {
      ok: false,
      dist: d,
      msg: `GPS impreciso (${Math.round(precision)} m). Salí al exterior y volvé a intentar.`,
    };
  }
  if (d > radio) {
    return { ok: false, dist: d, msg: `Estás a ${Math.round(d)} m del puesto (máximo ${radio} m).` };
  }
  return { ok: true, dist: d, msg: null };
}
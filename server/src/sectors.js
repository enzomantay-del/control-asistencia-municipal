export const SECTORES = [
  "Obras Públicas",
  "Obras Privadas",
  "Acción Social",
  "Zoonosis",
  "Turismo",
  "Cultura",
  "Deportes",
  "Oficina de empleo",
  "Tránsito",
  "Agro y medio ambiente",
  "Bromatología",
  "Rentas",
];

export function normalizarSector(value) {
  const s = String(value || "").trim();
  if (!s) return "";
  const found = SECTORES.find((x) => x.toLowerCase() === s.toLowerCase());
  return found || "";
}

export function sectorValido(value) {
  return normalizarSector(value) !== "";
}
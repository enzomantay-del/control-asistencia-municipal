export const DIAS_SEMANA = [
  { v: 1, l: "Lun" },
  { v: 2, l: "Mar" },
  { v: 3, l: "Mié" },
  { v: 4, l: "Ju" },
  { v: 5, l: "Vie" },
  { v: 6, l: "Sáb" },
  { v: 0, l: "Dom" },
];

export function diasSemanaFromCheckboxes(root) {
  const out = [];
  root.querySelectorAll(".jor-dia:checked").forEach((cb) => out.push(Number(cb.value)));
  return out.sort((a, b) => a - b);
}

export function mountDiasCheckboxes(container, selected) {
  const set = new Set(selected?.length ? selected : [1, 2, 3, 4, 5]);
  container.innerHTML = DIAS_SEMANA.map(
    (d) =>
      `<label style="display:inline-flex;align-items:center;gap:0.25rem;margin-right:0.5rem;font-size:0.9rem">
        <input type="checkbox" class="jor-dia" value="${d.v}" ${set.has(d.v) ? "checked" : ""} />${d.l}
      </label>`
  ).join("");
}

export function readJornadaForm(root) {
  const turno = root.querySelector(".jor-turno")?.value || "";
  const entrada = root.querySelector(".jor-entrada")?.value?.trim() || "";
  const salida = root.querySelector(".jor-salida")?.value?.trim() || "";
  const tol = root.querySelector(".jor-tol")?.value;
  return {
    dias_semana: diasSemanaFromCheckboxes(root),
    trabaja_feriados: !!root.querySelector(".jor-feriados")?.checked,
    turno,
    entrada,
    salida,
    tolerancia_minutos: tol === "" || tol == null ? null : Number(tol),
  };
}

export function fillJornadaForm(root, j) {
  if (!j) return;
  mountDiasCheckboxes(root.querySelector(".jor-dias") || root, j.dias_semana);
  const fer = root.querySelector(".jor-feriados");
  if (fer) fer.checked = !!j.trabaja_feriados;
  const turno = root.querySelector(".jor-turno");
  if (turno) turno.value = j.turno || "";
  const ent = root.querySelector(".jor-entrada");
  if (ent) ent.value = j.entrada || "";
  const sal = root.querySelector(".jor-salida");
  if (sal) sal.value = j.salida || "";
  const tol = root.querySelector(".jor-tol");
  if (tol) tol.value = j.tolerancia_minutos ?? "";
}

export function aplicarPreset(root, nombre) {
  const diasBox = root.querySelector(".jor-dias");
  if (!diasBox) return;
  if (nombre === "oficina_lv") {
    mountDiasCheckboxes(diasBox, [1, 2, 3, 4, 5]);
    root.querySelector(".jor-feriados").checked = false;
  } else if (nombre === "finde") {
    mountDiasCheckboxes(diasBox, [0, 6]);
    root.querySelector(".jor-feriados").checked = true;
  } else if (nombre === "todos") {
    mountDiasCheckboxes(diasBox, [0, 1, 2, 3, 4, 5, 6]);
    root.querySelector(".jor-feriados").checked = true;
  }
}
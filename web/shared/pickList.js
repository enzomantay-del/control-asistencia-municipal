/** Listas con casillas en tabla, filtros y scroll (mucho personal / lugares). */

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

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;");
}

function readSelected(root) {
  return [...root.querySelectorAll(".pick-row-cb:checked")].map((c) => Number(c.value));
}

function updateSummary(root, selectedSet) {
  const n = selectedSet ? selectedSet.size : root.querySelectorAll(".pick-row-cb:checked").length;
  const el = root.querySelector(".pick-summary");
  if (el) el.textContent = `${n} seleccionado${n === 1 ? "" : "s"}`;
}

function encargadoPorEmpleado(encargados) {
  const map = new Map();
  for (const enc of encargados) {
    for (const id of enc.empleado_ids || []) {
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(enc.nombre);
    }
  }
  return map;
}

/**
 * @param {string} containerId
 * @param {{ lugares: object[], selected?: number[] }} opts
 */
export function mountLugarPick(containerId, { lugares, selected = [] }) {
  const root = document.getElementById(containerId);
  if (!root) return;
  root.classList.add("pick-panel");
  const selectedSet = new Set(selected.map(Number));
  root._pickSet = selectedSet;
  const items = lugares.filter((l) => l.activo !== false);

  function syncFromDom() {
    root.querySelectorAll(".pick-row-cb").forEach((cb) => {
      const id = Number(cb.value);
      if (cb.checked) selectedSet.add(id);
      else selectedSet.delete(id);
    });
  }

  root.innerHTML = `
    <div class="pick-toolbar">
      <input type="search" class="pick-filter" placeholder="Buscar lugar por nombre…" autocomplete="off" />
      <button type="button" class="secondary pick-btn-all" style="width:auto">Marcar visibles</button>
      <button type="button" class="secondary pick-btn-none" style="width:auto">Desmarcar visibles</button>
    </div>
    <p class="pick-summary sub"></p>
    <div class="pick-scroll">
      <table class="pick-table">
        <thead><tr><th></th><th>Lugar</th></tr></thead>
        <tbody class="pick-tbody"></tbody>
      </table>
    </div>`;

  const tbody = root.querySelector(".pick-tbody");
  const filterEl = root.querySelector(".pick-filter");

  function paint() {
    syncFromDom();
    const q = filterEl.value.trim().toLowerCase();
    const rows = items.filter((l) => !q || l.nombre.toLowerCase().includes(q));
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="2" class="sub">Nada coincide con el filtro.</td></tr>`;
      updateSummary(root, selectedSet);
      return;
    }
    tbody.innerHTML = rows
      .map((l) => {
        const on = selectedSet.has(l.id);
        return `<tr class="pick-row" data-label="${esc(l.nombre.toLowerCase())}">
        <td><input type="checkbox" class="pick-row-cb" value="${l.id}" ${on ? "checked" : ""} aria-label="${esc(l.nombre)}" /></td>
        <td>${esc(l.nombre)}</td></tr>`;
      })
      .join("");
    updateSummary(root, selectedSet);
  }

  filterEl.addEventListener("input", paint);
  root.addEventListener("change", (ev) => {
    if (ev.target.classList.contains("pick-row-cb")) {
      syncFromDom();
      updateSummary(root, selectedSet);
    }
  });
  root.querySelector(".pick-btn-all").onclick = () => {
    tbody.querySelectorAll(".pick-row-cb").forEach((c) => {
      c.checked = true;
      selectedSet.add(Number(c.value));
    });
    updateSummary(root, selectedSet);
  };
  root.querySelector(".pick-btn-none").onclick = () => {
    tbody.querySelectorAll(".pick-row-cb").forEach((c) => {
      c.checked = false;
      selectedSet.delete(Number(c.value));
    });
    updateSummary(root, selectedSet);
  };

  if (!items.length) {
    root.innerHTML = `<p class="sub">Primero guardá al menos un lugar activo.</p>`;
    return;
  }
  paint();
}

/**
 * @param {string} containerId
 * @param {{ empleados: object[], encargados?: object[], selected?: number[], sectorPrefilter?: string }} opts
 */
export function mountEmpleadoPick(containerId, { empleados, encargados = [], selected = [], sectorPrefilter = "" }) {
  const root = document.getElementById(containerId);
  if (!root) return;
  root.classList.add("pick-panel");
  const encMap = encargadoPorEmpleado(encargados);
  const items = empleados.filter((e) => e.activo !== false);
  const selectedSet = new Set(selected.map(Number));
  root._pickSet = selectedSet;

  function syncFromDom() {
    root.querySelectorAll(".pick-row-cb").forEach((cb) => {
      const id = Number(cb.value);
      if (cb.checked) selectedSet.add(id);
      else selectedSet.delete(id);
    });
  }

  const sectorOpts =
    `<option value="">Todos los sectores</option>` +
    SECTORES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
  const encOpts =
    `<option value="">Cualquier encargado</option>` +
    encargados.map((e) => `<option value="${e.id}">${esc(e.nombre)}</option>`).join("");

  root.innerHTML = `
    <div class="pick-toolbar pick-toolbar--grid">
      <input type="search" class="pick-filter" placeholder="Buscar por legajo o nombre…" autocomplete="off" />
      <select class="pick-sector">${sectorOpts}</select>
      <select class="pick-encargado">${encOpts}</select>
      <button type="button" class="secondary pick-btn-all" style="width:auto">Marcar visibles</button>
      <button type="button" class="secondary pick-btn-none" style="width:auto">Desmarcar visibles</button>
    </div>
    <p class="pick-summary sub"></p>
    <div class="pick-scroll">
      <table class="pick-table">
        <thead><tr><th></th><th>Legajo</th><th>Nombre</th><th>Sector</th><th>Encargado</th></tr></thead>
        <tbody class="pick-tbody"></tbody>
      </table>
    </div>`;

  const tbody = root.querySelector(".pick-tbody");
  const filterEl = root.querySelector(".pick-filter");
  const sectorEl = root.querySelector(".pick-sector");
  const encEl = root.querySelector(".pick-encargado");
  if (sectorPrefilter) sectorEl.value = sectorPrefilter;

  function paint() {
    syncFromDom();
    const q = filterEl.value.trim().toLowerCase();
    const sec = sectorEl.value;
    const encId = encEl.value ? Number(encEl.value) : null;

    const rows = items.filter((e) => {
      if (sec && (e.sector || "") !== sec) return false;
      if (encId) {
        const enc = encargados.find((x) => x.id === encId);
        if (!enc?.empleado_ids?.includes(e.id)) return false;
      }
      if (!q) return true;
      const hay = `${e.legajo} ${e.nombre} ${e.sector || ""}`.toLowerCase();
      return hay.includes(q);
    });

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="sub">Nada coincide con el filtro.</td></tr>`;
      updateSummary(root, selectedSet);
      return;
    }

    tbody.innerHTML = rows
      .map((e) => {
        const on = selectedSet.has(e.id);
        const encs = (encMap.get(e.id) || []).join(", ") || "—";
        return `<tr class="pick-row">
        <td><input type="checkbox" class="pick-row-cb" value="${e.id}" ${on ? "checked" : ""} aria-label="${esc(e.legajo)}" /></td>
        <td>${esc(e.legajo)}</td>
        <td>${esc(e.nombre)}</td>
        <td>${esc(e.sector || "—")}</td>
        <td>${esc(encs)}</td></tr>`;
      })
      .join("");
    updateSummary(root, selectedSet);
  }

  [filterEl, sectorEl, encEl].forEach((el) => el.addEventListener("input", paint));
  sectorEl.addEventListener("change", paint);
  encEl.addEventListener("change", paint);
  root.addEventListener("change", (ev) => {
    if (ev.target.classList.contains("pick-row-cb")) {
      syncFromDom();
      updateSummary(root, selectedSet);
    }
  });
  root.querySelector(".pick-btn-all").onclick = () => {
    tbody.querySelectorAll(".pick-row-cb").forEach((c) => {
      c.checked = true;
      selectedSet.add(Number(c.value));
    });
    updateSummary(root, selectedSet);
  };
  root.querySelector(".pick-btn-none").onclick = () => {
    tbody.querySelectorAll(".pick-row-cb").forEach((c) => {
      c.checked = false;
      selectedSet.delete(Number(c.value));
    });
    updateSummary(root, selectedSet);
  };

  if (!items.length) {
    root.innerHTML = `<p class="sub">Primero cargá empleados.</p>`;
    return;
  }

  paint();
}

export function pickSelected(containerId) {
  const root = document.getElementById(containerId);
  if (!root) return [];
  root.querySelectorAll(".pick-row-cb").forEach((cb) => {
    const id = Number(cb.value);
    if (!root._pickSet) return;
    if (cb.checked) root._pickSet.add(id);
    else root._pickSet.delete(id);
  });
  if (root._pickSet) return [...root._pickSet];
  return readSelected(root);
}

export function fillSectorSelect(selectEl, placeholder = "Elegir sector…") {
  if (!selectEl) return;
  selectEl.innerHTML =
    `<option value="">${esc(placeholder)}</option>` +
    SECTORES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
}
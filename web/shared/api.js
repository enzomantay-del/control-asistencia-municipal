export function apiBase() {
  if (typeof window !== "undefined" && window.ASIST_API) return window.ASIST_API.replace(/\/$/, "");
  return window.location.origin;
}

export function supervisorSessionHeader() {
  const t = getToken("admin");
  return t ? { "X-Supervisor-Token": t } : {};
}

export async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...supervisorSessionHeader(),
    ...(options.headers || {}),
  };
  const res = await fetch(`${apiBase()}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let detail = data.detail || data.message || "Error de servidor";
    if (Array.isArray(detail)) detail = detail.map((d) => d.msg || d).join(", ");
    throw new Error(detail);
  }
  return data;
}

export function tokenKey(role) {
  if (role === "admin") return "asist_admin_token";
  if (role === "encargado") return "asist_encargado_token";
  return "asist_emp_token";
}

export function getToken(role) {
  return localStorage.getItem(tokenKey(role));
}

export function setToken(role, t) {
  localStorage.setItem(tokenKey(role), t);
}

export function clearToken(role) {
  localStorage.removeItem(tokenKey(role));
}

export function deviceId() {
  let id = localStorage.getItem("asist_device_id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("asist_device_id", id);
  }
  return id;
}

export function authHeaders(role) {
  const t = getToken(role);
  const h = t ? { Authorization: `Bearer ${t}` } : {};
  if ((role === "emp" || role === "encargado") && typeof window !== "undefined") {
    h["X-Dispositivo-Id"] = deviceId();
  }
  return h;
}
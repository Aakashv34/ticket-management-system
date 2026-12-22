const API_BASE = "/api";
const DASHBOARDS = {
  admin: "/dashboard/admin/",
  agent: "/dashboard/agent/",
  customer: "/dashboard/customer/",
};

function getUser() {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
}

function saveSession(data) {
  localStorage.setItem("access", data.access);
  localStorage.setItem("refresh", data.refresh);
  localStorage.setItem("user", JSON.stringify(data.user));
}

function clearSession() {
  ["access", "refresh", "user"].forEach((k) => localStorage.removeItem(k));
}

function logout() {
  clearSession();
  window.location.href = "/";
}

// Call at the top of each dashboard: only the right role may stay on the page.
function requireRole(role) {
  const user = getUser();
  if (!user || !localStorage.getItem("access")) {
    window.location.href = "/";
    return null;
  }
  if (user.role !== role) {
    window.location.href = DASHBOARDS[user.role] || "/";
    return null;
  }
  return user;
}

function formatError(data, status) {
  if (!data) return `Request failed (${status}).`;
  if (typeof data === "string") return data;
  if (data.detail) return data.detail;
  return Object.entries(data)
    .map(([field, msg]) => `${field}: ${Array.isArray(msg) ? msg.join(" ") : msg}`)
    .join("\n");
}

async function refreshAccessToken() {
  const refresh = localStorage.getItem("refresh");
  if (!refresh) return false;
  const res = await fetch(`${API_BASE}/auth/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
  });
  if (!res.ok) return false;
  const data = await res.json();
  localStorage.setItem("access", data.access);
  return true;
}

async function apiFetch(path, { method = "GET", body = null, auth = true } = {}, retry = true) {
  const headers = { "Content-Type": "application/json" };
  if (auth) headers.Authorization = `Bearer ${localStorage.getItem("access")}`;

  let res;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null,
    });
  } catch {
    throw new Error("Cannot reach the server. Please check your connection.");
  }

  // Expired access token: try once to get a new one, otherwise log out
  if (res.status === 401 && auth && retry) {
    if (await refreshAccessToken()) {
      return apiFetch(path, { method, body, auth }, false);
    }
    logout();
    throw new Error("Session expired. Please log in again.");
  }

  let data = null;
  if (res.status !== 204) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }
  if (!res.ok) throw new Error(formatError(data, res.status));
  return data;
}

// Escape text before putting it inside HTML, to prevent XSS
function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value ?? "";
  return div.innerHTML;
}

function formatDate(iso) {
  return iso ? new Date(iso).toLocaleString() : "-";
}

function badge(text) {
  const label = String(text || "-").replace("_", " ");
  return `<span class="badge ${escapeHtml(text)}">${escapeHtml(label)}</span>`;
}
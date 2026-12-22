const user = requireRole("admin");

function setMessage(el, text, isError = true) {
  el.textContent = text;
  el.className = "message " + (isError ? "error" : "success");
}

const $ = (id) => document.getElementById(id);

/* ============ Tabs ============ */
function showTab(name) {
  $("tickets-section").hidden = name !== "tickets";
  $("users-section").hidden = name !== "users";
  $("tab-tickets").classList.toggle("active", name === "tickets");
  $("tab-users").classList.toggle("active", name === "users");
  if (name === "users") loadUsers();
}
$("tab-tickets").addEventListener("click", () => showTab("tickets"));
$("tab-users").addEventListener("click", () => showTab("users"));

/* ============ Tickets ============ */
let tickets = [];
let agents = [];
let current = null;

async function loadAgents() {
  try {
    agents = await apiFetch("/users/?role=agent");
  } catch (err) {
    setMessage($("ticket-message"), err.message);
  }
}

function agentSelect(t) {
  const options = ['<option value="">-- Unassigned --</option>']
    .concat(
      agents.map(
        (a) =>
          `<option value="${a.id}" ${t.assigned_to === a.id ? "selected" : ""}>${escapeHtml(a.username)}</option>`
      )
    )
    .join("");
  return `<select data-assign="${t.id}">${options}</select>`;
}

async function loadTickets() {
  $("ticket-body").innerHTML = '<tr><td colspan="7" class="center">Loading...</td></tr>';
  $("ticket-message").textContent = "";
  const params = new URLSearchParams();
  [["search", "f-search"], ["status", "f-status"], ["priority", "f-priority"], ["category", "f-category"]]
    .forEach(([key, id]) => {
      const value = $(id).value.trim();
      if (value) params.set(key, value);
    });
  try {
    const qs = params.toString();
    tickets = await apiFetch("/tickets/" + (qs ? "?" + qs : ""));
    renderTickets();
  } catch (err) {
    $("ticket-body").innerHTML = "";
    setMessage($("ticket-message"), err.message);
  }
}

function renderTickets() {
  if (tickets.length === 0) {
    $("ticket-body").innerHTML = '<tr><td colspan="7" class="center">No tickets found.</td></tr>';
    return;
  }
  $("ticket-body").innerHTML = tickets
    .map(
      (t) => `<tr class="${current && current.id === t.id ? "selected" : ""}">
        <td>${t.id}</td>
        <td>${escapeHtml(t.title)}</td>
        <td>${escapeHtml(t.created_by_name)}</td>
        <td>${badge(t.status)}</td>
        <td>${badge(t.priority)}</td>
        <td>${agentSelect(t)}</td>
        <td>
          <button data-action="view" data-id="${t.id}">View</button>
          <button data-action="delete" data-id="${t.id}" class="danger">Delete</button>
        </td>
      </tr>`
    )
    .join("");
}

function replaceTicket(updated) {
  const i = tickets.findIndex((t) => t.id === updated.id);
  if (i >= 0) tickets[i] = updated;
  current = updated;
}

// Create ticket
$("toggle-create").addEventListener("click", () => {
  $("create-form").hidden = !$("create-form").hidden;
});

$("create-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("create-btn");
  btn.disabled = true;
  btn.textContent = "Creating...";
  try {
    await apiFetch("/tickets/", {
      method: "POST",
      body: {
        title: $("c-title").value,
        description: $("c-description").value,
        category: $("c-category").value,
        priority: $("c-priority").value,
      },
    });
    $("create-form").reset();
    $("create-form").hidden = true;
    setMessage($("ticket-message"), "Ticket created.", false);
    await loadTickets();
  } catch (err) {
    setMessage($("ticket-message"), err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Create ticket";
  }
});

// Filters
$("filter-form").addEventListener("submit", (e) => {
  e.preventDefault();
  loadTickets();
});

// Table clicks (view / delete)
$("ticket-body").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const id = Number(btn.dataset.id);

  if (btn.dataset.action === "view") {
    const t = tickets.find((x) => x.id === id);
    if (t) showDetail(t);
  } else if (btn.dataset.action === "delete") {
    if (!confirm(`Delete ticket #${id}? This cannot be undone.`)) return;
    btn.disabled = true;
    try {
      await apiFetch(`/tickets/${id}/`, { method: "DELETE" });
      if (current && current.id === id) {
        current = null;
        $("detail").hidden = true;
      }
      setMessage($("ticket-message"), `Ticket #${id} deleted.`, false);
      await loadTickets();
    } catch (err) {
      setMessage($("ticket-message"), err.message);
      btn.disabled = false;
    }
  }
});

// Assign agent (dropdown in the table)
$("ticket-body").addEventListener("change", async (e) => {
  const select = e.target.closest("select[data-assign]");
  if (!select) return;
  const id = Number(select.dataset.assign);
  select.disabled = true;
  try {
    const updated = select.value
      ? await apiFetch(`/tickets/${id}/assign/`, { method: "POST", body: { agent_id: Number(select.value) } })
      : await apiFetch(`/tickets/${id}/`, { method: "PATCH", body: { assigned_to: null } });
    replaceTicket(updated);
    setMessage(
      $("ticket-message"),
      updated.assigned_to_name
        ? `Ticket #${id} assigned to ${updated.assigned_to_name}.`
        : `Ticket #${id} is now unassigned.`,
      false
    );
  } catch (err) {
    setMessage($("ticket-message"), err.message);
    await loadTickets();
  } finally {
    select.disabled = false;
  }
});

// Detail panel
function renderAI(t) {
  if (!t.ai_analyzed_at) {
    $("ai-content").innerHTML = '<p class="muted">Not analyzed yet. Click "Analyze with AI".</p>';
    return;
  }
  $("ai-content").innerHTML = `
    <p><strong>Summary:</strong> ${escapeHtml(t.ai_summary)}</p>
    <p><strong>Category:</strong> ${badge(t.ai_category)}
       &nbsp; <strong>Priority:</strong> ${badge(t.ai_priority)}</p>
    <p><strong>Suggested response:</strong></p>
    <textarea rows="4" readonly>${escapeHtml(t.ai_suggested_response)}</textarea>
    <p class="muted">Analyzed on ${formatDate(t.ai_analyzed_at)}</p>`;
}

function showDetail(t) {
  current = t;
  $("detail").hidden = false;
  $("detail-message").textContent = "";
  $("detail-heading").textContent = `Ticket #${t.id}`;
  $("detail-meta").textContent =
    `Customer: ${t.created_by_name} | Assigned to: ${t.assigned_to_name || "nobody"} | Created: ${formatDate(t.created_at)} | Updated: ${formatDate(t.updated_at)}`;
  $("d-title").value = t.title;
  $("d-description").value = t.description;
  $("d-category").value = t.category;
  $("d-priority").value = t.priority;
  $("d-status").value = t.status;
  renderAI(t);
  renderTickets();
  $("detail").scrollIntoView({ behavior: "smooth" });
}

$("detail-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("save-btn");
  btn.disabled = true;
  btn.textContent = "Saving...";
  try {
    const updated = await apiFetch(`/tickets/${current.id}/`, {
      method: "PATCH",
      body: {
        title: $("d-title").value,
        description: $("d-description").value,
        category: $("d-category").value,
        priority: $("d-priority").value,
        status: $("d-status").value,
      },
    });
    replaceTicket(updated);
    renderTickets();
    setMessage($("detail-message"), "Ticket updated.", false);
  } catch (err) {
    setMessage($("detail-message"), err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Save changes";
  }
});

$("analyze-btn").addEventListener("click", async () => {
  const btn = $("analyze-btn");
  btn.disabled = true;
  btn.textContent = "Analyzing...";
  $("ai-content").innerHTML = '<p class="muted">Analyzing ticket, please wait...</p>';
  try {
    const updated = await apiFetch(`/tickets/${current.id}/analyze/`, { method: "POST" });
    replaceTicket(updated);
    renderAI(updated);
    const note = updated.ai_provider === "mock" ? " (mock AI response)" : "";
    setMessage($("detail-message"), "Analysis complete" + note + ".", false);
  } catch (err) {
    renderAI(current);
    setMessage($("detail-message"), "AI analysis failed: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Analyze with AI";
  }
});

/* ============ Users ============ */
let users = [];
let editingUserId = null;

async function loadUsers() {
  $("user-body").innerHTML = '<tr><td colspan="6" class="center">Loading...</td></tr>';
  $("user-message").textContent = "";
  try {
    users = await apiFetch("/users/");
    renderUsers();
  } catch (err) {
    $("user-body").innerHTML = "";
    setMessage($("user-message"), err.message);
  }
}

function renderUsers() {
  $("user-body").innerHTML = users
    .map((u) => {
      const isSelf = u.id === user.id;
      return `<tr>
        <td>${u.id}</td>
        <td>${escapeHtml(u.username)}${isSelf ? " (you)" : ""}</td>
        <td>${escapeHtml(u.email)}</td>
        <td>${escapeHtml(u.role)}</td>
        <td>${u.is_active ? "Yes" : "No"}</td>
        <td>
          <button data-action="edit" data-id="${u.id}">Edit</button>
          ${isSelf ? "" : `<button data-action="delete" data-id="${u.id}" class="danger">Delete</button>`}
        </td>
      </tr>`;
    })
    .join("");
}

function resetUserForm() {
  editingUserId = null;
  $("user-form").reset();
  $("u-active").checked = true;
  $("u-username").disabled = false;
  $("user-form-title").textContent = "Create user";
  $("user-save-btn").textContent = "Create user";
  $("user-cancel-btn").hidden = true;
}

$("user-cancel-btn").addEventListener("click", () => {
  resetUserForm();
  $("user-form-message").textContent = "";
});

$("user-body").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const u = users.find((x) => x.id === id);
  if (!u) return;

  if (btn.dataset.action === "edit") {
    editingUserId = id;
    $("u-username").value = u.username;
    $("u-username").disabled = true;
    $("u-email").value = u.email;
    $("u-password").value = "";
    $("u-role").value = u.role;
    $("u-active").checked = u.is_active;
    $("user-form-title").textContent = `Edit user: ${u.username} (leave password empty to keep it)`;
    $("user-save-btn").textContent = "Save changes";
    $("user-cancel-btn").hidden = false;
    $("user-form-message").textContent = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  } else if (btn.dataset.action === "delete") {
    if (!confirm(`Delete user "${u.username}"? Their tickets will also be deleted.`)) return;
    btn.disabled = true;
    try {
      await apiFetch(`/users/${id}/`, { method: "DELETE" });
      setMessage($("user-message"), `User ${u.username} deleted.`, false);
      await loadUsers();
      await loadAgents();
    } catch (err) {
      setMessage($("user-message"), err.message);
      btn.disabled = false;
    }
  }
});

$("user-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("user-save-btn");
  const label = editingUserId ? "Save changes" : "Create user";
  btn.disabled = true;
  btn.textContent = "Saving...";
  $("user-form-message").textContent = "";

  const body = {
    email: $("u-email").value.trim(),
    role: $("u-role").value,
    is_active: $("u-active").checked,
  };
  if ($("u-password").value) body.password = $("u-password").value;

  try {
    if (editingUserId) {
      await apiFetch(`/users/${editingUserId}/`, { method: "PATCH", body });
      setMessage($("user-form-message"), "User updated.", false);
    } else {
      body.username = $("u-username").value.trim();
      await apiFetch("/users/", { method: "POST", body });
      setMessage($("user-form-message"), "User created.", false);
    }
    resetUserForm();
    await loadUsers();
    await loadAgents();
    await loadTickets();
  } catch (err) {
    setMessage($("user-form-message"), err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = label === "Save changes" && !editingUserId ? "Create user" : label;
  }
});

/* ============ Start ============ */
if (user) {
  $("who").textContent = user.username;
  loadAgents().then(loadTickets);
}
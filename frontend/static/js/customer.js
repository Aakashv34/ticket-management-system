const user = requireRole("customer");

const form = document.getElementById("ticket-form");
const formTitle = document.getElementById("form-title");
const titleInput = document.getElementById("title");
const descInput = document.getElementById("description");
const saveBtn = document.getElementById("save-btn");
const cancelBtn = document.getElementById("cancel-btn");
const formMessage = document.getElementById("form-message");
const listMessage = document.getElementById("list-message");
const tbody = document.getElementById("ticket-body");
const statusFilter = document.getElementById("status-filter");

let tickets = [];
let editingId = null;

function setMessage(el, text, isError = true) {
  el.textContent = text;
  el.className = "message " + (isError ? "error" : "success");
}

async function loadTickets() {
  tbody.innerHTML = '<tr><td colspan="7" class="center">Loading...</td></tr>';
  listMessage.textContent = "";
  const status = statusFilter.value;
  try {
    tickets = await apiFetch("/tickets/" + (status ? `?status=${status}` : ""));
    renderTickets();
  } catch (err) {
    tbody.innerHTML = "";
    setMessage(listMessage, err.message);
  }
}

function renderTickets() {
  if (tickets.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="center">No tickets found.</td></tr>';
    return;
  }
  tbody.innerHTML = tickets
    .map((t) => {
      const actions =
        t.status === "open"
          ? `<button data-action="edit" data-id="${t.id}">Edit</button>
             <button data-action="delete" data-id="${t.id}" class="danger">Delete</button>`
          : '<span class="locked">Locked (being handled)</span>';
      return `<tr>
        <td>${t.id}</td>
        <td><strong>${escapeHtml(t.title)}</strong><br>${escapeHtml(t.description)}</td>
        <td>${badge(t.status)}</td>
        <td>${badge(t.priority)}</td>
        <td>${escapeHtml(t.category)}</td>
        <td>${formatDate(t.created_at)}</td>
        <td>${actions}</td>
      </tr>`;
    })
    .join("");
}

function startEdit(id) {
  const ticket = tickets.find((t) => t.id === id);
  if (!ticket) return;
  editingId = id;
  titleInput.value = ticket.title;
  descInput.value = ticket.description;
  formTitle.textContent = `Edit ticket #${id}`;
  saveBtn.textContent = "Save changes";
  cancelBtn.hidden = false;
  formMessage.textContent = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetForm() {
  editingId = null;
  form.reset();
  formTitle.textContent = "Create a new ticket";
  saveBtn.textContent = "Submit ticket";
  cancelBtn.hidden = true;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";
  formMessage.textContent = "";
  const body = { title: titleInput.value, description: descInput.value };
  try {
    if (editingId) {
      await apiFetch(`/tickets/${editingId}/`, { method: "PATCH", body });
      setMessage(formMessage, "Ticket updated.", false);
    } else {
      await apiFetch("/tickets/", { method: "POST", body });
      setMessage(formMessage, "Ticket created.", false);
    }
    resetForm();
    await loadTickets();
  } catch (err) {
    setMessage(formMessage, err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = editingId ? "Save changes" : "Submit ticket";
  }
});

cancelBtn.addEventListener("click", () => {
  resetForm();
  formMessage.textContent = "";
});

tbody.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const id = Number(btn.dataset.id);
  if (btn.dataset.action === "edit") {
    startEdit(id);
  } else if (btn.dataset.action === "delete") {
    if (!confirm(`Delete ticket #${id}? This cannot be undone.`)) return;
    btn.disabled = true;
    try {
      await apiFetch(`/tickets/${id}/`, { method: "DELETE" });
      setMessage(listMessage, `Ticket #${id} deleted.`, false);
      if (editingId === id) resetForm();
      await loadTickets();
    } catch (err) {
      setMessage(listMessage, err.message);
      btn.disabled = false;
    }
  }
});

statusFilter.addEventListener("change", loadTickets);

if (user) {
  document.getElementById("who").textContent = user.username;
  loadTickets();
}
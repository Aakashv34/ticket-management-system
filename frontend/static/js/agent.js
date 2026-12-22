const user = requireRole("agent");

const tbody = document.getElementById("ticket-body");
const statusFilter = document.getElementById("status-filter");
const listMessage = document.getElementById("list-message");
const detail = document.getElementById("detail");
const detailForm = document.getElementById("detail-form");
const detailMessage = document.getElementById("detail-message");
const saveBtn = document.getElementById("save-btn");
const analyzeBtn = document.getElementById("analyze-btn");
const aiContent = document.getElementById("ai-content");

let tickets = [];
let current = null;

function setMessage(el, text, isError = true) {
  el.textContent = text;
  el.className = "message " + (isError ? "error" : "success");
}

function replaceTicket(updated) {
  const i = tickets.findIndex((t) => t.id === updated.id);
  if (i >= 0) tickets[i] = updated;
  current = updated;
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
    tbody.innerHTML = '<tr><td colspan="7" class="center">No tickets assigned to you.</td></tr>';
    return;
  }
  tbody.innerHTML = tickets
    .map(
      (t) => `<tr class="${current && current.id === t.id ? "selected" : ""}">
        <td>${t.id}</td>
        <td>${escapeHtml(t.title)}</td>
        <td>${escapeHtml(t.created_by_name)}</td>
        <td>${badge(t.status)}</td>
        <td>${badge(t.priority)}</td>
        <td>${escapeHtml(t.category)}</td>
        <td><button data-id="${t.id}">View</button></td>
      </tr>`
    )
    .join("");
}

function renderAI(t) {
  if (!t.ai_analyzed_at) {
    aiContent.innerHTML = '<p class="muted">Not analyzed yet. Click "Analyze with AI".</p>';
    return;
  }
  aiContent.innerHTML = `
    <p><strong>Summary:</strong> ${escapeHtml(t.ai_summary)}</p>
    <p><strong>Category:</strong> ${badge(t.ai_category)}
       &nbsp; <strong>Priority:</strong> ${badge(t.ai_priority)}</p>
    <p><strong>Suggested response:</strong></p>
    <textarea id="ai-response" rows="4" readonly>${escapeHtml(t.ai_suggested_response)}</textarea>
    <div class="row" style="margin-top:8px;">
      <button type="button" id="copy-btn" class="secondary">Copy response</button>
      <button type="button" id="apply-btn">Apply AI category and priority</button>
    </div>
    <p class="muted">Analyzed on ${formatDate(t.ai_analyzed_at)}</p>`;
}

function showDetail(t) {
  current = t;
  detail.hidden = false;
  detailMessage.textContent = "";
  document.getElementById("detail-heading").textContent = `Ticket #${t.id}`;
  document.getElementById("detail-meta").textContent =
    `Customer: ${t.created_by_name} | Created: ${formatDate(t.created_at)} | Updated: ${formatDate(t.updated_at)}`;
  document.getElementById("d-title").value = t.title;
  document.getElementById("d-description").value = t.description;
  document.getElementById("d-category").value = t.category;
  document.getElementById("d-priority").value = t.priority;
  document.getElementById("d-status").value = t.status;
  renderAI(t);
  renderTickets();
  detail.scrollIntoView({ behavior: "smooth" });
}

tbody.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-id]");
  if (!btn) return;
  const ticket = tickets.find((t) => t.id === Number(btn.dataset.id));
  if (ticket) showDetail(ticket);
});

detailForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";
  detailMessage.textContent = "";
  try {
    const updated = await apiFetch(`/tickets/${current.id}/`, {
      method: "PATCH",
      body: {
        title: document.getElementById("d-title").value,
        description: document.getElementById("d-description").value,
        category: document.getElementById("d-category").value,
        priority: document.getElementById("d-priority").value,
        status: document.getElementById("d-status").value,
      },
    });
    replaceTicket(updated);
    renderTickets();
    setMessage(detailMessage, "Ticket updated.", false);
  } catch (err) {
    setMessage(detailMessage, err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save changes";
  }
});

analyzeBtn.addEventListener("click", async () => {
  analyzeBtn.disabled = true;
  analyzeBtn.textContent = "Analyzing...";
  detailMessage.textContent = "";
  aiContent.innerHTML = '<p class="muted">Analyzing ticket, please wait...</p>';
  try {
    const updated = await apiFetch(`/tickets/${current.id}/analyze/`, { method: "POST" });
    replaceTicket(updated);
    renderAI(updated);
    const note = updated.ai_provider === "mock" ? " (mock AI response)" : "";
    setMessage(detailMessage, "Analysis complete" + note + ".", false);
  } catch (err) {
    renderAI(current);
    setMessage(detailMessage, "AI analysis failed: " + err.message);
  } finally {
    analyzeBtn.disabled = false;
    analyzeBtn.textContent = "Analyze with AI";
  }
});

// Buttons inside the AI box are created dynamically, so we listen on the container
aiContent.addEventListener("click", async (e) => {
  if (e.target.id === "copy-btn") {
    try {
      await navigator.clipboard.writeText(document.getElementById("ai-response").value);
      setMessage(detailMessage, "Response copied.", false);
    } catch {
      setMessage(detailMessage, "Could not copy. Select the text and copy it manually.");
    }
  }
  if (e.target.id === "apply-btn") {
    e.target.disabled = true;
    try {
      const updated = await apiFetch(`/tickets/${current.id}/`, {
        method: "PATCH",
        body: { category: current.ai_category, priority: current.ai_priority },
      });
      replaceTicket(updated);
      document.getElementById("d-category").value = updated.category;
      document.getElementById("d-priority").value = updated.priority;
      renderTickets();
      renderAI(updated);
      setMessage(detailMessage, "AI category and priority applied.", false);
    } catch (err) {
      setMessage(detailMessage, err.message);
      e.target.disabled = false;
    }
  }
});

statusFilter.addEventListener("change", loadTickets);

if (user) {
  document.getElementById("who").textContent = user.username;
  loadTickets();
}
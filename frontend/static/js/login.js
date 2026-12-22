const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const messageEl = document.getElementById("message");

// Already logged in? Go straight to the right dashboard.
const existing = getUser();
if (existing && localStorage.getItem("access")) {
  window.location.href = DASHBOARDS[existing.role] || "/";
}

function showMessage(text, isError = true) {
  messageEl.textContent = text; // textContent (not innerHTML) so text can't inject HTML
  messageEl.className = "message " + (isError ? "error" : "success");
}

function toggleForms(showRegister) {
  loginForm.hidden = showRegister;
  registerForm.hidden = !showRegister;
  messageEl.textContent = "";
}

document.getElementById("show-register").addEventListener("click", (e) => {
  e.preventDefault();
  toggleForms(true);
});
document.getElementById("show-login").addEventListener("click", (e) => {
  e.preventDefault();
  toggleForms(false);
});

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("login-btn");
  btn.disabled = true;
  btn.textContent = "Logging in...";
  messageEl.textContent = "";
  try {
    const data = await apiFetch("/auth/login/", {
      method: "POST",
      auth: false,
      body: {
        username: document.getElementById("login-username").value.trim(),
        password: document.getElementById("login-password").value,
      },
    });
    saveSession(data);
    window.location.href = DASHBOARDS[data.user.role] || "/";
  } catch (err) {
    showMessage(err.message);
    btn.disabled = false;
    btn.textContent = "Login";
  }
});

registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("register-btn");
  btn.disabled = true;
  btn.textContent = "Registering...";
  messageEl.textContent = "";
  try {
    await apiFetch("/auth/register/", {
      method: "POST",
      auth: false,
      body: {
        username: document.getElementById("reg-username").value.trim(),
        email: document.getElementById("reg-email").value.trim(),
        password: document.getElementById("reg-password").value,
      },
    });
    toggleForms(false);
    showMessage("Account created. You can log in now.", false);
  } catch (err) {
    showMessage(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Register";
  }
});
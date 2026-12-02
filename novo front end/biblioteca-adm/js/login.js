const adminApi = `${window.location.origin}/auth`;

async function submitAuthForm(form, path, messageElement, successMessage, extraData = {}) {
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  messageElement.textContent = "";
  messageElement.classList.remove("is-error");

  try {
    const response = await fetch(`${adminApi}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), ...extraData }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Falha ao enviar (HTTP ${response.status}).`);
    messageElement.textContent = result.message || successMessage;
    return true;
  } catch (error) {
    messageElement.textContent = error.message || "Não foi possível concluir a solicitação.";
    messageElement.classList.add("is-error");
    return false;
  } finally {
    submitButton.disabled = false;
  }
}

function showScreen(screenId) {
  for (const screen of document.querySelectorAll(".card")) {
    screen.hidden = screen.id !== screenId;
  }
}

document.querySelectorAll("[data-screen]").forEach((button) => {
  button.addEventListener("click", () => showScreen(button.dataset.screen));
});

const resetToken = new URLSearchParams(window.location.search).get("token");
if (resetToken) showScreen("redefinir");

const loginForm = document.getElementById("form-login");
loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const success = await submitAuthForm(
    loginForm,
    "/login",
    document.getElementById("mensagem-login"),
    "Login realizado com sucesso.",
  );
  if (success) window.location.assign("/biblioteca-adm/home.html");
});

const recoveryForm = document.getElementById("form-recuperar");
recoveryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await submitAuthForm(
    recoveryForm,
    "/forgot-password",
    document.getElementById("mensagem-recuperar"),
    "Se o e-mail estiver cadastrado, você receberá um link de redefinição.",
  );
});

const resetForm = document.getElementById("form-redefinir");
resetForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = document.getElementById("mensagem-redefinir");
  const password = resetForm.elements.password.value;
  if (password !== resetForm.elements.confirmation.value) {
    message.textContent = "As senhas não coincidem.";
    message.classList.add("is-error");
    return;
  }
  if (!resetToken) {
    message.textContent = "Abra o link recebido por e-mail para redefinir sua senha.";
    message.classList.add("is-error");
    return;
  }

  const success = await submitAuthForm(
    resetForm,
    "/reset-password",
    message,
    "Senha redefinida.",
    { token: resetToken },
  );
  if (success) {
    resetForm.reset();
    showScreen("login");
  }
});

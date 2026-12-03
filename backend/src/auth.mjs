import { createHash, randomBytes } from "node:crypto";
import express from "express";
import nodemailer from "nodemailer";
import db from "./database.js";
import { hashPassword, verifyPassword } from "./auth-crypto.mjs";

const router = express.Router();
const SESSION_COOKIE = "eehc_admin_session";
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;
const RESET_DURATION_MS = 30 * 60 * 1000;
const loginAttempts = new Map();
const recoveryAttempts = new Map();
const registerAttempts = new Map();

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function readCookie(request, name) {
  const cookies = request.headers.cookie?.split(";") ?? [];
  const cookie = cookies.find((part) => part.trim().startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.trim().slice(name.length + 1)) : null;
}

function getAdminSession(request) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;

  const session = db.prepare(`
    SELECT admin_account.email
    FROM admin_session
    JOIN admin_account ON admin_account.id = admin_session.account_id
    WHERE admin_session.token_hash = ? AND admin_session.expires_at > ?
  `).get(hashToken(token), new Date().toISOString());

  if (session) request.adminEmail = session.email;
  return session ?? null;
}

function setSessionCookie(response, token, maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`,
  );
}

function clearSessionCookie(response) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`,
  );
}

function createRateLimit(store, limit, windowMs) {
  return (request, response, next) => {
    const now = Date.now();
    const key = request.ip;
    let entry = store.get(key);

    if (!entry || entry.expiresAt <= now) {
      entry = { count: 0, expiresAt: now + windowMs };
      store.set(key, entry);
    }

    if (store.size > 10000) {
      for (const [storedKey, storedEntry] of store) {
        if (storedEntry.expiresAt <= now) store.delete(storedKey);
      }
    }

    entry.count += 1;
    if (entry.count > limit) {
      response.setHeader("Retry-After", Math.ceil((entry.expiresAt - now) / 1000));
      return response.status(429).json({ error: "Muitas tentativas. Aguarde antes de tentar novamente." });
    }
    return next();
  };
}

const limitLogin = createRateLimit(loginAttempts, 10, 15 * 60 * 1000);
const limitRecovery = createRateLimit(recoveryAttempts, 5, 15 * 60 * 1000);
const limitRegister = createRateLimit(registerAttempts, 10, 15 * 60 * 1000);

export function requireAdmin(request, response, next) {
  if (getAdminSession(request)) return next();
  return response.status(401).json({ error: "É necessário entrar como administrador." });
}

export function requireAdminForWrites(request, response, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return next();
  return requireAdmin(request, response, next);
}

export function requireAdminForIndications(request, response, next) {
  if (request.method === "POST") return next();
  return requireAdmin(request, response, next);
}

export function adminPageGuard(request, response, next) {
  const pathname = request.path;
  if (!pathname.startsWith("/biblioteca-adm")) return next();

  const publicPages = new Set([
    "/biblioteca-adm",
    "/biblioteca-adm/",
    "/biblioteca-adm/index.html",
    "/biblioteca-adm/login.html",
    "/biblioteca-adm/css/login.css",
    "/biblioteca-adm/js/login.js",
  ]);
  const session = getAdminSession(request);

  if (publicPages.has(pathname)) {
    if (session && (pathname.endsWith("login.html") || pathname === "/biblioteca-adm/")) {
      return response.redirect("/biblioteca-adm/home.html");
    }
    return next();
  }

  if (!session) return response.redirect("/biblioteca-adm/login.html");
  return next();
}

// Cria uma conta de administrador. Rota aberta (sem login), a pedido do projeto.
router.post("/register", limitRegister, async (request, response) => {
  const { email, password } = request.body ?? {};
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
    return response.status(400).json({ error: "Informe um e-mail válido." });
  }
  if (typeof password !== "string" || password.length < 5 || password.length > 128) {
    return response.status(400).json({ error: "A senha deve ter entre 5 e 128 caracteres." });
  }

  try {
    const passwordHash = await hashPassword(password);
    db.prepare("INSERT INTO admin_account (email, password_hash) VALUES (?, ?)").run(normalizedEmail, passwordHash);
    return response.status(201).json({ message: "Conta criada com sucesso." });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return response.status(409).json({ error: "Já existe uma conta com este e-mail." });
    }
    console.error("Erro ao criar conta:", error);
    return response.status(500).json({ error: "Não foi possível criar a conta." });
  }
});

router.post("/login", limitLogin, async (request, response) => {
  const { email, password } = request.body ?? {};
  if (typeof email !== "string" || typeof password !== "string") {
    return response.status(400).json({ error: "Informe o e-mail e a senha." });
  }

  try {
    const account = db.prepare(
      "SELECT id, password_hash FROM admin_account WHERE email = ?",
    ).get(email.trim().toLowerCase());

    const validPassword = account && await verifyPassword(password, account.password_hash);
    if (!validPassword) {
      return response.status(401).json({ error: "E-mail ou senha incorretos." });
    }

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();
    db.prepare("DELETE FROM admin_session WHERE expires_at <= ?").run(new Date().toISOString());
    db.prepare("INSERT INTO admin_session (token_hash, account_id, expires_at) VALUES (?, ?, ?)").run(hashToken(token), account.id, expiresAt);
    setSessionCookie(response, token, SESSION_DURATION_MS / 1000);
    return response.status(200).json({ message: "Login realizado com sucesso." });
  } catch (error) {
    console.error("Erro ao autenticar administrador:", error);
    return response.status(500).json({ error: "Não foi possível entrar. Tente novamente." });
  }
});

router.post("/logout", requireAdmin, (request, response) => {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) db.prepare("DELETE FROM admin_session WHERE token_hash = ?").run(hashToken(token));
  clearSessionCookie(response);
  return response.status(200).json({ message: "Sessão encerrada." });
});

router.post("/forgot-password", limitRecovery, async (request, response) => {
  const email = typeof request.body?.email === "string"
    ? request.body.email.trim().toLowerCase()
    : "";
  if (!email || email.length > 254) {
    return response.status(400).json({ error: "Informe um e-mail válido." });
  }

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) {
    return response.status(503).json({ error: "A recuperação por e-mail não está configurada no servidor." });
  }

  try {
    const account = db.prepare("SELECT id, email FROM admin_account WHERE email = ?").get(email);
    if (account) {
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + RESET_DURATION_MS).toISOString();
      db.prepare("DELETE FROM password_reset WHERE account_id = ?").run(account.id);
      db.prepare("INSERT INTO password_reset (token_hash, account_id, expires_at) VALUES (?, ?, ?)").run(hashToken(token), account.id, expiresAt);

      const baseUrl = (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
      const resetUrl = `${baseUrl}/biblioteca-adm/login.html?token=${encodeURIComponent(token)}`;
      const transport = nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: process.env.SMTP_SECURE === "true",
        auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
      });

      try {
        await transport.sendMail({
          from: SMTP_FROM,
          to: account.email,
          subject: "Redefinição da senha da Biblioteca Digital",
          text: `Use este link para redefinir sua senha (válido por 30 minutos):\n\n${resetUrl}`,
          html: `<p>Use o link abaixo para redefinir sua senha. Ele expira em 30 minutos.</p><p><a href="${resetUrl}">Redefinir senha</a></p>`,
        });
      } catch (error) {
        db.prepare("DELETE FROM password_reset WHERE token_hash = ?").run(hashToken(token));
        console.error("Erro ao enviar e-mail de redefinição:", error);
        return response.status(503).json({ error: "Não foi possível enviar o e-mail de redefinição. Verifique a configuração SMTP." });
      }
    }

    return response.status(200).json({
      message: "Se o e-mail estiver cadastrado, você receberá um link de redefinição.",
    });
  } catch (error) {
    console.error("Erro ao solicitar redefinição de senha:", error);
    return response.status(500).json({ error: "Não foi possível solicitar a redefinição." });
  }
});

router.post("/reset-password", async (request, response) => {
  const { token, password } = request.body ?? {};
  if (
    typeof token !== "string" ||
    typeof password !== "string" ||
    password.length < 5 ||
    password.length > 128
  ) {
    return response.status(400).json({ error: "A senha deve ter entre 5 e 128 caracteres." });
  }

  try {
    const tokenHash = hashToken(token);
    const resetRequest = db.prepare(
      "SELECT account_id FROM password_reset WHERE token_hash = ? AND expires_at > ?",
    ).get(tokenHash, new Date().toISOString());
    if (!resetRequest) {
      return response.status(400).json({ error: "Este link expirou ou já foi utilizado. Solicite outro." });
    }

    const passwordHash = await hashPassword(password);
    const updatePassword = db.transaction(() => {
      db.prepare("UPDATE admin_account SET password_hash = ? WHERE id = ?").run(passwordHash, resetRequest.account_id);
      db.prepare("DELETE FROM password_reset WHERE account_id = ?").run(resetRequest.account_id);
      db.prepare("DELETE FROM admin_session WHERE account_id = ?").run(resetRequest.account_id);
    });
    updatePassword();
    clearSessionCookie(response);
    return response.status(200).json({ message: "Senha redefinida. Entre com sua nova senha." });
  } catch (error) {
    console.error("Erro ao redefinir senha:", error);
    return response.status(500).json({ error: "Não foi possível redefinir a senha." });
  }
});

export default router;

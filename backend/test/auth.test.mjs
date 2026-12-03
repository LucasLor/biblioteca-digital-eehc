import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { createServer } from "node:http";

const temporaryDirectory = mkdtempSync(path.join(tmpdir(), "biblioteca-auth-"));
process.env.BIBLIOTECA_DB_PATH = path.join(temporaryDirectory, "test.db");

const [
  { default: db },
  { default: authRouter, adminPageGuard, requireAdmin, requireAdminForWrites, requireAdminForIndications },
  { hashPassword },
] = await Promise.all([
  import("../src/database.js"),
  import("../src/auth.mjs"),
  import("../src/auth-crypto.mjs"),
]);

const app = express();
app.use(express.json());
app.use("/auth", authRouter);
app.use(adminPageGuard);
app.get("/protected", requireAdmin, (request, response) => {
  response.json({ email: request.adminEmail });
});
app.post("/book-write", requireAdminForWrites, (request, response) => response.sendStatus(204));
app.get("/indications", requireAdminForIndications, (request, response) => response.sendStatus(200));
app.post("/suggestion", requireAdminForIndications, (request, response) => response.sendStatus(201));
app.get("/biblioteca-adm/login.html", (request, response) => response.sendStatus(200));
app.get("/biblioteca-adm/home.html", (request, response) => response.sendStatus(200));

const server = createServer(app);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const password = "uma-senha-segura-123";
const passwordHash = await hashPassword(password);
const { lastInsertRowid: accountId } = db.prepare(
  "INSERT INTO admin_account (email, password_hash) VALUES (?, ?)",
).run("admin@example.com", passwordHash);

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  db.close();
  rmSync(temporaryDirectory, { recursive: true, force: true });
});

test("login rejeita credenciais inválidas e protege endpoints administrativos", async () => {
  const protectedPage = await fetch(`${baseUrl}/biblioteca-adm/home.html`, { redirect: "manual" });
  assert.equal(protectedPage.status, 302);
  assert.equal(protectedPage.headers.get("location"), "/biblioteca-adm/login.html");
  assert.equal((await fetch(`${baseUrl}/biblioteca-adm/login.html`)).status, 200);

  const unauthenticated = await fetch(`${baseUrl}/protected`);
  assert.equal(unauthenticated.status, 401);
  assert.equal((await fetch(`${baseUrl}/book-write`, { method: "POST" })).status, 401);
  assert.equal((await fetch(`${baseUrl}/indications`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/suggestion`, { method: "POST" })).status, 201);

  const invalidLogin = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.com", password: "senha-incorreta" }),
  });
  assert.equal(invalidLogin.status, 401);

  const login = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.com", password }),
  });
  assert.equal(login.status, 200);
  const sessionCookie = login.headers.get("set-cookie").split(";")[0];

  const authenticated = await fetch(`${baseUrl}/protected`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(authenticated.status, 200);
  assert.deepEqual(await authenticated.json(), { email: "admin@example.com" });
  assert.equal((await fetch(`${baseUrl}/book-write`, {
    method: "POST",
    headers: { Cookie: sessionCookie },
  })).status, 204);

  const logout = await fetch(`${baseUrl}/auth/logout`, {
    method: "POST",
    headers: { Cookie: sessionCookie },
  });
  assert.equal(logout.status, 200);

  const afterLogout = await fetch(`${baseUrl}/protected`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(afterLogout.status, 401);

  const resetToken = "test-password-reset-token";
  const tokenHash = createHash("sha256").update(resetToken).digest("hex");
  db.prepare("INSERT INTO password_reset (token_hash, account_id, expires_at) VALUES (?, ?, ?)").run(
    tokenHash,
    accountId,
    new Date(Date.now() + 60_000).toISOString(),
  );
  const shortPasswordReset = await fetch(`${baseUrl}/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: resetToken, password: "1234" }),
  });
  assert.equal(shortPasswordReset.status, 400);

  const newPassword = "uma-nova-senha-segura-123";
  const reset = await fetch(`${baseUrl}/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: resetToken, password: newPassword }),
  });
  assert.equal(reset.status, 200);

  const oldPasswordLogin = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.com", password }),
  });
  assert.equal(oldPasswordLogin.status, 401);

  const newPasswordLogin = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.com", password: newPassword }),
  });
  assert.equal(newPasswordLogin.status, 200);
});

test("register cria contas, valida os dados e permite login com a conta nova", async () => {
  const post = (path, body) => fetch(`${baseUrl}/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  assert.equal((await post("register", { email: "invalido", password: "12345" })).status, 400);
  assert.equal((await post("register", { email: "novo@example.com", password: "1234" })).status, 400);

  const created = await post("register", { email: " Novo@Example.com ", password: "senha-do-novo" });
  assert.equal(created.status, 201);
  assert.equal((await post("register", { email: "novo@example.com", password: "outra-senha" })).status, 409);

  const login = await post("login", { email: "novo@example.com", password: "senha-do-novo" });
  assert.equal(login.status, 200);
  const sessionCookie = login.headers.get("set-cookie").split(";")[0];
  const me = await fetch(`${baseUrl}/protected`, { headers: { Cookie: sessionCookie } });
  assert.deepEqual(await me.json(), { email: "novo@example.com" });

  assert.equal((await post("login", { email: "novo@example.com", password: "errada" })).status, 401);
  assert.equal((await post("login", { email: "naoexiste@example.com", password: "senha-do-novo" })).status, 401);
});

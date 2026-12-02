import { createInterface } from "node:readline/promises";
import db from "../src/database.js";
import { hashPassword } from "../src/auth-crypto.mjs";

function promptHidden(label) {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    throw new Error("Execute este comando em um terminal interativo para informar a senha com segurança.");
  }

  return new Promise((resolve, reject) => {
    let value = "";
    process.stdout.write(label);
    input.setRawMode(true);
    input.setEncoding("utf8");
    input.resume();

    const finish = (error) => {
      input.removeListener("data", onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === "\u0003") return finish(new Error("Operação cancelada."));
        if (character === "\r" || character === "\n") return finish();
        if (character === "\u007f" || character === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
        } else {
          value += character;
          process.stdout.write("*");
        }
      }
    };

    input.on("data", onData);
  });
}

async function main() {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  let email;
  try {
    email = (await prompt.question("E-mail da conta administrativa: ")).trim().toLowerCase();
  } finally {
    prompt.close();
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("Informe um endereço de e-mail válido.");
  }

  const password = await promptHidden("Nova senha (mínimo 5 caracteres): ");
  if (password.length < 5 || password.length > 128) {
    throw new Error("A senha deve ter entre 5 e 128 caracteres.");
  }
  const confirmation = await promptHidden("Confirme a senha: ");
  if (password !== confirmation) throw new Error("As senhas não coincidem.");

  const passwordHash = await hashPassword(password);
  const saveAccount = db.transaction(() => {
    const { id } = db.prepare(`
      INSERT INTO admin_account (email, password_hash)
      VALUES (?, ?)
      ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash
      RETURNING id
    `).get(email, passwordHash);
    db.prepare("DELETE FROM admin_session WHERE account_id = ?").run(id);
    db.prepare("DELETE FROM password_reset WHERE account_id = ?").run(id);
  });
  saveAccount();
  console.log("Conta administrativa configurada. As sessões anteriores dessa conta foram encerradas.");
}

main()
  .catch((error) => {
    console.error(`Não foi possível configurar a conta: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => db.close());

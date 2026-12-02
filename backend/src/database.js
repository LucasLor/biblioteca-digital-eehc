// Conexão com o banco de dados (SQLite).
// O arquivo "biblioteca.db" é criado sozinho na pasta backend, se ainda não existir.

import Database from "better-sqlite3";
import path from "node:path";

const caminhoDoBanco = path.resolve(
  process.env.BIBLIOTECA_DB_PATH || path.join(import.meta.dirname, "..", "biblioteca.db"),
);
const db = new Database(caminhoDoBanco);

// Cria as tabelas, se ainda não existirem

db.exec(`
  CREATE TABLE IF NOT EXISTS livros (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    titulo TEXT NOT NULL,
    autor TEXT NOT NULL,
    descricao TEXT,
    imagem TEXT NOT NULL,
    paginas TEXT NOT NULL,
    status TEXT NOT NULL,
    datadepublicacao DATE,
    sinopse TEXT
  )
`);

const colunasLivros = new Set(db.pragma("table_info(livros)").map(({ name }) => name));
const colunasAusentes = {
  descricao: "TEXT",
  imagem: "TEXT NOT NULL DEFAULT ''",
  paginas: "TEXT NOT NULL DEFAULT ''",
  status: "TEXT NOT NULL DEFAULT 'disponivel'",
  datadepublicacao: "DATE",
  sinopse: "TEXT",
};

for (const [coluna, definicao] of Object.entries(colunasAusentes)) {
  if (!colunasLivros.has(coluna)) {
    db.exec(`ALTER TABLE livros ADD COLUMN ${coluna} ${definicao}`);
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS genero (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS colecao (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS livro_genero (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    livro_id INTEGER NOT NULL,
    genero_id INTEGER NOT NULL,
    FOREIGN KEY (livro_id) REFERENCES livros(id),
    FOREIGN KEY (genero_id) REFERENCES genero(id)
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS livro_colecao (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    livro_id INTEGER NOT NULL,
    colecao_id INTEGER NOT NULL,
    FOREIGN KEY (livro_id) REFERENCES livros(id),
    FOREIGN KEY (colecao_id) REFERENCES colecao(id)
  )
`);

db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_genero_nome ON genero(nome);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_colecao_nome ON colecao(nome);
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS indicacao (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    descricao TEXT NOT NULL,
    status TEXT NOT NULL
  )
`);

// Contas de administrador e login.
// Migração: bancos antigos aceitavam só uma conta (id = 1) e as sessões não tinham dono.
const contaAntiga = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'admin_account'").get();
const precisaMigrar = contaAntiga?.sql.includes("CHECK (id = 1)") ?? false;
if (precisaMigrar) {
  db.exec(`
    DROP TABLE IF EXISTS admin_session;
    DROP TABLE IF EXISTS password_reset;
    ALTER TABLE admin_account RENAME TO admin_account_antiga;
  `);
}

db.exec(`
  CREATE TABLE IF NOT EXISTS admin_account (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_session (
    token_hash TEXT PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES admin_account(id),
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS password_reset (
    token_hash TEXT PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES admin_account(id),
    expires_at TEXT NOT NULL
  );
`);

if (precisaMigrar) {
  db.exec(`
    INSERT INTO admin_account (id, email, password_hash)
      SELECT id, email, password_hash FROM admin_account_antiga;
    DROP TABLE admin_account_antiga;
  `);
}

export default db;

import express from "express";
import db from "./database.js"
const router = express.Router();

router.post("/", (req, res) => {
    const nome = req.body.nome?.trim();
    if (!nome) {
        return res.status(400).json({ error: "O nome do gênero é obrigatório." });
    }

    try {
    const resultado = db.prepare("INSERT INTO genero (nome) VALUES (?)").run(nome);
    res.status(201).json({ id: resultado.lastInsertRowid, nome });
    } catch (erro) {
        if (erro.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(409).json({ error: "Já existe um gênero com esse nome." });
        }
        console.error("Erro ao criar gênero:", erro);
        return res.status(500).json({ error: "Erro interno do servidor." });
    }
});

router.get('/', (req, res) => {
    const generos = db.prepare("select * from genero").all();
    res.json(generos);
});

router.put('/:id', (req, res) => {
    const nome = req.body.nome?.trim();
    const id = Number(req.params.id);
    if (!nome) {
        return res.status(400).json({ error: "O nome do gênero é obrigatório." });
    }
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "ID inválido." });
    }

    try {
        const resultado = db.prepare("update genero set nome = ? where id = ?").run(nome, id);
        if (resultado.changes === 0) {
            return res.status(404).json({ error: "Gênero não encontrado." });
        }
        res.json({ id, nome });
    } catch (erro) {
        if (erro.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(409).json({ error: "Já existe um gênero com esse nome." });
        }
        console.error("Erro ao atualizar gênero:", erro);
        return res.status(500).json({ error: "Erro interno do servidor." });
    }
});

router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: "ID inválido." });
    }

    const apagarGenero = db.transaction(() => {
        db.prepare("DELETE FROM livro_genero WHERE genero_id = ?").run(id);
        return db.prepare("DELETE FROM genero WHERE id = ?").run(id);
    });

    try {
        const resultado = apagarGenero();
        if (resultado.changes === 0) {
            return res.status(404).json({ error: "Gênero não encontrado." });
        }
        res.status(204).send();
    } catch (erro) {
        console.error("Erro ao apagar gênero:", erro);
        return res.status(500).json({ error: "Erro interno do servidor." });
    }
});
export default router; 
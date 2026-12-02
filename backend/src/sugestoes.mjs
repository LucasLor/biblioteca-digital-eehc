import express from "express";
import db from "./database.js";

const router = express.Router();

router.post("/", (req, res) => {
  const { descricao } = req.body ?? {};

  if (typeof descricao !== "string" || !descricao.trim()) {
    return res.status(400).json({ error: "Escreva sua sugestão antes de enviar." });
  }

  const texto = descricao.trim();
  if (texto.length > 500) {
    return res.status(400).json({ error: "A sugestão deve ter no máximo 500 caracteres." });
  }

  try {
    const resultado = db.prepare(
      "INSERT INTO indicacao (descricao, status) VALUES (?, ?)",
    ).run(texto, "disponivel");

    return res.status(201).json({
      id: resultado.lastInsertRowid,
      descricao: texto,
      message: "Sugestão enviada com sucesso.",
    });
  } catch (error) {
    console.error("Erro ao registrar sugestão:", error);
    return res.status(500).json({ error: "Não foi possível registrar a sugestão." });
  }
});

export default router;

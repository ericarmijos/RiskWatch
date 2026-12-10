const express = require("express");
const router = express.Router();

const {
    getNotes,
    addNote,
    updateNote,
    deleteNote
} = require("../model/notesModel");

function readText(req) {
    const body = req.body || {};
    return typeof body.text === "string" ? body.text.trim() : "";
}

router.route("/")
    .get((req, res) => {
        return res.json(getNotes());
    })

    .post((req, res) => {
        const text = readText(req);

        if (!text) {
            return res.status(400).json({ error: "text is required" });
        }

        return res.status(201).json(addNote(text));
    });

router.route("/:id")
    .put((req, res) => {
        const id = Number(req.params.id);
        const text = readText(req);

        if (!Number.isInteger(id)) {
            return res.status(400).json({ error: "Invalid note id" });
        }

        if (!text) {
            return res.status(400).json({ error: "text is required" });
        }

        const note = updateNote(id, text);

        if (!note) {
            return res.status(404).json({ error: "Note not found" });
        }

        return res.json(note);
    })

    .delete((req, res) => {
        const id = Number(req.params.id);

        if (!Number.isInteger(id)) {
            return res.status(400).json({ error: "Invalid note id" });
        }

        if (!deleteNote(id)) {
            return res.status(404).json({ error: "Note not found" });
        }

        return res.status(204).end();
    });

module.exports = router;

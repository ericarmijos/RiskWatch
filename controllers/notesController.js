const Note = require("../models/notesModel");

function readText(req) {
    const body = req.body || {};
    return typeof body.text === "string" ? body.text.trim() : "";
}

function readId(req) {
    const id = Number(req.params.id);
    return Number.isInteger(id) ? id : null;
}

function listNotes(req, res) {
    return res.json(Note.getNotes());
}

function getNote(req, res) {
    const id = readId(req);

    if (id === null) {
        return res.status(400).json({ error: "Invalid note id" });
    }

    const note = Note.getNote(id);

    if (!note) {
        return res.status(404).json({ error: "Note not found" });
    }

    return res.json(note);
}

function addNote(req, res) {
    const text = readText(req);

    if (!text) {
        return res.status(400).json({ error: "text is required" });
    }

    return res.status(201).json(Note.addNote(text));
}

function updateNote(req, res) {
    const id = readId(req);
    const text = readText(req);

    if (id === null) {
        return res.status(400).json({ error: "Invalid note id" });
    }

    if (!text) {
        return res.status(400).json({ error: "text is required" });
    }

    const note = Note.updateNote(id, text);

    if (!note) {
        return res.status(404).json({ error: "Note not found" });
    }

    return res.json(note);
}

function deleteNote(req, res) {
    const id = readId(req);

    if (id === null) {
        return res.status(400).json({ error: "Invalid note id" });
    }

    if (!Note.deleteNote(id)) {
        return res.status(404).json({ error: "Note not found" });
    }

    return res.status(204).end();
}

module.exports = { listNotes, getNote, addNote, updateNote, deleteNote };

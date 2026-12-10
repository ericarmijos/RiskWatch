const { db } = require("../config/dbConnect");

function getNotes() {
    return db.prepare("SELECT id, text FROM saved_notes ORDER BY id").all();
}

function getNote(id) {
    return db.prepare("SELECT id, text FROM saved_notes WHERE id = ?").get(id) || null;
}

function addNote(text) {
    const result = db.prepare("INSERT INTO saved_notes (text) VALUES (?)").run(text);
    return getNote(Number(result.lastInsertRowid));
}

function updateNote(id, text) {
    const result = db.prepare("UPDATE saved_notes SET text = ? WHERE id = ?").run(text, id);
    return result.changes > 0 ? getNote(id) : null;
}

function deleteNote(id) {
    return db.prepare("DELETE FROM saved_notes WHERE id = ?").run(id).changes > 0;
}

module.exports = { getNotes, getNote, addNote, updateNote, deleteNote };

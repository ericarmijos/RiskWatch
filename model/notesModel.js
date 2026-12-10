const { db } = require("../config/dbConnect");

db.exec(`
    CREATE TABLE IF NOT EXISTS saved_notes (
        id   INTEGER PRIMARY KEY AUTOINCREMENT,
        text TEXT NOT NULL
    )
`);

const extraColumns = db
    .prepare("PRAGMA table_info(saved_notes)")
    .all()
    .map(column => column.name)
    .filter(name => name !== "id" && name !== "text");

if (extraColumns.length > 0) {
    db.transaction(function () {
        if (extraColumns.includes("title") && extraColumns.includes("ticker")) {
            db.exec(`
                UPDATE saved_notes
                SET text = '[' || ticker || ': ' || title ||
                           CASE WHEN status != '' THEN ' (' || status || ')' ELSE '' END ||
                           '] ' || text
                WHERE title != ''
            `);
        }

        extraColumns.forEach(function (name) {
            db.exec(`ALTER TABLE saved_notes DROP COLUMN ${name}`);
        });
    })();
}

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

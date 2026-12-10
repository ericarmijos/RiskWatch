const { DatabaseSync } = require("node:sqlite");
const path = require("path");

const db = new DatabaseSync(path.join(__dirname, "notes.db"));
const db2 = new DatabaseSync(path.join(__dirname, "watchlist.db"));

db.exec(`
    CREATE TABLE IF NOT EXISTS saved_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        text TEXT NOT NULL
    )
`);

db2.exec(`
    CREATE TABLE IF NOT EXISTS watchlist (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        ticker TEXT NOT NULL,
        added_at TEXT NOT NULL
    )
`);

module.exports = { db, db2 };

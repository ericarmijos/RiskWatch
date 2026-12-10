const{ DatabaseSync} = require("node:sqlite");
const path = require("path");

const db = new DatabaseSync("./config/notes.db");
const db2 = new DatabaseSync("./config/watchlist.db");

db.exec(`
    CREATE TABLE IF NOT EXISTS notes (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL, 
        ticker TEXT NOT NULL,
        note TEXT NOT NULL 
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

module.exports = {db, db2};

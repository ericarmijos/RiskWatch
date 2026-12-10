const { db2 } = require("../config/dbConnect");

function addToWatchlist(title, ticker, added_at) {
    const result = db2.prepare(`
        INSERT INTO watchlist (title, ticker, added_at)
        VALUES (?, ?, ?)
    `).run(title, ticker, added_at);
    return Number(result.lastInsertRowid);
}

function deleteFromWatchlist(ticker) {
    return db2.prepare("DELETE FROM watchlist WHERE UPPER(ticker) = UPPER(?)").run(ticker).changes;
}

function getWatchlist() {
    return db2.prepare("SELECT * FROM watchlist").all();
}

module.exports = { addToWatchlist, getWatchlist, deleteFromWatchlist };

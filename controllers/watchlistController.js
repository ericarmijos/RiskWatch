const Watchlist = require("../models/watchlistModel");

function listWatchlist(req, res) {
    return res.json(Watchlist.getWatchlist());
}

function addStock(req, res) {
    const { title, ticker, added_at } = req.body || {};

    if (!title || !ticker || !added_at) {
        return res.status(400).json({ error: "All fields are required" });
    }

    const existing = Watchlist.getWatchlist().find(
        stock => stock.ticker.toUpperCase() === ticker.toUpperCase()
    );

    if (existing) {
        return res.status(409).json({ error: "Stock already exists in watchlist" });
    }

    const id = Watchlist.addToWatchlist(title, ticker, added_at);

    return res.status(201).json({ id, title, ticker, added_at });
}

function removeStock(req, res) {
    const deleted = Watchlist.deleteFromWatchlist(req.params.ticker);

    if (!deleted) {
        return res.status(404).json({ error: "Stock not found in watchlist" });
    }

    return res.status(200).json({ message: "Stock successfully removed from watchlist" });
}

module.exports = { listWatchlist, addStock, removeStock };

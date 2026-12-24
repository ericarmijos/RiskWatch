// Saved companies and notes. On the public site they stay in this browser.
// When the page comes from the Express server, they go to its SQLite database.

const server = ["localhost", "127.0.0.1"].includes(location.hostname) && location.port === "3000";
export const hasServer = server;

function read(key) { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } }
function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window: keep going without saving */ } }
const send = (path, method, body) => fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });

export async function watched() {
    return server ? (await (await fetch("/api/watchlist")).json()).map(row => row.ticker) : read("riskwatch-saved");
}

export async function setWatched(ticker, name, on) {
    if (server) return on ? send("/api/watchlist", "POST", { ticker, title: name, added_at: new Date().toISOString() }) : send(`/api/watchlist/${encodeURIComponent(ticker)}`, "DELETE");
    const rest = read("riskwatch-saved").filter(t => t !== ticker);
    write("riskwatch-saved", on ? [...rest, ticker] : rest);
}

export async function notes() {
    return server ? (await fetch("/api/notes")).json() : read("riskwatch-notes");
}

export async function addNote(text) {
    if (server) return send("/api/notes", "POST", { text });
    write("riskwatch-notes", [...read("riskwatch-notes"), { id: Date.now(), text }]);
}

export async function removeNote(id) {
    if (server) return send(`/api/notes/${id}`, "DELETE");
    write("riskwatch-notes", read("riskwatch-notes").filter(n => n.id !== id));
}

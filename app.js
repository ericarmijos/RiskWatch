const express = require("express");
require("./config/dbConnect");
const cors = require("cors");
const path = require("path");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Only the web page's own files are public. The databases in config/ are not.
for (const folder of ["site", "data", "model", "vendor"]) {
    app.use(`/${folder}`, express.static(path.join(__dirname, folder)));
}

const watchlistRoutes = require("./routes/watchlistRoutes");
app.use("/api/watchlist", watchlistRoutes);

const secRoutes = require("./routes/secRoutes");
app.use("/api/sec", secRoutes);

const notesRoutes = require("./routes/notesRoutes");
app.use("/api/notes", notesRoutes);

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

app.use((req, res) => {
    res.status(404).json({ error: "Route not found" });
});

app.use((err, req, res, next) => {
    console.error(err);

    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ error: "Request body is not valid JSON" });
    }

    res.status(500).json({ error: "Something went wrong on the server" });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Server running at http://localhost:${port}`));

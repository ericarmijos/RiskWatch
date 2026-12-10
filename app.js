const express = require("express");
require("./config/dbConnect");
const cors = require("cors");

const app  = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({extended: true}));

app.use(express.static(__dirname));

const watchlistRoutes = require("./routes/watchlistRoutes");
app.use("/watchlist", watchlistRoutes);

const secRoutes = require("./routes/secRoutes");
app.use("/api/sec", secRoutes);

const notesRoutes = require("./routes/notesRoutes");
app.use("/notes", notesRoutes);

app.get("/", (req, res) => {
    res.sendFile(__dirname + "/index.html");
});

app.listen(3000, ()=>console.log("Server running at port 3000"));

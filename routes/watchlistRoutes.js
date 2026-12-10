const express = require("express");
const router = express.Router();

const controller = require("../controllers/watchlistController");

router.route("/")
    .get(controller.listWatchlist)
    .post(controller.addStock);

router.route("/:ticker")
    .delete(controller.removeStock);

module.exports = router;

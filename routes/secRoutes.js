const express = require("express");
const router = express.Router();

const controller = require("../controllers/secController");

router.get("/search", controller.searchCompanies);
router.get("/filings", controller.getFilings);
router.get("/compare", controller.compareReports);

module.exports = router;

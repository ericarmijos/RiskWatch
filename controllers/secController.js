const sec = require("../services/secService");
const { compareParagraphs } = require("../services/riskCompare");

async function searchCompanies(req, res) {
    try {
        const query = (req.query.q || "").trim().toLowerCase();

        if (query.length < 2) {
            return res.json([]);
        }

        return res.json(await sec.searchCompanies(query));
    } catch (error) {
        console.error("SEC search error:", error);
        return res.status(500).json({ error: "Unable to search SEC companies" });
    }
}

async function getFilings(req, res) {
    try {
        const ticker = (req.query.ticker || "").trim().toUpperCase();

        if (!ticker) {
            return res.status(400).json({ error: "Ticker is required" });
        }

        const result = await sec.getTenKFilings(ticker);

        if (!result) {
            return res.status(404).json({ error: "Company not found" });
        }

        return res.json(result);
    } catch (error) {
        console.error("SEC filings error:", error);
        return res.status(500).json({ error: "Unable to retrieve annual reports" });
    }
}

async function compareReports(req, res) {
    try {
        const ticker = (req.query.ticker || "").trim().toUpperCase();
        const newer = Number(req.query.newer);
        const older = Number(req.query.older);

        if (!ticker || !newer || !older || newer <= older) {
            return res.status(400).json({ error: "A ticker and two years (newer after older) are required" });
        }

        const result = await sec.getTenKFilings(ticker);

        if (!result) {
            return res.status(404).json({ error: "Company not found" });
        }

        const newerFiling = result.filings.find(f => f.year === newer);
        const olderFiling = result.filings.find(f => f.year === older);

        if (!newerFiling || !olderFiling) {
            return res.status(404).json({ error: "One of those reports was not found" });
        }

        const [newerParagraphs, olderParagraphs] = await Promise.all([
            sec.loadRiskParagraphs(newerFiling.url),
            sec.loadRiskParagraphs(olderFiling.url)
        ]);

        const changes = compareParagraphs(olderParagraphs, newerParagraphs).map(
            (change, index) => ({ id: `${ticker}-${index + 1}`, ticker, ...change })
        );

        return res.json({ ticker, newer, older, changes });
    } catch (error) {
        console.error("SEC compare error:", error);
        return res.status(error.status || 500).json({
            error: error.status ? error.message : "Unable to compare these reports"
        });
    }
}

module.exports = { searchCompanies, getFilings, compareReports };

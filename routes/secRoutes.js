const express = require("express");
const router = express.Router();

// SEC requires a descriptive User-Agent with contact information.
const SEC_HEADERS = {
    "User-Agent": "RiskWatch contact@example.com",
    "Accept-Encoding": "gzip, deflate"
};

const SEC_BASE = "https://data.sec.gov";

// Get company information from SEC
router.get("/search", async (req, res) => {
    try {
        const query = (req.query.q || "").trim().toLowerCase();

        if (query.length < 2) {
            return res.json([]);
        }

        const response = await fetch(
            "https://www.sec.gov/files/company_tickers.json",
            { headers: SEC_HEADERS }
        );

        if (!response.ok) {
            throw new Error("SEC company search failed");
        }

        const data = await response.json();

        const results = Object.values(data)
            .filter(company =>
                company.title.toLowerCase().includes(query) ||
                company.ticker.toLowerCase().includes(query)
            )
            .slice(0, 20)
            .map(company => ({
                title: company.title,
                ticker: company.ticker,
                cik: String(company.cik_str).padStart(10, "0")
            }));

        res.json(results);

    } catch (error) {
        console.error("SEC search error:", error);
        res.status(500).json({
            error: "Unable to search SEC companies"
        });
    }
});

// Get company annual report filings
router.get("/filings", async (req, res) => {
    try {
        const ticker = (req.query.ticker || "").trim().toUpperCase();

        if (!ticker) {
            return res.status(400).json({
                error: "Ticker is required"
            });
        }

        const tickerResponse = await fetch(
            "https://www.sec.gov/files/company_tickers.json",
            { headers: SEC_HEADERS }
        );

        if (!tickerResponse.ok) {
            throw new Error("Unable to retrieve SEC company list");
        }

        const companies = Object.values(
            await tickerResponse.json()
        );

        const company = companies.find(
            item => item.ticker.toUpperCase() === ticker
        );

        if (!company) {
            return res.status(404).json({
                error: "Company not found"
            });
        }

        const cik = String(company.cik_str).padStart(10, "0");

        const response = await fetch(
            `${SEC_BASE}/submissions/CIK${cik}.json`,
            { headers: SEC_HEADERS }
        );

        if (!response.ok) {
            throw new Error("Unable to retrieve SEC filings");
        }

        const data = await response.json();
        const recent = data.filings.recent;

        const filings = recent.form
            .map((form, index) => ({
                form,
                filed: recent.filingDate[index],
                accession: recent.accessionNumber[index],
                document: recent.primaryDocument[index],
                reportDate: recent.reportDate[index]
            }))
            .filter(filing => filing.form === "10-K")
            .map(filing => {
                const accession = filing.accession.replace(/-/g, "");

                return {
                    year: Number(
                        filing.reportDate?.slice(0, 4) ||
                        filing.filed.slice(0, 4)
                    ),
                    filed: filing.filed,
                    url:
                        `https://www.sec.gov/Archives/edgar/data/` +
                        `${Number(cik)}/${accession}/${filing.document}`
                };
            });

        res.json({
            company: company.title,
            ticker,
            cik,
            filings
        });

    } catch (error) {
        console.error("SEC filings error:", error);
        res.status(500).json({
            error: "Unable to retrieve annual reports"
        });
    }
});

// =========================================================================
// Compare the Risk Factors (Item 1A) of two 10-K reports
// =========================================================================

// Remembers each report's paragraphs so repeat comparisons are fast
const riskCache = new Map();

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

// Finds a company's 10-K list (same logic as /filings). Returns null if the
// ticker is not an SEC company.
async function getTenKFilings(ticker) {
    const tickerResponse = await fetch(
        "https://www.sec.gov/files/company_tickers.json",
        { headers: SEC_HEADERS }
    );
    if (!tickerResponse.ok) {
        throw new Error("Unable to retrieve SEC company list");
    }

    const companies = Object.values(await tickerResponse.json());
    const company = companies.find(item => item.ticker.toUpperCase() === ticker);
    if (!company) {
        return null;
    }

    const cik = String(company.cik_str).padStart(10, "0");
    const response = await fetch(`${SEC_BASE}/submissions/CIK${cik}.json`, {
        headers: SEC_HEADERS
    });
    if (!response.ok) {
        throw new Error("Unable to retrieve SEC filings");
    }

    const recent = (await response.json()).filings.recent;

    return recent.form
        .map((form, index) => ({
            form,
            filed: recent.filingDate[index],
            accession: recent.accessionNumber[index],
            document: recent.primaryDocument[index],
            reportDate: recent.reportDate[index]
        }))
        .filter(filing => filing.form === "10-K")
        .map(filing => ({
            year: Number(filing.reportDate?.slice(0, 4) || filing.filed.slice(0, 4)),
            url:
                `https://www.sec.gov/Archives/edgar/data/` +
                `${Number(cik)}/${filing.accession.replace(/-/g, "")}/${filing.document}`
        }));
}

function decodeEntities(text) {
    return text
        .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
        .replace(/&#8217;|&rsquo;/gi, "'")
        .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"')
        .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, "-")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#(\d+);/g, (match, code) => String.fromCharCode(Number(code)))
        .replace(/&amp;/gi, "&");
}

// Turns a filing's HTML into plain text, one block of text per line
function htmlToText(html) {
    const withBreaks = html
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, "\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, " ");

    return decodeEntities(withBreaks)
        .replace(/[ \t\u00a0]+/g, " ")
        .replace(/ *\n */g, "\n")
        .replace(/\n{2,}/g, "\n")
        .trim();
}

// Cuts out the text between the "Item 1A. Risk Factors" heading and the next
// item. "Item 1A" also appears in the table of contents, so every candidate
// is tried and the longest section wins.
function extractRiskFactors(text) {
    const startPattern = /^[ \t]*item\s*1a[\s.:\-–—]*risk\s*factors/gim;
    const endPattern =
        /^[ \t]*item\s*(1b[\s.:\-–—]*unresolved|1c[\s.:\-–—]*cybersecurity|2[\s.:\-–—]*properties)/gim;

    let best = "";

    for (const startMatch of text.matchAll(startPattern)) {
        const start = startMatch.index;

        endPattern.lastIndex = start + startMatch[0].length;
        const endMatch = endPattern.exec(text);
        if (!endMatch) {
            continue;
        }

        const section = text.slice(start + startMatch[0].length, endMatch.index);
        if (section.length > best.length) {
            best = section;
        }
    }

    return best;
}

function splitParagraphs(section) {
    return section
        .split("\n")
        .map(line => line.trim())
        .filter(line => line.length >= 40);
}

// Downloads one 10-K and returns its Risk Factors as an array of paragraphs
async function loadRiskParagraphs(url) {
    if (riskCache.has(url)) {
        return riskCache.get(url);
    }

    const response = await fetch(url, { headers: SEC_HEADERS });
    if (!response.ok) {
        throw new Error("Unable to download a report from the SEC");
    }

    const text = htmlToText(await response.text());
    const paragraphs = splitParagraphs(extractRiskFactors(text));

    if (paragraphs.length === 0) {
        throw httpError(422, "Could not find the Risk Factors section in one of these reports.");
    }

    riskCache.set(url, paragraphs);
    return paragraphs;
}

function makeTitle(text) {
    const firstSentence = text.split(/(?<=[.!?])\s/)[0];
    return firstSentence.length > 100
        ? firstSentence.slice(0, 97).trimEnd() + "..."
        : firstSentence;
}

function tokenSet(text) {
    return new Set(
        text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean)
    );
}

// Dice similarity: 1 means the same words, 0 means nothing in common
function similarity(a, b) {
    if (a.size === 0 || b.size === 0) {
        return 0;
    }
    let shared = 0;
    for (const word of a) {
        if (b.has(word)) {
            shared += 1;
        }
    }
    return (2 * shared) / (a.size + b.size);
}

// Matches each newer paragraph to its closest older one:
//   >= 0.97 unchanged, >= 0.50 edited, otherwise new.
// Older paragraphs that nothing matched are "removed".
function compareParagraphs(oldParagraphs, newParagraphs) {
    const oldTokens = oldParagraphs.map(tokenSet);
    const used = new Set();
    const changes = [];

    newParagraphs.forEach(function (newText) {
        const newTokens = tokenSet(newText);
        let bestIndex = -1;
        let bestScore = 0;

        oldTokens.forEach(function (tokens, index) {
            if (used.has(index)) {
                return;
            }
            const score = similarity(newTokens, tokens);
            if (score > bestScore) {
                bestScore = score;
                bestIndex = index;
            }
        });

        if (bestIndex >= 0 && bestScore >= 0.5) {
            used.add(bestIndex);
            changes.push({
                status: bestScore >= 0.97 ? "unchanged" : "edited",
                title: makeTitle(newText),
                oldText: oldParagraphs[bestIndex],
                newText: newText
            });
        } else {
            changes.push({ status: "new", title: makeTitle(newText), oldText: "", newText: newText });
        }
    });

    oldParagraphs.forEach(function (oldText, index) {
        if (!used.has(index)) {
            changes.push({ status: "removed", title: makeTitle(oldText), oldText: oldText, newText: "" });
        }
    });

    return changes;
}

// GET /api/sec/compare?ticker=XXXX&newer=2026&older=2025
router.get("/compare", async (req, res) => {
    try {
        const ticker = (req.query.ticker || "").trim().toUpperCase();
        const newer = Number(req.query.newer);
        const older = Number(req.query.older);

        if (!ticker || !newer || !older || newer <= older) {
            return res.status(400).json({
                error: "A ticker and two years (newer after older) are required"
            });
        }

        const filings = await getTenKFilings(ticker);
        if (!filings) {
            return res.status(404).json({ error: "Company not found" });
        }

        const newerFiling = filings.find(f => f.year === newer);
        const olderFiling = filings.find(f => f.year === older);
        if (!newerFiling || !olderFiling) {
            return res.status(404).json({ error: "One of those reports was not found" });
        }

        const [newerParagraphs, olderParagraphs] = await Promise.all([
            loadRiskParagraphs(newerFiling.url),
            loadRiskParagraphs(olderFiling.url)
        ]);

        const changes = compareParagraphs(olderParagraphs, newerParagraphs).map(
            (change, index) => ({ id: `${ticker}-${index + 1}`, ticker, ...change })
        );

        res.json({ ticker, newer, older, changes });

    } catch (error) {
        console.error("SEC compare error:", error);
        res.status(error.status || 500).json({
            error: error.status ? error.message : "Unable to compare these reports"
        });
    }
});

module.exports = router;

const { htmlToText, extractRiskFactors, splitParagraphs } = require("./riskCompare");

const SEC_HEADERS = {
    // The SEC asks scripts to say who they are. Set SEC_USER_AGENT to add your own contact.
    "User-Agent": process.env.SEC_USER_AGENT || "RiskWatch/2.0",
    "Accept-Encoding": "gzip, deflate"
};

const SEC_BASE = "https://data.sec.gov";

const riskCache = new Map();
const filingsCache = new Map();
let companiesCache = null;

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

async function getCompanies() {
    if (companiesCache) {
        return companiesCache;
    }

    const response = await fetch("https://www.sec.gov/files/company_tickers.json", {
        headers: SEC_HEADERS
    });

    if (!response.ok) {
        throw new Error("Unable to retrieve SEC company list");
    }

    companiesCache = Object.values(await response.json());
    return companiesCache;
}

async function searchCompanies(query) {
    const companies = await getCompanies();

    return companies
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
}

async function getTenKFilings(ticker) {
    if (filingsCache.has(ticker)) {
        return filingsCache.get(ticker);
    }

    const companies = await getCompanies();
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

    const filings = recent.form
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
            filed: filing.filed,
            url:
                `https://www.sec.gov/Archives/edgar/data/` +
                `${Number(cik)}/${filing.accession.replace(/-/g, "")}/${filing.document}`
        }));

    const result = { company: company.title, ticker, cik, filings };
    filingsCache.set(ticker, result);
    return result;
}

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

module.exports = { searchCompanies, getTenKFilings, loadRiskParagraphs };

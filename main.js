// main.js
// Shared script loaded by every page (index, search, company, compare, watchlist).
// Each block checks that its elements exist before using them, since not
// every page has every element (e.g. only compare.html has filter buttons).
// All company and report data comes from the Express backend (real SEC data).
// There is no data.js.

// Address of the Express backend (app.js)
const API = "http://localhost:3000";

// ----- Mobile navigation toggle -----
const navToggle = document.getElementById("nav-toggle");
const navLinks = document.getElementById("nav-links");

if (navToggle && navLinks) {
    navToggle.addEventListener("click", function () {
        // Toggle the "show" class to open/close the menu on small screens
        navLinks.classList.toggle("show");

        // Keep the aria-expanded attribute in sync for accessibility
        const isOpen = navLinks.classList.contains("show");
        navToggle.setAttribute("aria-expanded", isOpen);
    });
}

// ----- Auto-updating footer year -----
// Reads the year from the browser instead of hardcoding it in the HTML
const yearSpan = document.getElementById("year");

if (yearSpan) {
    yearSpan.textContent = new Date().getFullYear();
}

// =========================================================================
// Shared helpers (used by more than one page)
// =========================================================================

// Makes one small colored label like "New" or "Important".
// The CSS class decides the color (green, red, or yellow).
function createBadge(text, className) {
    const badge = document.createElement("span");
    badge.classList.add("badge");
    badge.classList.add(className);
    badge.textContent = text;
    return badge;
}

// Turns a status from the backend into the word shown on the page
function getStatusLabel(status) {
    if (status === "new") {
        return "New";
    } else if (status === "removed") {
        return "Removed";
    } else if (status === "edited") {
        return "Edited";
    } else {
        return "Unchanged";
    }
}

// ----- Notes storage -----
// Notes are kept in the browser (localStorage) so a note written on the
// Compare page is still there on the Notes page.
const NOTES_KEY = "riskwatch-notes";

function loadNotes() {
    try {
        const saved = JSON.parse(localStorage.getItem(NOTES_KEY) || "[]");
        return Array.isArray(saved) ? saved : [];
    } catch (error) {
        console.error("Could not read saved notes:", error);
        return [];
    }
}

function saveNotes() {
    try {
        localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
    } catch (error) {
        console.error("Could not save notes:", error);
    }
}

let notes = loadNotes();

// New notes get the next id after the highest saved one
let nextNoteId = notes.reduce(function (highest, note) {
    return Math.max(highest, Number(note.id) || 0);
}, 0) + 1;

// ----- Watchlist API helpers (talk to the Express backend + SQLite) -----

// GET /watchlist. Returns an array of { id, name, ticker, added_at }.
// Returns an empty array if the server is down or returns an error.
async function loadWatchlist() {
    try {
        const response = await fetch(`${API}/watchlist`);
        if (!response.ok) {
            return [];
        }
        return await response.json();
    } catch (error) {
        console.error("Watchlist load error:", error);
        return [];
    }
}

// POST /watchlist. The backend requires name, ticker, and added_at.
function saveToWatchlist(ticker, name) {
    return fetch(`${API}/watchlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            ticker: ticker,
            name: name,
            added_at: new Date().toISOString()
        })
    });
}

// DELETE /watchlist/:ticker
function removeFromWatchlist(ticker) {
    return fetch(`${API}/watchlist/${encodeURIComponent(ticker)}`, {
        method: "DELETE"
    });
}

// =========================================================================
// Search page (search.html)
// =========================================================================

// ----- SEC company lookup -----
// Asks the backend (which asks sec.gov). Returns [] if anything fails.
async function searchSECCompanies(searchTerm) {
    try {
        const url = `${API}/api/sec/search?q=${encodeURIComponent(searchTerm)}`;
        const response = await fetch(url);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "SEC search failed");
        }

        return data;
    } catch (error) {
        console.error("SEC Search Error:", error);
        return [];
    }
}

const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-input");
const searchResults = document.getElementById("search-results");
const resultCount = document.getElementById("result-count");

// Fills a card's detail line like "Manufacturing · 4 annual reports · Latest: 2026".
// The SEC search results only have a name, ticker, and CIK, so the backend
// looks up the rest. If that fails, the card keeps a simple fallback line.
async function fillSECDetails(company, detailsElement) {
    try {
        const response = await fetch(`${API}/api/sec/summary/${encodeURIComponent(company.cik)}`);
        const summary = await response.json();

        if (!response.ok) {
            throw new Error(summary.error || "Summary lookup failed");
        }

        const reportWord = summary.reportCount === 1 ? "annual report" : "annual reports";
        const latest = summary.latestYear ? summary.latestYear : "N/A";

        detailsElement.textContent =
            `${summary.industry} · ${summary.reportCount} ${reportWord} · Latest: ${latest}`;
    } catch (error) {
        console.error("SEC summary error:", error);
        detailsElement.textContent = `SEC filer · CIK ${company.cik}`;
    }
}

let secSearchRequest = 0;

async function showSECResults(searchTerm) {
    const requestNumber = ++secSearchRequest;

    const query = searchTerm.trim();

    // Too short: just clear any old SEC section and stop
    if (query.length < 2) {
        const old = document.getElementById("sec-results-section");
        if (old) old.remove();
        if (resultCount) resultCount.textContent = "";
        return;
    }

    const results = await searchSECCompanies(query);

    // Ignore outdated requests
    if (requestNumber !== secSearchRequest) return;

    // Remove the old section only after the new data has arrived
    const old = document.getElementById("sec-results-section");
    if (old) old.remove();

    const section = document.createElement("section");
    section.setAttribute("id", "sec-results-section");

    const heading = document.createElement("h2");
    heading.textContent = "SEC Results";
    section.appendChild(heading);

    const list = document.createElement("ul");
    list.setAttribute("id", "sec-results");
    list.className = "search-results"; // same look as the old local list
    section.appendChild(list);

    if (results.length === 0) {
        const message = document.createElement("p");
        message.textContent = `No SEC companies found for "${query}".`;
        section.appendChild(message);
    } else {
        results.forEach(function (company, index) {
            // The company page gets the name and ticker from the address
            const href =
                `company.html?ticker=${encodeURIComponent(company.ticker)}` +
                `&name=${encodeURIComponent(company.title)}`;

            const item = document.createElement("li");
            item.classList.add("result-item");

            const info = document.createElement("div");

            const nameHeading = document.createElement("h3");
            const nameLink = document.createElement("a");
            nameLink.textContent = `${company.title} (${company.ticker})`;
            nameLink.setAttribute("href", href);
            nameHeading.appendChild(nameLink);
            info.appendChild(nameHeading);

            const details = document.createElement("p");
            details.classList.add("card-meta");
            details.textContent = `SEC filer · CIK ${company.cik}`;
            info.appendChild(details);

            // Only the first 10 cards look up details, to stay within SEC rate limits
            if (index < 10) {
                details.textContent = "Loading details...";
                fillSECDetails(company, details);
            }

            item.appendChild(info);

            const openLink = document.createElement("a");
            openLink.textContent = "Open company";
            openLink.setAttribute("href", href);
            openLink.classList.add("btn");
            openLink.classList.add("btn-primary");
            item.appendChild(openLink);

            list.appendChild(item);
        });
    }

    if (resultCount) {
        resultCount.textContent = results.length === 0
            ? ""
            : `${results.length} result(s) for "${query}".`;
    }

    // Place the results where the old list was (or after the search form)
    if (searchResults) {
        searchResults.insertAdjacentElement("afterend", section);
    } else {
        searchForm.insertAdjacentElement("afterend", section);
    }
}

if (searchForm && searchInput) {

    const urlParams = new URLSearchParams(window.location.search);

    const startingQuery = (
        urlParams.get("q") ||
        urlParams.get("query") ||
        urlParams.get("search") ||
        ""
    ).trim();

    searchInput.value = startingQuery;

    try {
        window.history.replaceState(
            null,
            "",
            window.location.pathname
        );
    } catch (error) {
        console.error("Could not clean the address:", error);
    }

    // Initial SEC search
    if (startingQuery.length >= 2) {
        showSECResults(startingQuery);
    }

    // Handle searches
    searchForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const query = searchInput.value.trim();

        showSECResults(query);
    });
}

// =========================================================================
// Company page (company.html)
// =========================================================================

const companyName = document.getElementById("company-name");
const companyMeta = document.getElementById("company-meta");
const companyLayout = document.getElementById("company-layout");
const reportList = document.getElementById("report-list");
const watchlistButton = document.getElementById("watchlist-btn");
const watchlistMessage = document.getElementById("watchlist-message");
const compareForm = document.getElementById("compare-form");
const newerSelect = document.getElementById("newer-year");
const olderSelect = document.getElementById("older-year");
const compareError = document.getElementById("compare-error");

// Shows the right button text depending on whether the company is
// already saved in the database
async function updateWatchlistButton(ticker) {
    const rows = await loadWatchlist();
    const onList = rows.some(function (saved) {
        return saved.ticker === ticker;
    });

    watchlistButton.textContent = onList ? "✓ On Watchlist" : "+ Add to Watchlist";
}

// Wires the company page button to the database. Clicking adds the company
// if it is not saved yet, or removes it if it is.
// "name" can be a string or a function that returns the current name.
function setupWatchlistButton(ticker, name) {
    updateWatchlistButton(ticker);

    watchlistButton.addEventListener("click", async function () {
        watchlistButton.disabled = true;

        try {
            const rows = await loadWatchlist();
            const onList = rows.some(function (saved) {
                return saved.ticker === ticker;
            });

            if (onList) {
                const response = await removeFromWatchlist(ticker);
                watchlistMessage.textContent = response.ok
                    ? `Removed ${ticker} from your watchlist.`
                    : `Could not remove (status ${response.status}).`;
            } else {
                const currentName = typeof name === "function" ? name() : name;
                const response = await saveToWatchlist(ticker, currentName);
                if (response.ok) {
                    watchlistMessage.textContent = `Added ${ticker} to your watchlist.`;
                } else if (response.status === 409) {
                    watchlistMessage.textContent = `${ticker} is already on your watchlist.`;
                } else {
                    watchlistMessage.textContent = `Could not add (status ${response.status}).`;
                }
            }
        } catch (error) {
            console.error("Watchlist button error:", error);
            watchlistMessage.textContent = "Could not reach the server.";
        }

        await updateWatchlistButton(ticker);
        watchlistButton.disabled = false;
    });
}

// Adds one <option> per report year to a dropdown
function fillYearSelect(select, reports) {
    reports.forEach(function (report) {
        const option = document.createElement("option");
        option.setAttribute("value", report.year);
        option.textContent = report.year;
        select.appendChild(option);
    });
}

// Turns an SEC date like "2025-10-31" into "Oct 2025"
function formatFiledDate(dateText) {
    const date = new Date(`${dateText}T00:00:00`);
    return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

// Builds one report row for an SEC filing. The button opens the real 10-K
// on sec.gov.
function createSECReportItem(filing) {
    const item = document.createElement("li");
    item.classList.add("report-item");
    item.setAttribute("data-year", filing.year);

    const row = document.createElement("div");
    row.classList.add("report-row");

    const info = document.createElement("div");
    const heading = document.createElement("h3");
    heading.textContent = `${filing.year} Annual Report`;
    info.appendChild(heading);

    const details = document.createElement("p");
    details.classList.add("card-meta");
    details.textContent = `Filed ${formatFiledDate(filing.filed)} · Form 10-K`;
    info.appendChild(details);
    row.appendChild(info);

    const readLink = document.createElement("a");
    readLink.textContent = "Read report";
    readLink.setAttribute("href", filing.url);
    readLink.setAttribute("target", "_blank");
    readLink.setAttribute("rel", "noopener noreferrer");
    readLink.classList.add("btn");
    readLink.classList.add("btn-secondary");
    row.appendChild(readLink);

    item.appendChild(row);
    return item;
}

async function showSECCompanyPage(ticker, name) {
    // If the address has no name, the ticker stands in until the backend answers
    let displayName = name || ticker;

    companyName.textContent = `${displayName} (${ticker})`;
    companyMeta.textContent = "Loading annual reports...";
    document.title = `RiskWatch | ${displayName}`;

    // The watchlist button and compare form work even if the reports fail to load
    setupWatchlistButton(ticker, function () {
        return displayName;
    });

    // Send the two chosen years to the compare page
    compareForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const newer = newerSelect.value;
        const older = olderSelect.value;

        if (!newer || !older || Number(newer) <= Number(older)) {
            compareError.textContent =
                "Please select two valid report years, with the newer year first.";
            return;
        }

        compareError.textContent = "";

        window.location.href =
            `compare.html?ticker=${encodeURIComponent(ticker)}` +
            `&name=${encodeURIComponent(displayName)}` +
            `&newer=${encodeURIComponent(newer)}` +
            `&older=${encodeURIComponent(older)}`;
    });

    // ----- Annual reports from the SEC (through the backend) -----
    let filings = [];

    try {
        const response = await fetch(`${API}/api/sec/filings?ticker=${encodeURIComponent(ticker)}`);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Filings lookup failed");
        }

        filings = data.filings || [];

        // Use the official company name when the address did not include one
        if (!name && data.company) {
            displayName = data.company;
            companyName.textContent = `${displayName} (${ticker})`;
            document.title = `RiskWatch | ${displayName}`;
        }
    } catch (error) {
        console.error("Filings error:", error);
        companyMeta.textContent = "Annual reports are not available right now.";
        return;
    }

    companyMeta.textContent = `Annual reports on file: ${filings.length}`;

    filings.forEach(function (filing) {
        reportList.appendChild(createSECReportItem(filing));
    });

    // Dropdowns filled with the real years
    fillYearSelect(newerSelect, filings);
    fillYearSelect(olderSelect, filings);

    if (filings.length > 1) {
        newerSelect.value = filings[0].year;
        olderSelect.value = filings[1].year;
    }
}

// Shown when the address has no ticker
function showCompanyNotFound() {
    companyName.textContent = "Company not found";
    companyMeta.textContent = "Search for a company to see its annual reports.";
    watchlistButton.classList.add("hidden");

    const searchLink = document.createElement("a");
    searchLink.textContent = "Go to Search";
    searchLink.setAttribute("href", "search.html");
    searchLink.classList.add("btn");
    searchLink.classList.add("btn-secondary");
    watchlistMessage.appendChild(searchLink);

    companyLayout.classList.add("hidden");
}

if (companyName && reportList && watchlistButton && compareForm) {
    const params = new URLSearchParams(window.location.search);
    const ticker = params.get("ticker");

    if (ticker) {
        showSECCompanyPage(ticker, params.get("name") || "");
    } else {
        showCompanyNotFound();
    }
}

// =========================================================================
// Notes helpers (used by the compare page and the notes page)
// =========================================================================

// Makes the Normal / Important dropdown used by every note form
function createFlagSelect(id) {
    const select = document.createElement("select");
    select.setAttribute("id", id);

    const normalOption = document.createElement("option");
    normalOption.setAttribute("value", "normal");
    normalOption.textContent = "Normal";
    select.appendChild(normalOption);

    const importantOption = document.createElement("option");
    importantOption.setAttribute("value", "important");
    importantOption.textContent = "Important";
    select.appendChild(importantOption);

    return select;
}

// =========================================================================
// Compare page (compare.html)
// =========================================================================

// Builds one saved note: its text, plus an "Important" label if flagged
function createNoteItem(note) {
    const item = document.createElement("div");
    item.classList.add("note-item");

    if (note.important) {
        item.appendChild(createBadge("Important", "badge-important"));
    }

    const text = document.createElement("p");
    text.textContent = note.text;
    item.appendChild(text);

    return item;
}

// Builds one side of a change row (the older or the newer report).
// An empty string means the paragraph is not in that year's report.
function createChangeSide(label, text) {
    const side = document.createElement("div");
    side.classList.add("change-side");

    const sideLabel = document.createElement("p");
    sideLabel.classList.add("side-label");
    sideLabel.textContent = label;
    side.appendChild(sideLabel);

    const paragraph = document.createElement("p");
    if (text === "") {
        paragraph.textContent = "Not in this report.";
        paragraph.classList.add("empty-side");
    } else {
        paragraph.textContent = text;
    }
    side.appendChild(paragraph);

    return side;
}

// Builds the hidden "+ Note" form for one change. When saved, the note is
// stored in the browser and shown under the change.
function createNoteForm(change, notesBox, noteButton) {
    const form = document.createElement("form");
    form.classList.add("note-form");
    form.classList.add("hidden");
    form.setAttribute("novalidate", "");

    // Each label needs a unique id to point at, so the change key is used
    const textGroup = document.createElement("div");
    textGroup.classList.add("form-group");
    const textLabel = document.createElement("label");
    textLabel.setAttribute("for", `note-text-${change.noteKey}`);
    textLabel.textContent = "Your note";
    const textArea = document.createElement("textarea");
    textArea.setAttribute("id", `note-text-${change.noteKey}`);
    textArea.setAttribute("rows", "3");
    textArea.setAttribute("placeholder", "Why does this change matter?");
    textGroup.appendChild(textLabel);
    textGroup.appendChild(textArea);
    form.appendChild(textGroup);

    const flagGroup = document.createElement("div");
    flagGroup.classList.add("form-group");
    const flagLabel = document.createElement("label");
    flagLabel.setAttribute("for", `note-flag-${change.noteKey}`);
    flagLabel.textContent = "Flag";
    const flagSelect = createFlagSelect(`note-flag-${change.noteKey}`);
    flagGroup.appendChild(flagLabel);
    flagGroup.appendChild(flagSelect);
    form.appendChild(flagGroup);

    const saveButton = document.createElement("button");
    saveButton.setAttribute("type", "submit");
    saveButton.classList.add("btn");
    saveButton.classList.add("btn-primary");
    saveButton.textContent = "Save note";
    form.appendChild(saveButton);

    const errorText = document.createElement("p");
    errorText.classList.add("error-message");
    form.appendChild(errorText);

    form.addEventListener("submit", function (event) {
        event.preventDefault();

        const noteText = textArea.value.trim();

        if (noteText === "") {
            errorText.textContent = "Please write a note before saving.";
            return;
        }

        // The note keeps what it needs to show up on the Notes page later
        const note = {
            id: nextNoteId,
            changeKey: change.noteKey,
            ticker: change.ticker,
            title: change.title,
            status: change.status,
            compareUrl: change.compareUrl,
            text: noteText,
            important: flagSelect.value === "important"
        };
        nextNoteId += 1;
        notes.push(note);
        saveNotes();

        notesBox.appendChild(createNoteItem(note));

        // Clear and close the form so it is ready for the next note
        errorText.textContent = "";
        form.reset();
        form.classList.add("hidden");
        noteButton.textContent = "+ Note";
        noteButton.setAttribute("aria-expanded", "false");
    });

    return form;
}

// Builds one color-coded change row: label, title, both years side by
// side, any saved notes, and the "+ Note" button and form.
// The status class (e.g. "change-new") sets the color and is also what the
// filter buttons look for.
function createChangeRow(change, olderLabel, newerLabel) {
    const row = document.createElement("article");
    row.classList.add("change-row");
    row.classList.add(`change-${change.status}`);

    const header = document.createElement("div");
    header.classList.add("change-header");
    header.appendChild(createBadge(getStatusLabel(change.status), `badge-${change.status}`));

    const title = document.createElement("h3");
    title.textContent = change.title;
    header.appendChild(title);

    const noteButton = document.createElement("button");
    noteButton.setAttribute("type", "button");
    noteButton.setAttribute("aria-expanded", "false");
    noteButton.classList.add("btn");
    noteButton.classList.add("btn-secondary");
    noteButton.classList.add("note-btn");
    noteButton.textContent = "+ Note";
    header.appendChild(noteButton);

    row.appendChild(header);

    const sides = document.createElement("div");
    sides.classList.add("change-sides");
    sides.appendChild(createChangeSide(olderLabel, change.oldText));
    sides.appendChild(createChangeSide(newerLabel, change.newText));
    row.appendChild(sides);

    // Show notes already saved for this change
    const notesBox = document.createElement("div");
    notesBox.classList.add("change-notes");
    notes.forEach(function (note) {
        if (note.changeKey === change.noteKey) {
            notesBox.appendChild(createNoteItem(note));
        }
    });
    row.appendChild(notesBox);

    const noteForm = createNoteForm(change, notesBox, noteButton);
    row.appendChild(noteForm);

    // "+ Note" opens and closes this row's form
    noteButton.addEventListener("click", function () {
        noteForm.classList.toggle("hidden");

        if (noteForm.classList.contains("hidden")) {
            noteButton.textContent = "+ Note";
            noteButton.setAttribute("aria-expanded", "false");
        } else {
            noteButton.textContent = "Close";
            noteButton.setAttribute("aria-expanded", "true");
        }
    });

    return row;
}

const changeList = document.getElementById("change-list");
const compareTitle = document.getElementById("compare-title");
const companyPicker = document.getElementById("company-picker");

// Shows only rows whose status matches the clicked filter ("all" shows every row)
function applyFilter(status) {
    const rows = document.querySelectorAll(".change-row");

    rows.forEach(function (row) {
        if (status === "all" || row.classList.contains(`change-${status}`)) {
            row.classList.remove("hidden");
        } else {
            row.classList.add("hidden");
        }
    });
}

// Wires up the All / New / Removed / Edited buttons
function setupFilterButtons() {
    const filters = [
        { buttonId: "filter-all", status: "all" },
        { buttonId: "filter-new", status: "new" },
        { buttonId: "filter-removed", status: "removed" },
        { buttonId: "filter-edited", status: "edited" }
    ];
    const filterButtons = document.querySelectorAll(".filter-btn");

    filters.forEach(function (filter) {
        const button = document.getElementById(filter.buttonId);

        if (!button) {
            return;
        }

        button.addEventListener("click", function () {
            applyFilter(filter.status);

            // Move the highlight to the clicked button
            filterButtons.forEach(function (otherButton) {
                otherButton.classList.remove("active-filter");
                otherButton.setAttribute("aria-pressed", "false");
            });
            button.classList.add("active-filter");
            button.setAttribute("aria-pressed", "true");
        });
    });
}

// Asks the backend to download both 10-Ks and compare their Risk Factors,
// then shows one row per change.
async function showSECComparePage(ticker, name, newer, older) {
    compareTitle.textContent = `${name} (${ticker}): ${newer} vs ${older} report`;
    document.title = `RiskWatch | Compare ${ticker}`;

    // The company dropdown is not used (companies come from Search)
    if (companyPicker) {
        companyPicker.classList.add("hidden");
    }

    const status = document.createElement("p");
    status.textContent = "Downloading and comparing the reports. This can take a few seconds...";
    changeList.appendChild(status);

    try {
        const url =
            `${API}/api/sec/compare?ticker=${encodeURIComponent(ticker)}` +
            `&newer=${encodeURIComponent(newer)}&older=${encodeURIComponent(older)}`;

        const response = await fetch(url);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Comparison failed");
        }

        status.remove();

        const compareUrl =
            `compare.html?ticker=${encodeURIComponent(ticker)}` +
            `&name=${encodeURIComponent(name)}` +
            `&newer=${encodeURIComponent(newer)}` +
            `&older=${encodeURIComponent(older)}`;

        const counts = { new: 0, removed: 0, edited: 0, unchanged: 0 };

        data.changes.forEach(function (change) {
            counts[change.status] += 1;

            // Notes are tied to this company, this pair of years, and this change
            change.noteKey = `${ticker}-${older}-${newer}-${change.id}`;
            change.compareUrl = compareUrl;

            changeList.appendChild(
                createChangeRow(change, `${older} report (older)`, `${newer} report (newer)`)
            );
        });

        document.getElementById("count-new").textContent = counts.new;
        document.getElementById("count-removed").textContent = counts.removed;
        document.getElementById("count-edited").textContent = counts.edited;
        document.getElementById("count-unchanged").textContent = counts.unchanged;

        if (data.changes.length === 0) {
            const empty = document.createElement("p");
            empty.textContent = "No risk paragraphs were found to compare.";
            changeList.appendChild(empty);
        }

        setupFilterButtons();
    } catch (error) {
        console.error("SEC compare error:", error);
        status.textContent = error.message || "Could not compare those reports right now.";
    }
}

// Shown when the Compare page is opened without a company and two years
// (for example from the nav link)
function showCompareEmpty() {
    if (companyPicker) {
        companyPicker.classList.add("hidden");
    }

    const message = document.createElement("p");
    message.textContent = "Open a company from Search, pick two report years, and click Compare. ";

    const searchLink = document.createElement("a");
    searchLink.textContent = "Go to Search";
    searchLink.setAttribute("href", "search.html");
    searchLink.classList.add("btn");
    searchLink.classList.add("btn-secondary");

    changeList.appendChild(message);
    changeList.appendChild(searchLink);
}

if (changeList && compareTitle) {
    // Arrives as ?ticker=...&name=...&newer=...&older=...
    const compareParams = new URLSearchParams(window.location.search);
    const compareTicker = compareParams.get("ticker");
    const compareNewer = compareParams.get("newer");
    const compareOlder = compareParams.get("older");

    if (compareTicker && compareNewer && compareOlder) {
        showSECComparePage(
            compareTicker,
            compareParams.get("name") || compareTicker,
            compareNewer,
            compareOlder
        );
    } else {
        showCompareEmpty();
    }
}

// =========================================================================
// Watchlist & Notes page (watchlist.html): Watchlist section
// =========================================================================

const watchlistBody = document.getElementById("watchlist-body");
const watchlistTable = document.getElementById("watchlist-table");
const watchlistEmpty = document.getElementById("watchlist-empty");
const watchlistAddForm = document.getElementById("watchlist-add-form");

// Builds the Remove button for a watchlist row.
// Deletes the row from the database, then redraws the table.
function createRemoveButton(ticker) {
    const removeButton = document.createElement("button");
    removeButton.setAttribute("type", "button");
    removeButton.classList.add("btn");
    removeButton.classList.add("btn-danger");
    removeButton.textContent = "Remove";

    removeButton.addEventListener("click", async function () {
        removeButton.disabled = true;

        try {
            await removeFromWatchlist(ticker);
        } catch (error) {
            console.error("Remove error:", error);
        }

        showWatchlist();
    });

    return removeButton;
}

// Finds the company name in a saved watchlist row. Depending on how the
// database table was built, the column may be called name, title, etc.
function getSavedName(saved) {
    return saved.name || saved.title || saved.company_name || saved.companyName || saved.ticker;
}

// Builds one table row for a saved company
function createWatchlistRow(saved) {
    const row = document.createElement("tr");

    const savedName = getSavedName(saved);
    const href =
        `company.html?ticker=${encodeURIComponent(saved.ticker)}` +
        `&name=${encodeURIComponent(savedName)}`;

    const nameCell = document.createElement("td");
    const nameLink = document.createElement("a");
    nameLink.textContent = `${savedName} (${saved.ticker})`;
    nameLink.setAttribute("href", href);
    nameCell.appendChild(nameLink);
    row.appendChild(nameCell);

    const infoCell = document.createElement("td");
    const addedDate = new Date(saved.added_at);
    infoCell.textContent = Number.isNaN(addedDate.getTime())
        ? "SEC filer"
        : `Added ${addedDate.toLocaleDateString()}`;
    row.appendChild(infoCell);

    // Spare column (kept so the table lines up with its headings)
    row.appendChild(document.createElement("td"));

    const actionsCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.classList.add("table-actions");

    const openLink = document.createElement("a");
    openLink.textContent = "View reports";
    openLink.setAttribute("href", href);
    openLink.classList.add("btn");
    openLink.classList.add("btn-secondary");
    actions.appendChild(openLink);

    actions.appendChild(createRemoveButton(saved.ticker));
    actionsCell.appendChild(actions);
    row.appendChild(actionsCell);

    return row;
}

// Redraws the table from the database (GET /watchlist). Called on page load
// and after every remove, so the page always matches the database.
async function showWatchlist() {
    const rows = await loadWatchlist();

    watchlistBody.textContent = "";

    rows.forEach(function (saved) {
        watchlistBody.appendChild(createWatchlistRow(saved));
    });

    // Swap the table for a friendly message when nothing is left
    if (rows.length === 0) {
        watchlistTable.classList.add("hidden");
        watchlistEmpty.classList.remove("hidden");
    } else {
        watchlistTable.classList.remove("hidden");
        watchlistEmpty.classList.add("hidden");
    }
}

if (watchlistBody && watchlistTable && watchlistEmpty) {
    // Companies are added from their own page, so the sample-company
    // "Add a company" form is not needed
    if (watchlistAddForm) {
        watchlistAddForm.classList.add("hidden");
    }

    showWatchlist();
}

// =========================================================================
// Watchlist & Notes page (watchlist.html): Notes section
// =========================================================================

const addNoteForm = document.getElementById("add-note-form");
const noteChangeSelect = document.getElementById("note-change");
const noteTextInput = document.getElementById("note-text");
const noteFlagSelect = document.getElementById("note-flag");
const noteError = document.getElementById("note-error");
const notesList = document.getElementById("notes-list");
const notesSummary = document.getElementById("notes-summary");

// The id of the note being edited right now, or null if none.
// Only one note can be in edit mode at a time.
let editingNoteId = null;

// Builds the small form that replaces a note's text while editing it
function createNoteEditForm(note) {
    const form = document.createElement("form");
    form.classList.add("note-edit-form");
    form.setAttribute("novalidate", "");

    const textGroup = document.createElement("div");
    textGroup.classList.add("form-group");
    const textLabel = document.createElement("label");
    textLabel.setAttribute("for", `edit-text-${note.id}`);
    textLabel.textContent = "Edit note";
    const textArea = document.createElement("textarea");
    textArea.setAttribute("id", `edit-text-${note.id}`);
    textArea.setAttribute("rows", "3");
    textArea.value = note.text;
    textGroup.appendChild(textLabel);
    textGroup.appendChild(textArea);
    form.appendChild(textGroup);

    const flagGroup = document.createElement("div");
    flagGroup.classList.add("form-group");
    const flagLabel = document.createElement("label");
    flagLabel.setAttribute("for", `edit-flag-${note.id}`);
    flagLabel.textContent = "Flag";
    const flagSelect = createFlagSelect(`edit-flag-${note.id}`);
    if (note.important) {
        flagSelect.value = "important";
    }
    flagGroup.appendChild(flagLabel);
    flagGroup.appendChild(flagSelect);
    form.appendChild(flagGroup);

    const actions = document.createElement("div");
    actions.classList.add("note-actions");

    const saveButton = document.createElement("button");
    saveButton.setAttribute("type", "submit");
    saveButton.classList.add("btn");
    saveButton.classList.add("btn-primary");
    saveButton.textContent = "Save";
    actions.appendChild(saveButton);

    const cancelButton = document.createElement("button");
    cancelButton.setAttribute("type", "button");
    cancelButton.classList.add("btn");
    cancelButton.classList.add("btn-secondary");
    cancelButton.textContent = "Cancel";
    actions.appendChild(cancelButton);

    form.appendChild(actions);

    const errorText = document.createElement("p");
    errorText.classList.add("error-message");
    form.appendChild(errorText);

    // Save: update the note object itself, then leave edit mode
    form.addEventListener("submit", function (event) {
        event.preventDefault();

        const newText = textArea.value.trim();
        if (newText === "") {
            errorText.textContent = "A note can't be empty. Use Delete to remove it instead.";
            return;
        }

        note.text = newText;
        note.important = flagSelect.value === "important";
        saveNotes();
        editingNoteId = null;
        showNotes();
    });

    // Cancel: leave edit mode without changing anything
    cancelButton.addEventListener("click", function () {
        editingNoteId = null;
        showNotes();
    });

    return form;
}

// Builds one note card: which change it is about, the note, and buttons.
// If this note is being edited, the edit form shows instead of the text.
function createNoteCard(note) {
    const card = document.createElement("article");
    card.classList.add("note-card");

    const header = document.createElement("div");
    header.classList.add("note-card-header");

    if (note.status) {
        header.appendChild(createBadge(getStatusLabel(note.status), `badge-${note.status}`));
    }

    const title = document.createElement("h3");
    title.textContent = note.title
        ? `${note.ticker}: ${note.title}`
        : "General note";
    header.appendChild(title);

    if (note.important) {
        header.appendChild(createBadge("Important", "badge-important"));
    }
    card.appendChild(header);

    if (note.id === editingNoteId) {
        card.appendChild(createNoteEditForm(note));
        return card;
    }

    const text = document.createElement("p");
    text.textContent = note.text;
    card.appendChild(text);

    const actions = document.createElement("div");
    actions.classList.add("note-actions");

    if (note.compareUrl) {
        const viewLink = document.createElement("a");
        viewLink.textContent = "View change";
        viewLink.setAttribute("href", note.compareUrl);
        viewLink.classList.add("btn");
        viewLink.classList.add("btn-secondary");
        actions.appendChild(viewLink);
    }

    const editButton = document.createElement("button");
    editButton.setAttribute("type", "button");
    editButton.classList.add("btn");
    editButton.classList.add("btn-secondary");
    editButton.textContent = "Edit";
    actions.appendChild(editButton);

    const deleteButton = document.createElement("button");
    deleteButton.setAttribute("type", "button");
    deleteButton.classList.add("btn");
    deleteButton.classList.add("btn-danger");
    deleteButton.textContent = "Delete";
    actions.appendChild(deleteButton);

    card.appendChild(actions);

    editButton.addEventListener("click", function () {
        editingNoteId = note.id;
        showNotes();
    });

    // indexOf finds this exact note object in the array so splice can remove it
    deleteButton.addEventListener("click", function () {
        const position = notes.indexOf(note);
        notes.splice(position, 1);
        saveNotes();
        showNotes();
    });

    return card;
}

// Redraws every note card from the notes array, plus the count line.
function showNotes() {
    notesList.textContent = "";
    let importantCount = 0;

    notes.forEach(function (note) {
        notesList.appendChild(createNoteCard(note));
        if (note.important) {
            importantCount += 1;
        }
    });

    if (notes.length === 0) {
        notesSummary.textContent = "No notes yet. Add one above, or with \"+ Note\" on the Compare page.";
    } else {
        notesSummary.textContent = `${notes.length} note(s) · ${importantCount} marked important`;
    }
}

if (addNoteForm && notesList && notesSummary) {
    // Notes about a specific change are written on the Compare page.
    // This form adds a general note.
    if (noteChangeSelect) {
        const option = document.createElement("option");
        option.setAttribute("value", "general");
        option.textContent = "General note (not tied to a change)";
        noteChangeSelect.appendChild(option);
    }

    showNotes();

    addNoteForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const noteText = noteTextInput.value.trim();
        if (noteText === "") {
            noteError.textContent = "Please write a note before saving.";
            return;
        }

        notes.push({
            id: nextNoteId,
            changeKey: null,
            ticker: "",
            title: "",
            status: "",
            compareUrl: "",
            text: noteText,
            important: noteFlagSelect.value === "important"
        });
        nextNoteId += 1;
        saveNotes();

        noteError.textContent = "";
        addNoteForm.reset();
        showNotes();
    });
}

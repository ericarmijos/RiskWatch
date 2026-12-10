const API = "http://localhost:3000";

const navToggle = document.getElementById("nav-toggle");
const navLinks = document.getElementById("nav-links");

if (navToggle && navLinks) {
    navToggle.addEventListener("click", function () {
        navLinks.classList.toggle("show");

        const isOpen = navLinks.classList.contains("show");
        navToggle.setAttribute("aria-expanded", isOpen);
    });
}

const yearSpan = document.getElementById("year");

if (yearSpan) {
    yearSpan.textContent = new Date().getFullYear();
}

// =========================================================================
// Shared helpers (used by more than one page)
// =========================================================================

function createBadge(text, className) {
    const badge = document.createElement("span");
    badge.classList.add("badge");
    badge.classList.add(className);
    badge.textContent = text;
    return badge;
}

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

let notes = [];

async function loadNotes() {
    try {
        const response = await fetch(`${API}/api/notes`);
        if (!response.ok) {
            return [];
        }
        return await response.json();
    } catch (error) {
        console.error("Notes load error:", error);
        return [];
    }
}

const notesLoaded = loadNotes().then(function (rows) {
    notes = rows;
});

function saveNote(text) {
    return fetch(`${API}/api/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text })
    });
}

function addChangeLabel(ticker, title, status, text) {
    return `[${ticker}: ${title} (${getStatusLabel(status)})] ${text}`;
}

const CHANGES_KEY = "riskwatch-recent-changes";

function loadRememberedChanges() {
    try {
        const saved = JSON.parse(localStorage.getItem(CHANGES_KEY) || "[]");
        return Array.isArray(saved) ? saved : [];
    } catch (error) {
        console.error("Could not read remembered changes:", error);
        return [];
    }
}

function rememberChanges(comparison) {
    try {
        const others = loadRememberedChanges().filter(function (item) {
            return item.compareUrl !== comparison.compareUrl;
        });
        localStorage.setItem(CHANGES_KEY, JSON.stringify([comparison].concat(others).slice(0, 5)));
    } catch (error) {
        console.error("Could not remember changes:", error);
    }
}

function updateNote(id, text) {
    return fetch(`${API}/api/notes/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text })
    });
}

function deleteNote(id) {
    return fetch(`${API}/api/notes/${encodeURIComponent(id)}`, {
        method: "DELETE"
    });
}

async function loadWatchlist() {
    try {
        const response = await fetch(`${API}/api/watchlist`);
        if (!response.ok) {
            return [];
        }
        return await response.json();
    } catch (error) {
        console.error("Watchlist load error:", error);
        return [];
    }
}

function saveToWatchlist(ticker, name) {
    return fetch(`${API}/api/watchlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            ticker: ticker,
            title: name,
            added_at: new Date().toISOString()
        })
    });
}

function removeFromWatchlist(ticker) {
    return fetch(`${API}/api/watchlist/${encodeURIComponent(ticker)}`, {
        method: "DELETE"
    });
}

// =========================================================================
// Home page (index.html)
// =========================================================================

const recentCards = document.getElementById("recent-cards");

async function fillWatchlistCard(saved, name, detailsElement, actionsElement) {
    try {
        const response = await fetch(`${API}/api/sec/filings?ticker=${encodeURIComponent(saved.ticker)}`);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Filings lookup failed");
        }

        const filings = data.filings || [];
        const reportWord = filings.length === 1 ? "annual report" : "annual reports";

        detailsElement.textContent = filings.length === 0
            ? "No annual reports found"
            : `${filings.length} ${reportWord} · Latest: ${filings[0].year}`;

        if (filings.length >= 2) {
            const compareLink = document.createElement("a");
            compareLink.textContent = "Compare latest two";
            compareLink.setAttribute(
                "href",
                `compare.html?ticker=${encodeURIComponent(saved.ticker)}` +
                `&name=${encodeURIComponent(name)}` +
                `&newer=${encodeURIComponent(filings[0].year)}` +
                `&older=${encodeURIComponent(filings[1].year)}`
            );
            compareLink.classList.add("btn");
            compareLink.classList.add("btn-primary");
            actionsElement.appendChild(compareLink);
        }
    } catch (error) {
        console.error("Watchlist card error:", error);
        detailsElement.textContent = "SEC filer";
    }
}

function createWatchlistCard(saved, lookUp) {
    const name = getSavedName(saved);
    const companyHref =
        `company.html?ticker=${encodeURIComponent(saved.ticker)}` +
        `&name=${encodeURIComponent(name)}`;

    const card = document.createElement("article");
    card.classList.add("company-card");

    const heading = document.createElement("h3");
    const nameLink = document.createElement("a");
    nameLink.textContent = `${name} (${saved.ticker})`;
    nameLink.setAttribute("href", companyHref);
    heading.appendChild(nameLink);
    card.appendChild(heading);

    const details = document.createElement("p");
    details.classList.add("card-meta");
    details.textContent = lookUp ? "Loading reports..." : "SEC filer";
    card.appendChild(details);

    const actions = document.createElement("div");
    actions.classList.add("table-actions");

    const viewLink = document.createElement("a");
    viewLink.textContent = "View reports";
    viewLink.setAttribute("href", companyHref);
    viewLink.classList.add("btn");
    viewLink.classList.add("btn-secondary");
    actions.appendChild(viewLink);

    card.appendChild(actions);

    if (lookUp) {
        fillWatchlistCard(saved, name, details, actions);
    }

    return card;
}

async function showHomeWatchlist() {
    const rows = await loadWatchlist();

    recentCards.textContent = "";

    if (rows.length === 0) {
        const message = document.createElement("p");
        message.textContent = "Your watchlist is empty. Search for a company and click \"+ Add to Watchlist\" on its page. ";

        const searchLink = document.createElement("a");
        searchLink.textContent = "Go to Search";
        searchLink.setAttribute("href", "search.html");
        searchLink.classList.add("btn");
        searchLink.classList.add("btn-secondary");

        recentCards.appendChild(message);
        recentCards.appendChild(searchLink);
        return;
    }

    rows.forEach(function (saved, index) {
        recentCards.appendChild(createWatchlistCard(saved, index < 8));
    });
}

if (recentCards) {
    showHomeWatchlist();
}

// =========================================================================
// Search page (search.html)
// =========================================================================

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

let secSearchRequest = 0;

async function showSECResults(searchTerm) {
    const requestNumber = ++secSearchRequest;

    const query = searchTerm.trim();

    if (query.length < 2) {
        const old = document.getElementById("sec-results-section");
        if (old) old.remove();
        if (resultCount) resultCount.textContent = "";
        return;
    }

    const results = await searchSECCompanies(query);

    if (requestNumber !== secSearchRequest) return;

    const old = document.getElementById("sec-results-section");
    if (old) old.remove();

    const section = document.createElement("section");
    section.setAttribute("id", "sec-results-section");

    const heading = document.createElement("h2");
    heading.textContent = "SEC Results";
    section.appendChild(heading);

    const list = document.createElement("ul");
    list.setAttribute("id", "sec-results");
    list.className = "search-results";
    section.appendChild(list);

    if (results.length === 0) {
        const message = document.createElement("p");
        message.textContent = `No SEC companies found for "${query}".`;
        section.appendChild(message);
    } else {
        results.forEach(function (company) {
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

    if (startingQuery.length >= 2) {
        showSECResults(startingQuery);
    }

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

async function updateWatchlistButton(ticker) {
    const rows = await loadWatchlist();
    const onList = rows.some(function (saved) {
        return saved.ticker === ticker;
    });

    watchlistButton.textContent = onList ? "✓ On Watchlist" : "+ Add to Watchlist";
}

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

function fillYearSelect(select, reports) {
    reports.forEach(function (report) {
        const option = document.createElement("option");
        option.setAttribute("value", report.year);
        option.textContent = report.year;
        select.appendChild(option);
    });
}

function formatFiledDate(dateText) {
    const date = new Date(`${dateText}T00:00:00`);
    return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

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
    let displayName = name || ticker;

    companyName.textContent = `${displayName} (${ticker})`;
    companyMeta.textContent = "Loading annual reports...";
    document.title = `RiskWatch | ${displayName}`;

    setupWatchlistButton(ticker, function () {
        return displayName;
    });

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

    let filings = [];

    try {
        const response = await fetch(`${API}/api/sec/filings?ticker=${encodeURIComponent(ticker)}`);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Filings lookup failed");
        }

        filings = data.filings || [];

        if (!name && data.company) {
            displayName = data.company;
            companyName.textContent = `${displayName} (${ticker})`;
            document.title = `RiskWatch | ${displayName}`;
        }
    } catch (error) {
        console.error("Filings error:", error);
        companyMeta.textContent = error.message === "Company not found"
            ? "Company not found. Check the ticker and try again."
            : "Annual reports are not available right now.";
        return;
    }

    companyMeta.textContent = `Annual reports on file: ${filings.length}`;

    filings.forEach(function (filing) {
        reportList.appendChild(createSECReportItem(filing));
    });

    fillYearSelect(newerSelect, filings);
    fillYearSelect(olderSelect, filings);

    if (filings.length > 1) {
        newerSelect.value = filings[0].year;
        olderSelect.value = filings[1].year;
    }
}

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
// Compare page (compare.html)
// =========================================================================

function createNoteItem(note) {
    const item = document.createElement("div");
    item.classList.add("note-item");

    const text = document.createElement("p");
    text.textContent = note.text;
    item.appendChild(text);

    return item;
}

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

function createNoteForm(change, notesBox, noteButton) {
    const form = document.createElement("form");
    form.classList.add("note-form");
    form.classList.add("hidden");
    form.setAttribute("novalidate", "");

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

    const saveButton = document.createElement("button");
    saveButton.setAttribute("type", "submit");
    saveButton.classList.add("btn");
    saveButton.classList.add("btn-primary");
    saveButton.textContent = "Save note";
    form.appendChild(saveButton);

    const errorText = document.createElement("p");
    errorText.classList.add("error-message");
    form.appendChild(errorText);

    form.addEventListener("submit", async function (event) {
        event.preventDefault();

        const noteText = textArea.value.trim();

        if (noteText === "") {
            errorText.textContent = "Please write a note before saving.";
            return;
        }

        let note;

        try {
            const response = await saveNote(
                addChangeLabel(change.ticker, change.title, change.status, noteText)
            );

            if (!response.ok) {
                throw new Error(`status ${response.status}`);
            }

            note = await response.json();
        } catch (error) {
            console.error("Save note error:", error);
            errorText.textContent = `Could not save the note (${error.message}).`;
            return;
        }

        notes.push(note);
        notesBox.appendChild(createNoteItem({ text: noteText }));

        errorText.textContent = "";
        form.reset();
        form.classList.add("hidden");
        noteButton.textContent = "+ Note";
        noteButton.setAttribute("aria-expanded", "false");
    });

    return form;
}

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

    const notesBox = document.createElement("div");
    notesBox.classList.add("change-notes");
    row.appendChild(notesBox);

    const noteForm = createNoteForm(change, notesBox, noteButton);
    row.appendChild(noteForm);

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
const companySelect = document.getElementById("company-select");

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

            filterButtons.forEach(function (otherButton) {
                otherButton.classList.remove("active-filter");
                otherButton.setAttribute("aria-pressed", "false");
            });
            button.classList.add("active-filter");
            button.setAttribute("aria-pressed", "true");
        });
    });
}

async function setupCompanyPicker(currentTicker, currentName) {
    if (!companyPicker || !companySelect) {
        return;
    }

    const submitButton = companyPicker.querySelector("button[type='submit']");
    const saved = await loadWatchlist();

    companySelect.textContent = "";

    const blankOption = document.createElement("option");
    blankOption.setAttribute("value", "");
    blankOption.textContent = "";
    companySelect.appendChild(blankOption);

    saved.forEach(function (row) {
        const option = document.createElement("option");
        option.setAttribute("value", row.ticker);
        option.setAttribute("data-name", getSavedName(row));
        option.textContent = `${getSavedName(row)} (${row.ticker})`;
        companySelect.appendChild(option);
    });

    if (currentTicker) {
        if (!saved.some(function (row) { return row.ticker === currentTicker; })) {
            const option = document.createElement("option");
            option.setAttribute("value", currentTicker);
            option.setAttribute("data-name", currentName || currentTicker);
            option.textContent = `${currentName || currentTicker} (${currentTicker})`;
            companySelect.appendChild(option);
        }
        companySelect.value = currentTicker;
    }

    if (companySelect.options.length === 1) {
        blankOption.textContent = "No companies on your watchlist yet";
        companySelect.setAttribute("disabled", "");
        if (submitButton) submitButton.setAttribute("disabled", "");
        return;
    }

    companySelect.removeAttribute("disabled");
    if (submitButton) submitButton.removeAttribute("disabled");

    const message = document.createElement("p");
    message.classList.add("error-message");
    companyPicker.appendChild(message);

    companyPicker.addEventListener("submit", async function (event) {
        event.preventDefault();

        const chosen = companySelect.options[companySelect.selectedIndex];
        const ticker = chosen.value;
        const name = chosen.getAttribute("data-name") || ticker;

        if (ticker === "") {
            message.textContent = "Please choose a company first.";
            return;
        }

        message.textContent = "Looking up reports...";
        if (submitButton) submitButton.setAttribute("disabled", "");

        try {
            const response = await fetch(`${API}/api/sec/filings?ticker=${encodeURIComponent(ticker)}`);
            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Filings lookup failed");
            }

            const years = (data.filings || []).map(function (filing) {
                return filing.year;
            });

            if (years.length < 2) {
                message.textContent = `${name} needs at least two annual reports to compare.`;
            } else {
                window.location.href =
                    `compare.html?ticker=${encodeURIComponent(ticker)}` +
                    `&name=${encodeURIComponent(name)}` +
                    `&newer=${encodeURIComponent(years[0])}` +
                    `&older=${encodeURIComponent(years[1])}`;
                return;
            }
        } catch (error) {
            console.error("Company picker error:", error);
            message.textContent = error.message || "Could not look up that company.";
        }

        if (submitButton) submitButton.removeAttribute("disabled");
    });
}

async function showSECComparePage(ticker, name, newer, older) {
    compareTitle.textContent = `${name} (${ticker}): ${newer} vs ${older} report`;
    document.title = `RiskWatch | Compare ${ticker}`;

    setupCompanyPicker(ticker, name);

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

            change.noteKey = `${ticker}-${older}-${newer}-${change.id}`;

            changeList.appendChild(
                createChangeRow(change, `${older} report (older)`, `${newer} report (newer)`)
            );
        });

        rememberChanges({
            ticker: ticker,
            name: name,
            newer: newer,
            older: older,
            compareUrl: compareUrl,
            changes: data.changes
                .filter(function (change) {
                    return change.status !== "unchanged";
                })
                .map(function (change) {
                    return { noteKey: change.noteKey, title: change.title, status: change.status };
                })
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

function showCompareEmpty() {
    setupCompanyPicker(null, null);

    const message = document.createElement("p");
    message.textContent = "Pick a company from your watchlist above, or open one from Search and choose two report years. ";

    const searchLink = document.createElement("a");
    searchLink.textContent = "Go to Search";
    searchLink.setAttribute("href", "search.html");
    searchLink.classList.add("btn");
    searchLink.classList.add("btn-secondary");

    changeList.appendChild(message);
    changeList.appendChild(searchLink);
}

if (changeList && compareTitle) {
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

function getSavedName(saved) {
    return saved.title || saved.ticker;
}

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
        : addedDate.toLocaleDateString();
    row.appendChild(infoCell);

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

async function showWatchlist() {
    const rows = await loadWatchlist();

    watchlistBody.textContent = "";

    rows.forEach(function (saved) {
        watchlistBody.appendChild(createWatchlistRow(saved));
    });

    if (rows.length === 0) {
        watchlistTable.classList.add("hidden");
        watchlistEmpty.classList.remove("hidden");
    } else {
        watchlistTable.classList.remove("hidden");
        watchlistEmpty.classList.add("hidden");
    }
}

if (watchlistBody && watchlistTable && watchlistEmpty) {
    showWatchlist();
}

// =========================================================================
// Watchlist & Notes page (watchlist.html): Notes section
// =========================================================================

const addNoteForm = document.getElementById("add-note-form");
const noteChangeSelect = document.getElementById("note-change");
const noteTextInput = document.getElementById("note-text");
const noteError = document.getElementById("note-error");
const notesList = document.getElementById("notes-list");
const notesSummary = document.getElementById("notes-summary");

let editingNoteId = null;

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

    form.addEventListener("submit", async function (event) {
        event.preventDefault();

        const newText = textArea.value.trim();
        if (newText === "") {
            errorText.textContent = "A note can't be empty. Use Delete to remove it instead.";
            return;
        }

        try {
            const response = await updateNote(note.id, newText);

            if (!response.ok) {
                throw new Error(`status ${response.status}`);
            }
        } catch (error) {
            console.error("Update note error:", error);
            errorText.textContent = `Could not save the change (${error.message}).`;
            return;
        }

        note.text = newText;
        editingNoteId = null;
        showNotes();
    });

    cancelButton.addEventListener("click", function () {
        editingNoteId = null;
        showNotes();
    });

    return form;
}

function createNoteCard(note) {
    const card = document.createElement("article");
    card.classList.add("note-card");

    const header = document.createElement("div");
    header.classList.add("note-card-header");

    const title = document.createElement("h3");
    title.textContent = "Note";
    header.appendChild(title);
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

    deleteButton.addEventListener("click", async function () {
        deleteButton.disabled = true;

        try {
            const response = await deleteNote(note.id);

            if (!response.ok && response.status !== 404) {
                throw new Error(`status ${response.status}`);
            }
        } catch (error) {
            console.error("Delete note error:", error);
            deleteButton.disabled = false;
            return;
        }

        const position = notes.indexOf(note);
        notes.splice(position, 1);
        showNotes();
    });

    return card;
}

function showNotes() {
    notesList.textContent = "";

    notes.forEach(function (note) {
        notesList.appendChild(createNoteCard(note));
    });

    if (notes.length === 0) {
        notesSummary.textContent = "No notes yet. Add one above, or with \"+ Note\" on the Compare page.";
    } else {
        notesSummary.textContent = `${notes.length} note(s)`;
    }
}

if (addNoteForm && notesList && notesSummary) {
    const changeLookup = {};

    if (noteChangeSelect) {
        const remembered = loadRememberedChanges();
        noteChangeSelect.textContent = "";

        const generalOption = document.createElement("option");
        generalOption.setAttribute("value", "general");
        generalOption.textContent = "General note (not tied to a change)";
        noteChangeSelect.appendChild(generalOption);

        remembered.forEach(function (comparison) {
            const group = document.createElement("optgroup");
            group.setAttribute(
                "label",
                `${comparison.name} (${comparison.ticker}): ${comparison.newer} vs ${comparison.older}`
            );

            comparison.changes.forEach(function (change) {
                changeLookup[change.noteKey] = {
                    changeKey: change.noteKey,
                    ticker: comparison.ticker,
                    title: change.title,
                    status: change.status,
                    compareUrl: comparison.compareUrl
                };

                const option = document.createElement("option");
                option.setAttribute("value", change.noteKey);
                option.textContent =
                    `${comparison.ticker}: ${change.title} (${getStatusLabel(change.status)})`;
                group.appendChild(option);
            });

            noteChangeSelect.appendChild(group);
        });
    }

    notesLoaded.then(showNotes);

    addNoteForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const noteText = noteTextInput.value.trim();
        if (noteText === "") {
            noteError.textContent = "Please write a note before saving.";
            return;
        }

        const picked = noteChangeSelect ? changeLookup[noteChangeSelect.value] : null;
        const finalText = picked
            ? addChangeLabel(picked.ticker, picked.title, picked.status, noteText)
            : noteText;

        try {
            const response = await saveNote(finalText);

            if (!response.ok) {
                throw new Error(`status ${response.status}`);
            }

            notes.push(await response.json());
        } catch (error) {
            console.error("Save note error:", error);
            noteError.textContent = `Could not save the note (${error.message}).`;
            return;
        }

        noteError.textContent = "";
        addNoteForm.reset();
        showNotes();
    });
}

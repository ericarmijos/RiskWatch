# RiskWatch

**See what changed in a company's risk factors from one annual report to the next.**

CSI 345 Web Software Development · Muhlenberg College · Fall 2026
Team Full-Stack Project · Milestone 4: Final Application

**Repository:** https://github.com/ericarmijos/RiskWatch

## Team Members

- Eric Armijos
- Cody Wallen
- Charley Madlock

## Project Description

Every public company files an annual report (Form 10-K) with the SEC. One section of it, Item 1A "Risk Factors," lists everything that could hurt the business. Most of that section is copied from the year before, so the risks that actually changed are easy to miss.

RiskWatch finds those changes. You search for any public company, pick two of its annual reports, and RiskWatch downloads both from the SEC, pulls out the Risk Factors section, and labels every risk as **new**, **removed**, **edited**, or **unchanged**. You can save companies to a watchlist and write notes about the changes that matter to you.

It is built for individual investors and students who want to know what changed in a company's risks without reading two long reports side by side.

## Major Features

| Feature | What it does |
|---|---|
| **Company search** | Search any company registered with the SEC by name or ticker |
| **Annual reports** | See every 10-K a company has filed and open the original report on sec.gov |
| **Risk comparison** | Compare the Risk Factors of two years, color-coded: green = new, red = removed, yellow = edited |
| **Summary and filters** | Counts of new, removed, edited, and unchanged risks, with All / New / Removed / Edited filters |
| **Watchlist** | Add and remove companies. Saved in the database, so it is still there after a refresh or restart |
| **Notes (full CRUD)** | Create, read, update, and delete notes, either general or tied to a specific risk change |

**Main user flow:** Home → search for a company → company page → add to watchlist and pick two years → compare → add a note → Watchlist & Notes page.

## Technologies Used

- **Frontend:** HTML, CSS, JavaScript (DOM, `fetch`, async/await). No frameworks.
- **Backend:** Node.js and Express, with `cors` and Express's JSON middleware
- **Database:** SQLite, using Node's built-in `node:sqlite` module
- **Data source:** SEC EDGAR public data (`company_tickers.json`, the submissions API, and the 10-K documents)

## Database Used

SQLite. The database files are created automatically in the `config/` folder the first time the server starts, so there is nothing to set up:

- `config/notes.db` holds the notes
- `config/watchlist.db` holds the watchlist

## Main Data Models

**watchlist** (`watchlist.db`)

| Column | Type | Meaning |
|---|---|---|
| id | INTEGER | Primary key |
| title | TEXT | Company name |
| ticker | TEXT | Stock ticker, e.g. AAPL |
| added_at | TEXT | Date the company was added |

**saved_notes** (`notes.db`)

| Column | Type | Meaning |
|---|---|---|
| id | INTEGER | Primary key |
| text | TEXT | The note. Notes about a specific change start with a label like `[AAPL: Tariffs (New)]` |

Company and report data is not stored in the database. It comes live from the SEC, and the company list, each company's filings, and each report's risk paragraphs are cached in memory while the server runs, so repeat lookups are instant and the app stays under the SEC's request limits.

## Instructions for Running the Application

**You need:** Node.js 22.13 or newer (check with `node -v`).

1. Clone or download this repository and open the folder in a terminal.
2. Install the dependencies:
   ```
   npm install
   ```
3. Start the server:
   ```
   npm start
   ```
   The terminal shows `Server running at http://localhost:3000`. Node may also print a warning that SQLite is experimental. That is normal.
4. Open **http://localhost:3000** in a browser.
5. The database files are created automatically on the first start. To start over with an empty watchlist and no notes, stop the server and delete the two `.db` files in `config/`.

**Using it:** type a company name or ticker in the search bar (for example "Apple" or "MSFT") → open the company → click **+ Add to Watchlist** → choose a newer and an older year → **Compare** → click **+ Note** on any change. The **Watchlist & Notes** page shows everything you saved.

The app must be opened through `http://localhost:3000` while the server is running. The search, reports, and comparison all go through the server.

## Routes / API Endpoints

| Method | Route | What it does |
|---|---|---|
| GET | `/api/sec/search?q=apple` | Search SEC companies by name or ticker (up to 20 results) |
| GET | `/api/sec/filings?ticker=AAPL` | A company's annual reports (10-Ks) |
| GET | `/api/sec/compare?ticker=AAPL&newer=2025&older=2024` | Compare the Risk Factors of two reports |
| GET | `/api/watchlist` | All saved companies |
| POST | `/api/watchlist` | Add a company (`title`, `ticker`, `added_at`) |
| DELETE | `/api/watchlist/:ticker` | Remove a company |
| GET | `/api/notes` | All notes |
| GET | `/api/notes/:id` | One note |
| POST | `/api/notes` | Create a note (`text`) |
| PUT | `/api/notes/:id` | Update a note (`text`) |
| DELETE | `/api/notes/:id` | Delete a note |

**Error handling:**

| Status | When |
|---|---|
| 400 | Missing or invalid input: empty note, invalid note id, missing watchlist fields, missing ticker, bad years, invalid JSON |
| 404 | Company, report, note, watchlist entry, or route not found |
| 409 | Company is already on the watchlist |
| 422 | The Risk Factors section could not be found in a report |
| 500 | SEC or server error |

The pages show a readable message for each of these instead of failing silently.

## Project Structure

The backend follows the routes → controllers → models pattern from class:

```
app.js                              Starts Express, middleware, routes, 404 and error handlers
config/dbConnect.js                 Opens the SQLite databases and creates the tables
routes/watchlistRoutes.js           /api/watchlist routes
routes/notesRoutes.js               /api/notes routes (full CRUD)
routes/secRoutes.js                 /api/sec routes
controllers/watchlistController.js  Validates watchlist requests and sends responses
controllers/notesController.js      Validates note requests and sends responses
controllers/secController.js        Search, filings, and compare requests
models/watchlistModel.js            Watchlist database queries
models/notesModel.js                Notes database queries
services/secService.js              Gets company lists, 10-Ks, and report text from the SEC
services/riskCompare.js             Finds the Risk Factors section and labels each change
index.html                  Home page: search and watchlist cards
search.html                 Search results
company.html                One company's reports, watchlist button, compare form
compare.html                Side-by-side changes, summary counts, filters, notes
watchlist.html              Watchlist table and Notes section
main.js                     Frontend JavaScript shared by every page
style.css                   One shared stylesheet
```

## Deployed URL

Not deployed. The app runs locally (see the instructions above). GitHub Pages can only host static files, so it cannot run the Express server or the database.

## Known Limitations

- **No login.** Everyone who uses the same server shares one watchlist and one set of notes.
- **The comparison matches paragraphs by shared words.** A risk that was heavily rewritten can show up as one "removed" and one "new" instead of "edited."
- **Some filings are formatted unusually.** If the Risk Factors section can't be found in a report, the page says so instead of comparing.
- **Depends on the SEC website.** Search and comparisons need an internet connection, and a comparison can take a few seconds the first time.
- **Comparison results are not saved.** They are cached in memory while the server runs and recalculated after a restart. A brand-new filing won't show up until the server is restarted.

## Future Improvements

- Login and user accounts so each person has their own watchlist and notes
- Save comparison results in the database
- Smarter matching for heavily reworded risks
- Group risks by category (cybersecurity, supply chain, regulation, and so on)
- Alerts when a company on the watchlist files a new annual report
- Deploy the app online

## AI Usage

**Tool used:** Claude (Anthropic), allowed under the course AI policy.

- **Milestone 2 (frontend prototype):** Claude Code generated the page shells, `style.css`, and `main.js` one step at a time from our proposal, the milestone instructions, and the lecture slides. We checked each step before moving on.
- **Milestones 3 and 4 (backend and database):** we used it to help connect the frontend to the backend and for debugging when we got stuck.
- **Final review:** we used it to check the project against the Milestone 4 requirements. It found and fixed a bug where adding a company to the watchlist from the website failed, added `package.json` so the app installs with `npm install`, organized the backend into controllers and services like the class example, added the 404 and error-handling middleware, removed unused files, and helped write this README.

The project idea, features, and user flow came from our Milestone 1 proposal. We tested every feature ourselves and can explain how the code works.

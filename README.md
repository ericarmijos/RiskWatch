# RiskWatch

**A map of what America's biggest companies are afraid of.**

[**Open the live map**](https://ericarmijos.github.io/RiskWatch/)

![The RiskWatch map: every dot is one risk from an annual report, colored by topic](docs/map.png)

Every year, public companies must list the risks that could hurt their business (Item 1A of Form 10-K). The lists are long, and most of the text is copied from the year before. RiskWatch reads them so you can:

- **Search by meaning.** Type "chips cannot be sold to China" and get the right paragraphs, even when no words match. The language model runs in your browser, so your search never leaves your computer.
- **See what is unusual.** Each risk shows how many other companies say something very close.
- **Read only what changed.** Two reports from the same company, compared word by word, with a flag when a risk goes from "could happen" to "has happened."

## How it works

```
SEC EDGAR ──> collect ──> embed ──> analyze ─────────> map, search, changes
                  │
                  ├─────> moves ──> stock_test ──────> does it matter for the stock?
                  └─────> years ─────────────────────> what companies started worrying about
```

| Step | File | What it does |
|---|---|---|
| Collect | `pipeline/collect.py`, `extract.py` | Downloads every annual report since 2014: Form 10-K for American companies, Form 20-F for foreign ones. Finds the risk section in many different page layouts. One shared speed limit keeps it under what the SEC allows. |
| Embed | `pipeline/embed.py` | Turns each paragraph into a 384-number vector with all-MiniLM-L6-v2 (int8, ONNX Runtime). |
| Analyze | `pipeline/analyze.py`, `topics.py` | Assigns one of 22 topics, counts close matches at other companies, and lays out the map with UMAP. |
| Compare | `pipeline/compare.py` | Matches paragraphs between two reports, half by shared words (TF-IDF) and half by meaning. |
| Stock test | `pipeline/moves.py`, `stock_test.py` | Tests whether companies that rewrite more of their risks do worse afterward. The rules were written first: [docs/stock-test.md](docs/stock-test.md). |
| Years | `pipeline/years.py` | Counts how many companies mention a subject, year by year. |
| Show | `site/` | Plain JavaScript modules. WebGL draws the map. The same model runs in a web worker for search. |
| Serve | `app.js`, `routes/`, `controllers/`, `models/`, `services/` | Express and SQLite. Saves companies and notes, and compares any public company at the SEC on request. |

No framework and no build step.

## What is loaded

- **The map:** 60,520 risks from 491 S&P 500 companies and 16 foreign ones, each from its newest annual report, most compared with the year before.
- **The history:** 6,129 annual reports since 2014. About 2% could not be read, mostly because the risk section is in a separate document.
- **Not included:** companies whose newest risk section could not be read. The site lists them under "How it works".

## What it found

**When a company rewrites its risk section, its stock tends to do worse. Not every year.** Across 4,938 reports, the fifth of companies that rewrote the most ended 5.1 percentage points behind the fifth that rewrote the least over the next year (95% range: 1.6 to 8.8). The rules were committed before any data was collected: [docs/stock-test.md](docs/stock-test.md).

It leans on a few years. The gap was there in 6 of 11, and without 2020 the range reaches zero. The site shows both.

**AI went from 1% of S&P 500 risk sections in 2014 to 96% in 2026.** The site has the same chart for tariffs, ransomware, inflation and eight other subjects.

## Run it

```bash
npm install
npm start          # http://localhost:3000
```

The page also works on any static host. Without the server, saved companies and notes stay in the browser.

To rebuild the data (Python 3.11 or newer):

```bash
pip install -r requirements.txt
export SEC_USER_AGENT="Your Name your@email.com"     # the SEC asks scripts to say who they are
python3 -m pipeline.collect raw/filings-0.jsonl.xz
python3 -m pipeline.embed raw raw/vectors.npz
python3 -m pipeline.moves raw raw/moves.json
python3 -m pipeline.stock_test raw raw/moves.json data/test.json
python3 -m pipeline.years raw data/years.json
python3 -m pipeline.analyze raw raw/vectors.npz data
```

Tests: `python3 -m unittest`

## API

| Method | Route | What it does |
|---|---|---|
| GET | `/api/sec/search?q=apple` | Find a company by name or ticker |
| GET | `/api/sec/filings?ticker=AAPL` | List its annual reports |
| GET | `/api/sec/compare?ticker=AAPL&newer=2025&older=2024` | Compare two reports |
| GET, POST | `/api/watchlist` | List or save companies |
| DELETE | `/api/watchlist/:ticker` | Remove a company |
| GET, POST | `/api/notes` | List or add notes |
| GET, PUT, DELETE | `/api/notes/:id` | Read, change or delete one note |

## Limits

- Topics are the model's best guess. A paragraph that fits two topics gets one.
- "Very close" means a similarity of 0.70 or more out of 1. That cutoff was chosen by reading samples, not by a formal test.
- "Now says it happened" is a wording rule and can miss unusual phrasing.
- A company whose risk section sits in a separate document is skipped (Wells Fargo is one).
- This is a reading tool, not investment advice.

## Team

Eric Armijos builds RiskWatch. The first version was a class project with Charley Madlock and Cody Whalen, kept in the [`first-version`](https://github.com/ericarmijos/RiskWatch/tree/first-version) branch.

Model: [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache 2.0). Runtime: [ONNX Runtime](https://onnxruntime.ai) (MIT). Fonts: Schibsted Grotesk and Literata (OFL).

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
SEC EDGAR ──> collect.py ──> embed.py ──> analyze.py ──> data/ ──> map in the browser
              find the       paragraph    topics, peers,
              risk section   to vector    map, changes
```

| Step | File | What it does |
|---|---|---|
| Collect | `pipeline/collect.py`, `extract.py` | Downloads each company's two newest 10-Ks and the 8-K notices since. Finds the risk section in many different page layouts. Shared limit of 6 requests a second. |
| Embed | `pipeline/embed.py` | Turns each paragraph into a 384-number vector with all-MiniLM-L6-v2 (int8, ONNX Runtime). |
| Analyze | `pipeline/analyze.py`, `topics.py` | Assigns one of 22 topics, counts close matches at other companies, and lays out the map with UMAP. |
| Compare | `pipeline/compare.py` | Matches paragraphs between two reports, half by shared words (TF-IDF) and half by meaning. |
| Show | `site/` | Plain JavaScript modules. WebGL draws the map. The same model runs in a web worker for search. |
| Serve | `app.js`, `routes/`, `controllers/`, `models/`, `services/` | Express and SQLite. Saves companies and notes, and compares any public company at the SEC on request. |

No framework and no build step.

## What is loaded

42 S&P 500 companies and 4,309 risks, mostly from reports filed in 2025. Three of them (Citigroup, Nvidia and Oracle) have two reports, so they also have comparisons. `python3 -m pipeline.collect` covers the whole index.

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
python3 -m pipeline.collect raw/filings.jsonl.gz
python3 -m pipeline.embed raw/filings.jsonl.gz raw/vectors.npz
python3 -m pipeline.analyze raw/filings.jsonl.gz raw/vectors.npz data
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

RiskWatch began as a team project by Eric Armijos, Charley Madlock and Cody Whalen. That version is kept in the [`first-version`](https://github.com/ericarmijos/RiskWatch/tree/first-version) branch.

Model: [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) (Apache 2.0). Runtime: [ONNX Runtime](https://onnxruntime.ai) (MIT). Fonts: Schibsted Grotesk and Literata (OFL).

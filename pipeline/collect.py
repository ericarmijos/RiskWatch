"""Step 1 of 3: download the two newest annual reports for every S&P 500 company.

For each company we save the paragraphs of its Risk Factors section for this
year and last year, plus the 8-K notices filed since then. American companies
file Form 10-K. Foreign companies listed in the US file Form 20-F, and
foreign.txt lists the ones we follow.

The SEC allows 10 requests a second. One shared limiter keeps all threads at 6.
"""
import csv
import gzip
import io
import json
import os
import pathlib
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

from pipeline.extract import extract_risk_factors

CONSTITUENTS = "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv"
TICKERS = "https://www.sec.gov/files/company_tickers.json"
ANNUAL = ("10-K", "20-F")
SUBMISSIONS = "https://data.sec.gov/submissions/"
ARCHIVE = "https://www.sec.gov/Archives/edgar/data/{cik}/{accession}/{document}"
USER_AGENT = os.environ.get("SEC_USER_AGENT") or "RiskWatch/2.0"
PER_SECOND = 6
RETRY = {429, 500, 502, 503, 504}

_lock, _next = threading.Lock(), [0.0]


def _wait_turn():
    with _lock:
        now = time.monotonic()
        start = max(now, _next[0])
        _next[0] = start + 1 / PER_SECOND
    time.sleep(max(0, start - now))


def get(url):
    for attempt in range(5):
        _wait_turn()
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "gzip"})
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                body = response.read()
                if response.headers.get("Content-Encoding") == "gzip":
                    body = gzip.decompress(body)
                return body.decode("utf8", errors="replace")
        except urllib.error.HTTPError as error:
            if error.code not in RETRY or attempt == 4:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == 4:
                raise
        time.sleep(3 * (attempt + 1))


def filing_rows(cik):
    """Every filing, newest first. Big banks file so much that a year spans many pages."""
    main = json.loads(get(f"{SUBMISSIONS}CIK{cik:010d}.json"))["filings"]
    keys = ("form", "accessionNumber", "filingDate", "reportDate", "primaryDocument", "items")
    yield from zip(*(main["recent"][k] for k in keys))
    for older in main.get("files", []):
        page = json.loads(get(SUBMISSIONS + older["name"]))
        yield from zip(*(page[k] for k in keys))


def company_filings(cik):
    reports, events = [], []
    for seen, (form, accession, filed, period, document, items) in enumerate(filing_rows(cik)):
        url = ARCHIVE.format(cik=cik, accession=accession.replace("-", ""), document=document)
        if form in ANNUAL and document:
            reports.append({"form": form, "filed": filed, "period": period, "url": url})
            if len(reports) == 2:
                break
        elif form == "8-K" and not reports:
            events.append({"filed": filed, "items": items, "url": url})
        if seen > 60000:
            break
    return reports, events


def _parse(html, form):
    section = extract_risk_factors(html, form)
    return section.status, section.method, section.paragraphs


def collect(row, workers):
    ticker, cik = row["Symbol"].replace(".", "-"), int(row["CIK"])
    out = {"ticker": ticker, "cik": cik, "name": row["Security"], "sector": row["GICS Sector"],
           "industry": row["GICS Sub-Industry"], "reports": [], "events": [], "error": ""}
    try:
        reports, out["events"] = company_filings(cik)
        for report in reports:
            status, method, paragraphs = workers.submit(_parse, get(report["url"]), report["form"]).result()
            out["reports"].append({**report, "status": status, "method": method, "paragraphs": paragraphs})
    except Exception as error:                      # one bad filing must not stop the other 499
        out["error"] = f"{type(error).__name__}: {error}"[:200]
    return out


def foreign_rows():
    """Look up the SEC number for each ticker in foreign.txt."""
    known = {c["ticker"]: c for c in json.loads(get(TICKERS)).values()}
    for line in (pathlib.Path(__file__).parent / "foreign.txt").read_text().splitlines():
        ticker, _, sector = line.partition(",")
        if ticker in known:
            yield {"Symbol": ticker, "CIK": known[ticker]["cik_str"], "Security": known[ticker]["title"],
                   "GICS Sector": sector, "GICS Sub-Industry": ""}


def main(target, limit):
    rows = list(csv.DictReader(io.StringIO(get(CONSTITUENTS)))) + list(foreign_rows())
    rows = rows[:limit or None]
    started, done = time.time(), 0
    target = pathlib.Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor() as workers, ThreadPoolExecutor(12) as threads, \
            gzip.open(target, "wt", encoding="utf8") as f:
        for company in threads.map(lambda r: collect(r, workers), rows):
            f.write(json.dumps(company, ensure_ascii=False) + "\n")
            done += 1
            sizes = [len(r["paragraphs"]) for r in company["reports"]]
            print(f"{done}/{len(rows)} {company['ticker']} {sizes} {company['error']}", flush=True)
    print(f"finished in {time.time() - started:.0f}s")


if __name__ == "__main__":
    main(sys.argv[1], int(os.environ.get("LIMIT") or 0))

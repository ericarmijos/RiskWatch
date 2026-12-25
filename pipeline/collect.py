"""Step 1: download every annual report since 2014 for the S&P 500.

For each report we save the paragraphs of its Risk Factors section, plus the
8-K notices filed since the newest one. American companies file Form 10-K.
Foreign companies listed in the US file Form 20-F, and foreign.txt lists the
ones we follow, each checked by eye.

The SEC allows 10 requests a second. One shared limiter keeps all threads
under the number in SEC_PER_SECOND. The work can be split between machines
with SHARD=0/4, 1/4 and so on; then the limits have to add up to less than 10.
"""
import csv
import gzip
import io
import json
import os
import pathlib
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

from pipeline.extract import extract_risk_factors
from pipeline.store import write

CONSTITUENTS = "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv"
TICKERS = "https://www.sec.gov/files/company_tickers.json"
SUBMISSIONS = "https://data.sec.gov/submissions/"
ARCHIVE = "https://www.sec.gov/Archives/edgar/data/{cik}/{accession}/{document}"
USER_AGENT = os.environ.get("SEC_USER_AGENT") or "RiskWatch/2.0 (https://github.com/ericarmijos/RiskWatch)"
PER_SECOND = float(os.environ.get("SEC_PER_SECOND") or 6)
SINCE = "2014-01-01"
ANNUAL = ("10-K", "20-F")
RETRY = {429, 500, 502, 503, 504}

_lock, _next = threading.Lock(), [0.0]


def _wait_turn():
    with _lock:
        now = time.monotonic()
        start = max(now, _next[0])
        _next[0] = start + 1 / PER_SECOND
    time.sleep(max(0, start - now))


def _text(response):
    body = response.read()
    if response.headers.get("Content-Encoding") == "gzip":
        body = gzip.decompress(body)
    return body.decode("utf8", errors="replace")


def get(url):
    for attempt in range(5):
        _wait_turn()
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "gzip"})
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                return _text(response)
        except urllib.error.HTTPError as error:
            if error.code not in RETRY or attempt == 4:
                why = re.sub(r"(?s)<style.*?</style>|<[^>]+>|\s+", " ", _text(error))
                raise RuntimeError(f"{error.code} from {url}: {' '.join(why.split())[:600]}") from None
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == 4:
                raise
        time.sleep(3 * (attempt + 1))


def filing_rows(cik):
    """Every filing since SINCE, newest first. Big banks file so much that a year spans many pages."""
    main = json.loads(get(f"{SUBMISSIONS}CIK{cik:010d}.json"))["filings"]
    keys = ("form", "accessionNumber", "filingDate", "reportDate", "primaryDocument", "items")
    yield from zip(*(main["recent"][k] for k in keys))
    for older in main.get("files", []):
        if older.get("filingTo", "9999") < SINCE:
            break
        page = json.loads(get(SUBMISSIONS + older["name"]))
        yield from zip(*(page[k] for k in keys))


def company_filings(cik, since=SINCE):
    reports, events = [], []
    for form, accession, filed, period, document, items in filing_rows(cik):
        if filed < since:
            break
        url = ARCHIVE.format(cik=cik, accession=accession.replace("-", ""), document=document)
        if form in ANNUAL and document:
            reports.append({"form": form, "filed": filed, "period": period, "url": url})
        elif form == "8-K" and not reports:
            events.append({"filed": filed, "items": items, "url": url})
    return reports, events


def _parse(html, form):
    section = extract_risk_factors(html, form)
    return section.status, section.method, section.paragraphs


def collect(row, workers):
    ticker, cik = row["Symbol"].replace(".", "-"), int(row["CIK"])
    out = {"ticker": ticker, "cik": cik, "name": row["Security"], "sector": row["GICS Sector"],
           "industry": row["GICS Sub-Industry"], "foreign": bool(row.get("foreign")), "reports": [], "events": [], "error": ""}
    try:
        reports, out["events"] = company_filings(cik)
        for report in reports[:2] if out["foreign"] else reports:
            try:
                status, method, paragraphs = workers.submit(_parse, get(report["url"]), report["form"]).result()
            except Exception as error:              # one bad report must not lose the other years
                status, method, paragraphs = "error", f"{type(error).__name__}: {error}"[:200], []
            out["reports"].append({**report, "status": status, "method": method, "paragraphs": paragraphs})
    except Exception as error:                      # one bad company must not stop the other 499
        out["error"] = f"{type(error).__name__}: {error}"[:200]
    return out


def foreign_rows():
    """Look up the SEC number for each ticker in foreign.txt."""
    known = {c["ticker"]: c for c in json.loads(get(TICKERS)).values()}
    for line in (pathlib.Path(__file__).parent / "foreign.txt").read_text().splitlines():
        ticker, _, sector = line.partition(",")
        if ticker in known:
            yield {"Symbol": ticker, "CIK": known[ticker]["cik_str"], "Security": known[ticker]["title"],
                   "GICS Sector": sector, "GICS Sub-Industry": "Foreign company", "foreign": True}


def main(target, limit):
    part, parts = map(int, (os.environ.get("SHARD") or "0/1").split("/"))
    rows = list(csv.DictReader(io.StringIO(get(CONSTITUENTS)))) + list(foreign_rows())
    rows = rows[part::parts][:limit or None]
    started, done = time.time(), 0
    with ProcessPoolExecutor() as workers, ThreadPoolExecutor(8) as threads, write(target) as f:
        for company in threads.map(lambda r: collect(r, workers), rows):
            f.write(json.dumps(company, ensure_ascii=False) + "\n")
            done += 1
            sizes = [len(r["paragraphs"]) for r in company["reports"]]
            print(f"{time.time() - started:.0f}s {done}/{len(rows)} {company['ticker']} {sizes} {company['error']}", flush=True)


if __name__ == "__main__":
    main(sys.argv[1], int(os.environ.get("LIMIT") or 0))

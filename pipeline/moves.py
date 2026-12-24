"""Step 2: how did the stock do around each report?

Downloads daily prices, then keeps only what the test needs: the move over a
number of trading days for the stock, for the market (SPY) and for other
companies in the same industry group. Prices are adjusted for splits and
dividends and are not saved.
"""
import json
import pathlib
import sys
import time

import numpy as np

from pipeline.store import read

HORIZONS = (-250, 1, 21, 63, 126, 250)      # trading days; the negative one looks back
MARKET = "SPY"


def moves(closes, column, sectors, dates, filed):
    """{days: [stock, market, same industry]} from the first close after the filing day.

    closes is a table with one row per trading day and one column per ticker.
    """
    start = int(np.searchsorted(dates, filed, side="right"))
    out = {}
    for days in HORIZONS:
        a, b = (start + days, start) if days < 0 else (start, start + days)
        if a < 0 or b >= len(dates):
            continue
        change = closes[b] / closes[a] - 1
        if not np.isfinite(change[column]) or not np.isfinite(change[0]):
            continue
        peers = np.flatnonzero((sectors == sectors[column]) & np.isfinite(change))
        peers = peers[peers != column]
        out[days] = [round(float(x), 5) for x in (change[column], change[0], change[peers].mean() if len(peers) >= 5 else np.nan)]
    return out


def download(tickers):
    import pandas as pd
    import yfinance as yf
    tables = []
    for at in range(0, len(tickers), 40):
        batch = tickers[at:at + 40]
        for attempt in range(4):
            got = yf.download(batch, start="2012-06-01", auto_adjust=True, progress=False, threads=4)["Close"]
            good = got.dropna(axis=1, how="all")
            tables.append(good)
            batch = [t for t in batch if t not in good.columns]
            print(at, "missing", batch, flush=True)
            if not batch:
                break
            time.sleep(20 * (attempt + 1))
    return pd.concat(tables, axis=1)


def main(folder, target):
    companies = [c for c in read(folder) if not c["foreign"]]
    table = download([MARKET] + [c["ticker"] for c in companies])
    table = table.loc[:, ~table.columns.duplicated()]
    table = table[table[MARKET].notna()]
    names = [MARKET] + [c for c in table.columns if c != MARKET]
    sector = {c["ticker"]: c["sector"] for c in companies}
    sectors = np.array([sector.get(n, "") for n in names])
    closes, dates = table[names].to_numpy(float), np.array([d.strftime("%Y-%m-%d") for d in table.index])
    out = {c["ticker"]: {r["filed"]: moves(closes, names.index(c["ticker"]), sectors, dates, r["filed"]) for r in c["reports"]}
           for c in companies if c["ticker"] in names}
    pathlib.Path(target).write_text(json.dumps({"last_day": dates[-1], "source": "Yahoo Finance through yfinance", "moves": out}))
    print(len(out), "companies with prices, through", dates[-1], "missing", [c["ticker"] for c in companies if c["ticker"] not in names])


if __name__ == "__main__":
    main(*sys.argv[1:3])

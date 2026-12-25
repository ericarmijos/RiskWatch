"""Step 3: do companies that rewrite more of their risks do worse afterward?

The plan was written before any data was collected: docs/stock-test.md.
"""
import datetime
import json
import math
import pathlib
import re
import sys
from collections import Counter, defaultdict

import numpy as np

from pipeline.store import read

MAIN = 250                 # trading days
MIN_TEXT = 4_000           # characters in a readable risk section
GAP = (300, 430)           # days between one annual report and the next
FIFTHS = 5
DRAWS = 5_000


def counts(report):
    return Counter(re.findall(r"[a-z]+(?:['’][a-z]+)?", " ".join(report["paragraphs"]).lower()))


def cosine(a, b):
    dot = sum(n * b[w] for w, n in a.items() if w in b)
    return dot / math.sqrt(sum(n * n for n in a.values()) * sum(n * n for n in b.values()))


def jaccard(a, b):
    return len(a.keys() & b.keys()) / len(a.keys() | b.keys())


def pairs(companies, moves):
    """One row per report that can be compared with the year before."""
    day = datetime.date.fromisoformat
    for c in companies:
        readable = [r for r in c["reports"] if r["status"] == "ok" and r["form"] == "10-K" and sum(map(len, r["paragraphs"])) >= MIN_TEXT]
        bags = [counts(r) for r in readable]
        for (now, a), (before, b) in zip(zip(readable, bags), zip(readable[1:], bags[1:])):
            if GAP[0] <= (day(now["filed"]) - day(before["filed"])).days <= GAP[1]:
                after = moves.get(c["ticker"], {}).get(now["filed"], {})
                yield {"ticker": c["ticker"], "filed": now["filed"], "year": int(now["filed"][:4]), "cosine": cosine(a, b),
                       "jaccard": jaccard(a, b), "moves": {int(k): v for k, v in after.items()}}


def fifths(rows, score):
    """0 = rewrote the most, 4 = rewrote the least, ranked inside each filing year."""
    group = {}
    for year in {r["year"] for r in rows}:
        mine = sorted((r for r in rows if r["year"] == year), key=lambda r: (r[score], r["ticker"]))
        for i, r in enumerate(mine):
            group[r["ticker"], r["filed"]] = i * FIFTHS // len(mine)
    return group


def run(rows, days=MAIN, against=1, score="cosine", draws=DRAWS, seed=2026):
    """against: 1 = the market, 2 = companies in the same industry."""
    rows = [r for r in rows if days in r["moves"] and np.isfinite(r["moves"][days][against])]
    group = fifths(rows, score)
    years = sorted(y for y, n in Counter(r["year"] for r in rows).items() if n >= 100)
    rows = [r for r in rows if r["year"] in years]
    names = sorted({r["ticker"] for r in rows})
    who = np.array([names.index(r["ticker"]) for r in rows])
    cell = np.array([years.index(r["year"]) * FIFTHS + group[r["ticker"], r["filed"]] for r in rows])
    value = np.array([r["moves"][days][0] - r["moves"][days][against] for r in rows])

    def table(weight):
        """Average move for each year and fifth when each company counts `weight` times."""
        w = weight[who]
        total = np.bincount(cell, w * value, minlength=len(years) * FIFTHS)
        size = np.bincount(cell, w, minlength=len(years) * FIFTHS)
        return (total / np.maximum(size, 1e-9)).reshape(len(years), FIFTHS)

    real = table(np.ones(len(names)))
    pick = np.random.default_rng(seed)
    gaps, bars = [], []
    for _ in range(draws):
        again = table(np.bincount(pick.integers(0, len(names), len(names)), minlength=len(names)).astype(float))
        gaps.append((again[:, 0] - again[:, -1]).mean())
        bars.append(again.mean(0))
    low, high = np.quantile(gaps, [0.025, 0.975])
    edges = np.quantile(bars, [0.025, 0.975], axis=0)
    by_year = real[:, 0] - real[:, -1]
    pct = lambda x: round(100 * float(x), 2)
    return {"days": days, "against": ["", "market", "industry"][against], "score": score, "reports": len(rows), "companies": len(names),
            "gap": pct(by_year.mean()), "low": pct(low), "high": pct(high),
            "answer": "worse" if high < 0 else "better" if low > 0 else "none",
            "fifths": [{"mean": pct(m), "low": pct(a), "high": pct(b)} for m, a, b in zip(real.mean(0), *edges)],
            "years": [{"year": y, "gap": pct(g), "n": int(sum(r["year"] == y for r in rows))} for y, g in zip(years, by_year)]}


def pick_years(by_year, draws=DRAWS, seed=2026):
    """The same average, with the range from picking whole years at random instead of companies.

    Companies move together inside a year, so this is the harder test.
    """
    gaps = np.array([y["gap"] for y in by_year])
    pick = np.random.default_rng(seed)
    again = gaps[pick.integers(0, len(gaps), (draws, len(gaps)))].mean(1)
    low, high = np.quantile(again, [0.025, 0.975])
    return {"gap": round(float(gaps.mean()), 2), "low": round(float(low), 2), "high": round(float(high), 2),
            "answer": "worse" if high < 0 else "better" if low > 0 else "none"}


def main(folder, moves_file, target):
    companies = [c for c in read(folder) if not c["foreign"]]
    prices = json.loads(pathlib.Path(moves_file).read_text())
    rows = list(pairs(companies, prices["moves"]))
    first = run(rows)
    hardest = max(first["years"], key=lambda y: abs(y["gap"]))["year"]
    result = {
        "last_day": prices["last_day"], "source": prices["source"], "pairs": len(rows), "main": first,
        "checks": [run(rows, 63), run(rows, 126), run(rows, against=2), run(rows, score="jaccard"), run(rows, -250)],
        # Added after the main result was known. docs/stock-test.md says so too.
        "added": [{"what": f"Without {hardest}, the year with the biggest gap", **run([r for r in rows if r["year"] != hardest])},
                  {"what": "Range from picking whole years at random, not companies", **pick_years(first["years"])}],
    }
    pathlib.Path(target).write_text(json.dumps(result, separators=(",", ":")))
    for r in [result["main"], *result["checks"], *result["added"]]:
        print({k: v for k, v in r.items() if k not in ("fifths", "years")})


if __name__ == "__main__":
    main(*sys.argv[1:4])

"""Did the stock do anything after the report?

For every report we measure how the stock moved over the next N trading days,
minus how the whole market moved over the same days. Then we ask one question:
did companies that rewrote more of their risk section do worse than companies
that changed the least?

Cohen, Malloy and Nguyen found that they did ("Lazy Prices", Journal of
Finance, 2020), using reports from 1995 to 2014. This checks it on ours.

Three rules keep the answer honest:
1. The clock starts at the first close AFTER the filing day, because many
   reports come out in the evening. Nobody could have traded sooner.
2. A company whose N days are not over yet is left out, not guessed.
3. The gap comes with a range. If the range includes zero, the answer is "no
   clear difference", whatever the average says.
"""
import bisect
import csv
import random


def load_prices(path):
    """Read a CSV with date and close columns into two matching lists, oldest first."""
    with open(path, newline="") as f:
        table = ({k.strip().lower(): v for k, v in row.items() if k} for row in csv.DictReader(f))
        rows = sorted((r["date"][:10], float(r["close"])) for r in table if r["close"])
    return [d for d, _ in rows], [c for _, c in rows]


def move_after(prices, filed, days):
    """Percent move over `days` trading days, from the first close after the filing day."""
    dates, closes = prices
    start = bisect.bisect_right(dates, filed)
    if start == 0 or start + days >= len(closes):
        return None
    return closes[start + days] / closes[start] - 1


def beat_market(stock, market, filed, days):
    ours, theirs = move_after(stock, filed, days), move_after(market, filed, days)
    return None if ours is None or theirs is None else ours - theirs


def _mean(values):
    return sum(values) / len(values)


def compare_changers(rows, draws=5000, seed=1):
    """rows: (share of the risk section that changed, stock move minus market move).

    Returns the gap between the third that changed most and the third that
    changed least, with a 95% range from resampling the companies.
    """
    rows = sorted(r for r in rows if r[1] is not None)
    third = len(rows) // 3
    if third < 10:
        return {"companies": len(rows), "answer": "not enough companies"}
    least, most = [r[1] for r in rows[:third]], [r[1] for r in rows[-third:]]
    pick = random.Random(seed)
    gaps = sorted(_mean(pick.choices(most, k=third)) - _mean(pick.choices(least, k=third)) for _ in range(draws))
    low, high = gaps[int(draws * 0.025)], gaps[int(draws * 0.975)]
    answer = "no clear difference" if low <= 0 <= high else "changers did worse" if high < 0 else "changers did better"
    return {"companies": len(rows), "gap": _mean(most) - _mean(least), "low": low, "high": high, "answer": answer}

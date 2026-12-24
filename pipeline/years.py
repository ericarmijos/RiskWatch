"""Step 3b: what did big companies start worrying about, and when?

For each year, the share of companies whose risk section mentions a subject at
least once. A mention is a plain word match, so anyone can check it by hand.
"""
import json
import pathlib
import re
import sys
from collections import defaultdict

from pipeline.store import read

SUBJECTS = {
    "Artificial intelligence": r"(?i:artificial intelligence|machine learning)|\bAI\b",
    "Ransomware": r"ransomware",
    "Pandemics": r"pandemic|epidemic|COVID",
    "Tariffs": r"\btariffs?\b",
    "Inflation": r"\binflation(ary)?\b",
    "Climate change": r"climate change|global warming",
    "Russia and Ukraine": r"\bUkraine\b",
    "Taiwan": r"\bTaiwan\b",
    "Remote work": r"remote(ly)? work|work(ing)? remotely|work(ing)? from home|hybrid work",
    "Activist investors": r"activist (investor|shareholder|stockholder)s?|(shareholder|stockholder) activism",
    "Cryptocurrency": r"cryptocurrenc(y|ies)|bitcoin|digital assets?",
    "Weight-loss drugs": r"GLP-1|weight[- ]loss (drug|medication)s?",
}
MIN_COMPANIES = 100


def by_year(companies):
    seen, total = defaultdict(set), defaultdict(set)
    # "AI" only counts in capitals. Everything else can be written either way.
    find = {name: re.compile(p, 0 if "(?i:" in p else re.I) for name, p in SUBJECTS.items()}
    for c in companies:
        for r in c["reports"]:
            if r["status"] != "ok" or r["form"] != "10-K":
                continue
            year, text = int(r["filed"][:4]), "\n".join(r["paragraphs"])
            total[year].add(c["ticker"])
            for name, pattern in find.items():
                if pattern.search(text):
                    seen[name, year].add(c["ticker"])
    years = sorted(y for y, t in total.items() if len(t) >= MIN_COMPANIES)
    return {"years": years, "companies": [len(total[y]) for y in years],
            "subjects": [{"name": n, "share": [round(100 * len(seen[n, y]) / len(total[y]), 1) for y in years]} for n in SUBJECTS]}


if __name__ == "__main__":
    result = by_year([c for c in read(sys.argv[1]) if not c["foreign"]])
    pathlib.Path(sys.argv[2]).write_text(json.dumps(result, separators=(",", ":")))
    for s in result["subjects"]:
        print(s["name"], s["share"])

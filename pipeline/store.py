"""Reads and writes the collected reports: one company per line, compressed."""
import json
import lzma
import pathlib


def write(path):
    path = pathlib.Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    return lzma.open(path, "wt", encoding="utf8")


def read(folder):
    """Every company in every part file, sorted by ticker."""
    companies = []
    for part in sorted(pathlib.Path(folder).glob("filings*.jsonl.xz")):
        with lzma.open(part, "rt", encoding="utf8") as f:
            companies += [json.loads(line) for line in f]
    return sorted(companies, key=lambda c: c["ticker"])

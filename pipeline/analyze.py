"""Step 5: sort, compare and place every risk, then write the files the web page reads.

For each paragraph in a company's newest report:
  topic    the closest topic in topics.py
  peers    how many other companies say something very close (similarity 0.70 or more)
  x, y     its spot on the risk map, where similar risks sit near each other

For companies with two reports we also list what was added, removed or reworded.
"""
import datetime
import json
import pathlib
import re
import shutil
import sys
from collections import Counter

import numpy as np
import umap

from pipeline.compare import compare
from pipeline.embed import MAP_WORDS, Embedder, load, unique_paragraphs
from pipeline.store import read
from pipeline.topics import OTHER, TOPICS

SAME_RISK = 0.70
MIN_TOPIC = 0.35
SEARCH_SIZE = 256         # numbers kept per paragraph for search in the browser
SEARCH_BYTES = 12_000_000 # with many companies, keep fewer numbers so the download stays small

# Plain names for the 8-K notices worth showing. The rest are routine.
NOTICES = {
    "1.01": "Signed a major agreement", "1.02": "Ended a major agreement", "1.03": "Bankruptcy",
    "1.05": "Reported a cybersecurity incident", "2.01": "Completed a deal", "2.03": "Took on major debt",
    "2.04": "Debt came due early", "2.05": "Announced restructuring costs", "2.06": "Wrote down assets",
    "3.01": "Stock listing notice", "4.01": "Changed auditors", "4.02": "Past financials can't be relied on",
    "5.01": "Change of control", "5.02": "Leadership change",
}

OTHER_ITEM = re.compile(r"^\W*item\s*(1|2|3|7)\W+(business|properties|legal proceedings|management.s discussion)\b.{0,60}$", re.I)


def with_titles(paragraphs):
    """Pair each full paragraph with the short bold line above it, if there is one."""
    out, title = [], ""
    for text in paragraphs:
        size = len(text.split())
        if size >= MAP_WORDS:
            out.append((title, text))
            title = ""
        else:
            title = text if 4 <= size else title
    return out


def blocks(size, step=1_000):
    """Work through a big table a slice at a time, so it fits in memory."""
    return (slice(at, at + step) for at in range(0, size, step))


def topic_of(vectors, embed, everyone):
    """The closest topic, after asking the 8 most similar paragraphs as well.

    A single paragraph can be misleading: one about a cyberattack may end with
    a line about reputation. Its neighbors settle which topic it belongs to.
    """
    names = list(TOPICS)
    lines = embed([line for n in names for line in TOPICS[n]])
    starts = np.cumsum([0] + [len(TOPICS[n]) for n in names[:-1]])
    score = lambda v: np.maximum.reduceat(v @ lines.T, starts, axis=1)
    own, all_scores = score(vectors), score(everyone)
    near = np.concatenate([np.argpartition(-(vectors[b] @ everyone.T), 8, axis=1)[:, :8].copy() for b in blocks(len(vectors))])
    mixed = 0.5 * own + 0.5 * all_scores[near].mean(1)
    return np.where(own.max(1) >= MIN_TOPIC, mixed.argmax(1), len(names))


def extras(folder):
    """The result pages the site should show: the ones whose files exist."""
    return [name for name in ("test", "years") if (folder / f"{name}.json").exists()]


def headlines(folder):
    """The numbers the front page quotes from the result files."""
    out = {}
    if (folder / "test.json").exists():
        out["gap"] = json.loads((folder / "test.json").read_text())["main"]["gap"]
    if (folder / "years.json").exists():
        t = json.loads((folder / "years.json").read_text())
        out["ai"] = [t["years"][0], t["subjects"][0]["share"][0], t["years"][-1], t["subjects"][0]["share"][-1]]
    return out


def size(report):
    return sum(map(len, report["paragraphs"]))


def problem(company, followed):
    """Why a company cannot be shown, or an empty string."""
    if company["error"] or not company["reports"]:
        return company["error"] or "no annual report"
    newest = company["reports"][0]
    if newest["status"] != "ok":
        return newest["status"]
    if any(OTHER_ITEM.match(p) for p in newest["paragraphs"]):
        return "ran into another part of the report"
    return "" if not company["foreign"] or company["ticker"] in followed else "not checked"


def notices(events):
    out = []
    for e in events:
        names = [NOTICES[i] for i in (e["items"] or "").split(",") if i in NOTICES]
        if names:
            out.append({"filed": e["filed"], "what": names, "url": e["url"]})
    return out[:12]


def main(raw, vectors_file, target):
    target = pathlib.Path(target)
    shutil.rmtree(target / "c", ignore_errors=True)
    (target / "c").mkdir(parents=True)
    loaded = read(raw)
    followed = {line.split(",")[0] for line in (pathlib.Path(__file__).parent / "foreign.txt").read_text().split("\n")}
    why = {c["ticker"]: problem(c, followed) for c in loaded}
    companies = [c for c in loaded if not why[c["ticker"]]]
    skipped = [{"t": c["ticker"], "why": why[c["ticker"]]} for c in loaded
               if why[c["ticker"]] and (not c["foreign"] or c["ticker"] in followed)]

    texts = unique_paragraphs(loaded)
    vector_of = dict(zip(texts, load(vectors_file, texts)))

    points = [(n, title, text) for n, c in enumerate(companies) for title, text in with_titles(c["reports"][0]["paragraphs"])]
    owner = np.array([p[0] for p in points])
    V = np.stack([vector_of[p[2]] for p in points])
    names = list(TOPICS) + [OTHER]
    embed = Embedder()
    topic = topic_of(V, embed, V)

    # Peers: for each paragraph, the best match in every other company.
    first = np.flatnonzero(np.r_[True, owner[1:] != owner[:-1]])
    best = np.concatenate([np.maximum.reduceat(V[b] @ V.T, first, axis=1) for b in blocks(len(V))])
    best[np.arange(len(V)), owner] = -1
    peers = (best >= SAME_RISK).sum(1)

    # The map. Fixed seed, so the same data always gives the same picture.
    xy = umap.UMAP(n_neighbors=18, min_dist=0.12, metric="cosine", init="pca", random_state=12, compatibility_layout=True).fit_transform(V)
    xy = (xy - xy.min(0)) / (xy.max(0) - xy.min(0))

    # A shorter vector for the browser: keep the directions that carry the most information.
    center = V.mean(0)
    _, _, axes = np.linalg.svd(V - center, full_matrices=False)
    axes = axes[:min(SEARCH_SIZE, SEARCH_BYTES // len(V))]
    small = (V - center) @ axes.T
    small /= np.linalg.norm(small, axis=1, keepdims=True)

    share = np.zeros((len(companies), len(names)))
    np.add.at(share, (owner, topic), 1)
    share /= share.sum(1, keepdims=True)
    usual = share.mean(0)
    # What stands out is measured against the same industry, so a drug company
    # writing about drugs is not news.
    sector = np.array([c["sector"] for c in companies])
    peers_usual = np.stack([share[sector == s].mean(0) if (sector == s).sum() >= 8 else usual for s in sector])

    index, changed_total = [], Counter()
    for n, c in enumerate(companies):
        mine = np.flatnonzero(owner == n)
        now = c["reports"][0]
        stands_out = sorted(((share[n, k] / max(peers_usual[n, k], 0.005), k) for k in range(len(TOPICS)) if share[n, k] >= 0.08), reverse=True)
        entry = {"t": c["ticker"], "n": c["name"], "s": c["sector"], "i": c["industry"], "f": int(c["foreign"]), "from": int(mine[0]),
                 "to": int(mine[-1]) + 1, "filed": now["filed"], "period": now["period"], "url": now["url"],
                 "topics": [int(x) for x in np.bincount(topic[mine], minlength=len(names))],
                 "rare": int((peers[mine] == 0).sum()),
                 "more": [[int(k), round(float(r), 1)] for r, k in stands_out[:3] if r >= 1.3]}
        detail = {"risks": [], "changes": [], "notices": notices(c["events"])}
        for p in mine:
            close = [int(k) for k in np.argsort(-best[p])[:3] if best[p, k] >= SAME_RISK]
            detail["risks"].append([points[p][1], points[p][2], int(topic[p]), int(peers[p]), close])
        # A section three times longer than last year's was usually cut short in one of them.
        if len(c["reports"]) > 1 and c["reports"][1]["status"] == "ok" and 1 / 3 < size(now) / size(c["reports"][1]) < 3:
            old = c["reports"][1]
            changes = compare(old["paragraphs"], now["paragraphs"], vector_of)
            count = Counter(x.status for x in changes)
            entry["pair"] = {"filed": old["filed"], "period": old["period"], "url": old["url"],
                             **{k: count[k] for k in ("new", "removed", "edited", "same")},
                             "happened": sum(bool(x.happened) for x in changes)}
            changed_total += count
            kinds = topic_of(np.stack([vector_of[x.new or x.old] for x in changes]), embed, V)
            for x, k in zip(changes, kinds):
                if x.status != "same":
                    detail["changes"].append({"s": x.status, "old": x.old, "new": x.new, "k": int(k),
                                              "w": x.words_changed, "h": x.happened})
        (target / "c" / f"{c['ticker']}.json").write_text(json.dumps(detail, ensure_ascii=False, separators=(",", ":")))
        index.append(entry)

    places = [[round(float(v), 4) for v in np.median(xy[topic == k], axis=0)] if (topic == k).any() else [0.5, 0.5]
              for k in range(len(names))]
    pack = np.zeros(len(V), dtype=[("x", "<u2"), ("y", "<u2"), ("topic", "u1"), ("peers", "u1")])
    pack["x"], pack["y"] = np.round(xy * 65535).T
    pack["topic"], pack["peers"] = topic, np.minimum(peers, 255)
    (target / "map.bin").write_bytes(pack.tobytes())
    (target / "search.bin").write_bytes(np.round(small * 127).astype(np.int8).tobytes())
    (target / "axes.bin").write_bytes(np.vstack([center, axes]).astype("<f4").tobytes())
    (target / "index.json").write_text(json.dumps({
        "built": datetime.date.today().isoformat(), "total": len(companies) + len(skipped), "paragraphs": len(V),
        "size": len(axes), "topics": names, "places": places, "usual": [round(float(u), 4) for u in usual],
        "companies": index, "skipped": skipped, "results": extras(target), "headlines": headlines(target)}, ensure_ascii=False, separators=(",", ":")))
    print(len(index), "companies,", len(V), "risks,", dict(changed_total), "skipped", skipped)


if __name__ == "__main__":
    main(*sys.argv[1:4])

"""Match last year's risks to this year's and describe each change.

How matching works:

1. Paragraphs whose words are identical are paired first and marked "same".
2. Every remaining old/new pair gets a similarity score from 0 to 1. Half of it
   is shared words, where rare words count more than common ones (TF-IDF). The
   other half is meaning, from the language model, so a risk that was fully
   rewritten can still be matched to its older version.
3. Pairs are taken from the best score down, each paragraph used once. Going
   best-first across the whole report matters: taking paragraphs in reading
   order lets an early paragraph steal a later one's true match.
4. Anything left over is "new" or "removed", unless its sentences are all in the
   other report already. Some companies only break their paragraphs in other
   places, and that is not news.
"""
import difflib
import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass

import numpy as np

MATCH_THRESHOLD = 0.50     # below this, two paragraphs are different risks
MIN_WORDS = 8              # shorter lines are headings
MOVED = 0.9                # share of a paragraph that must appear word for word to count as moved

# Wording that says a risk already happened, not that it might.
HAPPENED = re.compile(
    r"\b(?:we|company|citi|firm|it|which|they|and)\b[^.;]{0,40}?\b(?:have|has)\s+(?:also\s+|previously\s+|"
    r"recently\s+|already\s+|in\s+the\s+past\s+|been\s+and\s+)*"
    r"(?:experienced|suffered|incurred|occurred|identified|been\s+(?:subject(?:ed)?\s+to|"
    r"targeted|named|affected|disrupted|harmed|negatively|adversely|a\s+target))\b"
    r"|\b(?:attacks?|incidents?|breach(?:es)?|disruptions?|failures?|shortages?|delays)\b"
    r"[^.;]{0,40}?\b(?:have|has)\s+(?:occurred|resulted|caused|affected|impacted)\b",
    re.I,
)

# Looser version for last year's text: if it said anything like this already,
# the news is not new, so we stay quiet.
ALREADY_SAID = re.compile(
    r"\b(?:have|has|had)\b[^.;,]{0,30}?\b(?:experienced|suffered|incurred|occurred|identified|"
    r"been\s+(?:subject(?:ed)?|targeted|named|affected|disrupted|harmed|negatively|adversely|a\s+target))\b",
    re.I,
)

# Words found in nearly every risk section, so sharing them means nothing.
GENERIC = set("""about above addition additional additionally adverse adversely affect affected
amount another based because become before being below business certain changes changing companies
company conditions continue could costs customer customers damage difficult during effect effects either
event events example expect expected expenses experience experienced factors failure financial future
global harmed impact including increase increased incur incurred limited material materially might
number occurred operate operating operations other others otherwise parties party periods products
result results revenue revenues risks services several significant significantly similar subject
substantial their there these third those through under various where which while within without
would years""".split())


@dataclass
class Change:
    status: str                    # "same", "edited", "new", "removed"
    old: str = ""
    new: str = ""
    similarity: float = 0.0
    words_changed: int = 0
    happened: str = ""             # the sentence that now says it happened


def words(text):
    return re.findall(r"[a-z0-9]+(?:['’][a-z]+)?", text.lower())


def _vectors(paragraphs):
    """One TF-IDF vector per paragraph, scaled to length 1."""
    counts = [Counter(words(p)) for p in paragraphs]
    seen_in = Counter(w for c in counts for w in c)
    total = len(paragraphs)
    vectors = []
    for c in counts:
        v = {w: (1 + math.log(n)) * math.log((1 + total) / seen_in[w]) for w, n in c.items()}
        size = math.sqrt(sum(x * x for x in v.values())) or 1.0
        vectors.append({w: x / size for w, x in v.items()})
    return vectors


def word_diff(old, new):
    """List of (kind, text): kind is "same", "add" or "del"."""
    a, b = old.split(), new.split()
    out = []
    for op, a1, a2, b1, b2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "equal":
            out.append(("same", " ".join(a[a1:a2])))
            continue
        if a2 > a1:
            out.append(("del", " ".join(a[a1:a2])))
        if b2 > b1:
            out.append(("add", " ".join(b[b1:b2])))
    return out


def _count_changed(old, new):
    return sum(len(t.split()) for kind, t in word_diff(old, new) if kind != "same")


def sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+(?=[A-Z“\"])", text) if s.strip()]


def already_there(text, other):
    """True when nearly every word of `text` is in sentences the other report also has."""
    found = total = 0
    for sentence in sentences(text):
        w = words(sentence)
        total += len(w)
        found += len(w) * (f" {' '.join(w)} " in other)
    return total > 0 and found >= MOVED * total


def topic_words(sentence):
    """The words that say what a sentence is about, with simple endings cut."""
    return {re.sub(r"(ings?|ed|ly|s)$", "", w) for w in words(sentence)
            if len(w) >= 5 and w not in GENERIC}


def newly_happened(old, new, said_before=()):
    """A sentence saying the risk happened, when last year's report did not.

    said_before holds the topic words of every sentence in the whole older
    report that already said something happened. Companies often move such a
    line to another paragraph, and a moved line is not news.
    """
    if HAPPENED.search(old) or ALREADY_SAID.search(old):
        return ""
    for sentence in sentences(new):
        if HAPPENED.search(sentence):
            topic = topic_words(sentence)
            if not any(len(topic & earlier) >= 2 for earlier in said_before):
                return sentence
    return ""


def compare(old_paragraphs, new_paragraphs, vector_of, threshold=MATCH_THRESHOLD):
    old = [p for p in old_paragraphs if len(words(p)) >= MIN_WORDS]
    new = [p for p in new_paragraphs if len(words(p)) >= MIN_WORDS]
    match, score_of = {}, {}                      # new index -> old index

    # 1. Identical paragraphs.
    waiting = defaultdict(list)
    for i, p in enumerate(old):
        waiting[tuple(words(p))].append(i)
    for j, p in enumerate(new):
        if waiting.get(tuple(words(p))):
            match[j] = waiting[tuple(words(p))].pop(0)
            score_of[j] = 1.0

    # 2. Score every remaining pair on words and on meaning.
    tfidf = _vectors(old + new)
    old_v, new_v = tfidf[:len(old)], tfidf[len(old):]
    taken = set(match.values())
    where = defaultdict(list)
    for i, v in enumerate(old_v):
        if i not in taken:
            for w, x in v.items():
                where[w].append((i, x))
    meaning = np.stack([vector_of[p] for p in new]) @ np.stack([vector_of[p] for p in old]).T
    pairs = []
    for j, v in enumerate(new_v):
        if j in match:
            continue
        shared = defaultdict(float)
        for w, x in v.items():
            for i, y in where.get(w, ()):
                shared[i] += x * y
        for i, s in shared.items():
            score = 0.5 * s + 0.5 * float(meaning[j, i])
            if score >= threshold:
                pairs.append((score, i, j))

    # 3. Best pairs first.
    for s, i, j in sorted(pairs, key=lambda t: (-t[0], t[1], t[2])):
        if i not in taken and j not in match:
            match[j], score_of[j] = i, s
            taken.add(i)

    # 4. Describe every paragraph.
    whole_old, whole_new = (f" {' '.join(w for p in side for w in words(p))} " for side in (old, new))
    said_before = [topic_words(s) for p in old for s in sentences(p) if ALREADY_SAID.search(s)]
    changes = []
    for j, text in enumerate(new):
        if j not in match and already_there(text, whole_old):
            changes.append(Change("same", text, text, 1.0))
        elif j not in match:
            changes.append(Change("new", new=text, words_changed=len(text.split())))
        elif words(old[match[j]]) == words(text):
            changes.append(Change("same", old[match[j]], text, 1.0))
        elif already_there(text, whole_old) and already_there(old[match[j]], whole_new):
            changes.append(Change("same", old[match[j]], text, 1.0))
        else:
            before = old[match[j]]
            changes.append(Change("edited", before, text, round(score_of[j], 3),
                                  _count_changed(before, text), newly_happened(before, text, said_before)))
    for i, text in enumerate(old):
        if i not in taken and not already_there(text, whole_new):
            changes.append(Change("removed", old=text, words_changed=len(text.split())))
    return changes

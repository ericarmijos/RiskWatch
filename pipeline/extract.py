"""Step 1: pull the Risk Factors section out of an annual report.

Works on Form 10-K (American companies, Item 1A) and Form 20-F (foreign
companies listed in the US, Item 3.D).

Reports are HTML, but every company lays them out differently. The three
problems this file solves:

1. Styling can split a word into pieces ("RIS" + "K FACTORS"). We join inline
   tags without adding spaces, and only break lines at block tags.
2. "Item 1A" shows up in the table of contents, in page headers and in cross
   references. We collect every possible start, then score each section.
3. Some companies (mostly banks) never print "Item 1A" next to the section.
   For those we fall back to a plain "Risk Factors" heading, including the
   style where the heading runs into the paragraph ("RISK FACTORS. The ...").
"""
import re
from dataclasses import dataclass, field
from html.parser import HTMLParser

BLOCK_TAGS = {
    "p", "div", "tr", "td", "th", "li", "table", "br", "hr", "ul", "ol",
    "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "title",
}
SKIP_TAGS = {"script", "style", "ix:header", "head"}

MIN_SECTION = 4_000       # characters; anything shorter is a contents line or a stub
MAX_SECTION = 700_000

ITEM_1A = re.compile(r"^(part\s+i\W+)?item\s*1a\b\W*(risk\s+factors\b)?", re.I)
PLAIN_START = re.compile(r"^(1a\W+)?risk\s+factors\W*$", re.I)
ITEM_END = re.compile(
    r"^(part\s+i\W+)?item\s*(1b|1c|2)\b\W*(unresolved|cybersecurity|properties|$)", re.I
)
PLAIN_END = re.compile(
    r"^(unresolved\s+staff\s+comments|cybersecurity(\s+risk\s+management.*)?|"
    r"(description\s+of\s+)?propert(y|ies)|legal\s+proceedings|"
    r"quantitative\s+and\s+qualitative\s+disclosures\s+about\s+(market\s+)?risk|"
    r"management.s\s+discussion\s+and\s+analysis.*|"
    r"sustainability.*|managing\s+global\s+risk.*|"
    r"forward.looking\s+statements|selected\s+financial\s+data)\W*$",
    re.I,
)
RUN_IN_START = re.compile(r"^RISK FACTORS\.\s+[A-Z]")
RUN_IN_END = re.compile(r"^(LEGAL PROCEEDINGS|PROPERTIES|CYBERSECURITY|UNRESOLVED STAFF COMMENTS)\.\s")
# Form 20-F: risks are part D of Item 3 and stop where Item 4 begins.
FOREIGN_START = re.compile(r"^((item\s*)?3?\W*d\W+)?(forward.looking\W*statements\s+and\s+)?risk\s+factors\W*$", re.I)
FOREIGN_END = re.compile(r"^(item\s*4a?\b|information\s+on\s+the\s+(company|corporation|group|bank)\W*$)", re.I)
RISK_WORDS = re.compile(
    r"\b(could|may|might|adversely|harm|risks?|material(ly)?|uncertain\w*)\b", re.I
)
BY_REFERENCE = re.compile(r"incorporated\s+(herein\s+)?by\s+reference|can\s+be\s+found\s+in", re.I)
NOT_REQUIRED = re.compile(
    r"not\s+(applicable|required)|smaller\s+reporting\s+compan", re.I
)
PAGE_NOISE = re.compile(
    r"^(\W*\d{1,3}\W*|table\s+of\s+contents|parts?\s+i+v?(\s+and\s+i+)?\W*|"
    r"(part\s+i\W+)?item\s*1a\W*(risk\s+factors\W*)?|risk\s+factors\W*|"
    r"item\s*1b(\W+1c)?\W*|index|back\s+to\s+contents|"
    r"this\s+page\s+intentionally\s+left\s+blank\W*)$", re.I
)


@dataclass
class Section:
    """What we found, how we found it, and if nothing, why."""
    status: str                       # "ok", "not_required", "by_reference", "not_found"
    method: str = ""                  # which kind of heading matched
    paragraphs: list = field(default_factory=list)

    @property
    def text(self):
        return "\n".join(self.paragraphs)


class _BlockReader(HTMLParser):
    """Turn HTML into a list of text lines, one per visual block."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lines, self._buf, self._skip = [], [], 0

    def _flush(self):
        line = re.sub(r"\s+", " ", "".join(self._buf).replace("\u200b", "")).strip()
        if line:
            self.lines.append(line)
        self._buf = []

    def handle_starttag(self, tag, attrs):
        if tag in SKIP_TAGS:
            self._skip += 1
        elif tag in BLOCK_TAGS:
            self._flush()

    def handle_startendtag(self, tag, attrs):
        if tag in BLOCK_TAGS:
            self._flush()

    def handle_endtag(self, tag):
        if tag in SKIP_TAGS:
            self._skip = max(0, self._skip - 1)
        elif tag in BLOCK_TAGS:
            self._flush()

    def handle_data(self, data):
        if not self._skip:
            self._buf.append(data)

    def close(self):
        super().close()
        self._flush()


def html_to_lines(html):
    reader = _BlockReader()
    reader.feed(html)
    reader.close()
    return reader.lines


def _score(lines):
    """Length times how much the text sounds like risk language.

    Length alone picks the wrong section when a report mentions risk factors
    early and a long business section follows.
    """
    text = " ".join(lines)
    if not MIN_SECTION <= len(text) <= MAX_SECTION:
        return 0.0
    words = max(1, len(text) // 6)
    density = len(RISK_WORDS.findall(text)) / words
    return len(text) * min(density / 0.03, 1.0) ** 2


def _best_section(lines, is_start, is_end):
    starts = [i for i, line in enumerate(lines) if is_start(line)]
    ends = [i for i, line in enumerate(lines) if is_end(line)]
    best, best_score = None, 0.0
    for start in starts:
        end = next((e for e in ends if e > start), None)
        if end is None:
            continue
        score = _score(lines[start + 1:end])
        # ">" keeps the earliest start, so page headers that repeat
        # "Item 1A" inside the section never cut off the beginning.
        if score > best_score:
            best, best_score = (start, end), score
    return best


def _clean(lines):
    """Drop page furniture, then rejoin sentences that a page break cut."""
    def shape(line):
        return re.sub(r"\d+", "#", line)

    # A short line that repeats with only its page number changing is a
    # header or footer, for example "Bank of America 21", "Bank of America 22".
    counts = {}
    for line in lines:
        counts[shape(line)] = counts.get(shape(line), 0) + 1

    kept = []
    for line in lines:
        if PAGE_NOISE.match(line) or not re.search(r"\w", line):
            continue
        if len(line) < 90 and counts[shape(line)] >= 4:
            continue
        cut_by_page = (
            kept
            and line[0].islower()
            and not re.search(r"([.!?:;,”\"]|\b(and|or))$", kept[-1])
        )
        if cut_by_page:
            kept[-1] += " " + line
        else:
            kept.append(line)
    return kept


def extract_risk_factors(html, form="10-K"):
    lines = html_to_lines(html)
    if form == "20-F":
        found = _best_section(lines, lambda l: len(l) < 90 and FOREIGN_START.match(l),
                              lambda l: len(l) < 120 and FOREIGN_END.match(l))
        return Section("ok", "foreign", _clean(lines[found[0] + 1:found[1]])) if found else Section("not_found")
    attempts = [
        ("item_heading",
         lambda l: len(l) < 200 and ITEM_1A.match(l),
         lambda l: len(l) < 200 and ITEM_END.match(l)),
        ("plain_heading",
         lambda l: len(l) < 60 and PLAIN_START.match(l),
         lambda l: len(l) < 120 and (PLAIN_END.match(l) or ITEM_END.match(l))),
        ("run_in_heading", RUN_IN_START.match, RUN_IN_END.match),
    ]
    for method, is_start, is_end in attempts:
        found = _best_section(lines, is_start, is_end)
        if found:
            first = found[0] if method == "run_in_heading" else found[0] + 1
            return Section("ok", method, _clean(lines[first:found[1]]))

    # Nothing usable: say why, so a gap is never silent.
    for i, line in enumerate(lines):
        if ITEM_1A.match(line) and len(line) < 200:
            nearby = " ".join(lines[i:i + 5])
            if BY_REFERENCE.search(nearby):
                return Section("by_reference")
            if NOT_REQUIRED.search(nearby):
                return Section("not_required")
    return Section("not_found")

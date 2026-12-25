"""Run with: python3 -m unittest"""
import json
import pathlib
import tempfile
import unittest
from unittest import mock

import numpy as np

from pipeline import collect
from pipeline.compare import compare, word_diff
from pipeline.embed import MODEL_DIR, Tokenizer, load, save
from pipeline.extract import extract_risk_factors, html_to_lines


RISK = "Our business could be harmed if suppliers fail, which may adversely affect results. "
BODY = "".join(f"<p>{RISK * 3}Risk number {n} is material.</p>" for n in range(20))


def page(*parts):
    return "<html><body>" + "".join(parts) + "</body></html>"


class ExtractTests(unittest.TestCase):
    def test_word_split_by_styling_is_joined(self):
        self.assertEqual(html_to_lines("<p>RIS<span>K FACTORS</span></p>"), ["RISK FACTORS"])

    def test_contents_line_is_not_the_section(self):
        contents = "<p>Item 1A. Risk Factors</p><p>16</p><p>Item 1B. Unresolved Staff Comments</p>"
        s = extract_risk_factors(page(contents, "<p>ITEM 1A. RISK FACTORS</p>", BODY,
                                      "<p>ITEM 1B. UNRESOLVED STAFF COMMENTS</p>"))
        self.assertEqual((s.status, len(s.paragraphs)), ("ok", 20))

    def test_page_headers_do_not_cut_the_start(self):
        half = BODY[:len(BODY) // 2].rsplit("<p>", 1)
        body = half[0] + "<div>Item 1A</div><p>" + half[1] + BODY[len(BODY) // 2:]
        s = extract_risk_factors(page("<p>ITEM 1A. RISK FACTORS</p>", body, "<p>Item 1B. Unresolved</p>"))
        self.assertEqual(len(s.paragraphs), 20)

    def test_bank_style_heading_without_item_number(self):
        s = extract_risk_factors(page("<p>RISK FACTORS</p>", BODY, "<p>UNRESOLVED STAFF COMMENTS</p>"))
        self.assertEqual((s.status, s.method), ("ok", "plain_heading"))

    def test_heading_inside_the_paragraph(self):
        s = extract_risk_factors(page("<p>RISK FACTORS. The following is important.</p>", BODY,
                                      "<p>LEGAL PROCEEDINGS. Refer to Note 1.</p>"))
        self.assertEqual((s.status, s.method), ("ok", "run_in_heading"))

    def test_sentence_cut_by_a_page_break_is_rejoined(self):
        s = extract_risk_factors(page("<p>ITEM 1A. RISK FACTORS</p>", BODY, "<p>We depend on a small</p><p>12</p>"
                                      "<p>number of customers.</p>", "<p>ITEM 1B. UNRESOLVED STAFF COMMENTS</p>"))
        self.assertEqual(s.paragraphs[-1], "We depend on a small number of customers.")

    def test_every_miss_has_a_reason(self):
        head = "<p>ITEM 1A. RISK FACTORS</p>"
        self.assertEqual(extract_risk_factors(page(head, "<p>Not applicable.</p>")).status, "not_required")
        self.assertEqual(extract_risk_factors(page(head, "<p>Incorporated by reference.</p>")).status, "by_reference")
        self.assertEqual(extract_risk_factors(page("<p>Hello</p>")).status, "not_found")


class Vectors(dict):
    """Gives every paragraph the same meaning vector, so only shared words decide."""
    def __missing__(self, text):
        return np.array([0.6, 0.8])


class CompareTests(unittest.TestCase):
    A = "Tariffs on imported steel could raise our costs and reduce our margins next year."
    B = "Hackers could break into our payment systems and steal customer card numbers."

    def test_same_new_and_removed(self):
        meaning = Vectors({self.A: np.array([1.0, 0.0]), self.B: np.array([0.0, 1.0])})
        self.assertEqual([c.status for c in compare([self.A], [self.A], meaning)], ["same"])
        self.assertEqual(sorted(c.status for c in compare([self.A], [self.B], meaning)), ["new", "removed"])

    def test_rewritten_risk_is_matched_by_meaning(self):
        rewritten = "Import duties on steel may make our products more expensive to build."
        close = Vectors({self.A: np.array([1.0, 0.0]), rewritten: np.array([0.98, 0.199])})
        self.assertEqual([c.status for c in compare([self.A], [rewritten], close)], ["edited"])

    def test_a_paragraph_split_in_two_is_not_news(self):
        both = f"{self.A} {self.B}"
        meaning = Vectors()
        self.assertEqual({c.status for c in compare([both], [self.A, self.B], meaning)}, {"same"})
        self.assertEqual({c.status for c in compare([self.A, self.B], [both], meaning)}, {"same"})

    def test_flags_could_becoming_have(self):
        before = "A cyberattack on our systems could cause losses and damage our reputation with customers."
        after = "A cyberattack on our systems occurred and we have incurred losses that damage our reputation with customers."
        change, = compare([before], [after], Vectors())
        self.assertIn("have incurred", change.happened)

    def test_diff_rebuilds_both_versions(self):
        old, new = "we could incur large costs", "we have incurred large legal costs"
        parts = word_diff(old, new)
        self.assertEqual(" ".join(t for k, t in parts if k != "add"), old)
        self.assertEqual(" ".join(t for k, t in parts if k != "del"), new)


class CollectTests(unittest.TestCase):
    def test_finds_two_reports_across_pages_and_the_notices_since(self):
        keys = ("form", "accessionNumber", "filingDate", "reportDate", "primaryDocument", "items")
        def page(*rows):
            return dict(zip(keys, map(list, zip(*rows))))
        first = page(("8-K", "1-1", "2026-05-01", "2026-05-01", "a.htm", "5.02"),
                     ("10-K/A", "1-2", "2026-03-01", "2025-12-31", "b.htm", ""),
                     ("10-K", "1-3", "2026-02-01", "2025-12-31", "c.htm", ""))
        second = page(("8-K", "1-4", "2025-06-01", "2025-06-01", "d.htm", "1.01"),
                      ("10-K", "1-5", "2025-02-01", "2024-12-31", "e.htm", ""))
        def get(url):
            return json.dumps(second if url.endswith("older.json") else
                              {"filings": {"recent": first, "files": [{"name": "older.json"}]}})
        with mock.patch.object(collect, "get", get):
            reports, events = collect.company_filings(1)
        self.assertEqual([r["period"] for r in reports], ["2025-12-31", "2024-12-31"])
        self.assertEqual([e["items"] for e in events], ["5.02"])


class VectorTests(unittest.TestCase):
    def test_refuses_vectors_made_from_reordered_paragraphs(self):
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder) / "vectors.npz"
            save(path, ["first", "second"], np.eye(2, dtype=np.float32))
            self.assertEqual(load(path, ["first", "second"]).shape, (2, 2))
            with self.assertRaises(SystemExit):
                load(path, ["second", "first"])


class TokenizerTests(unittest.TestCase):
    def test_splits_like_the_original_model(self):
        tokenize = Tokenizer(MODEL_DIR / "vocab.txt")
        names = {i: w for w, i in tokenize.ids.items()}
        self.assertEqual([names[i] for i in tokenize("Cyber-attacks, déjà vu.")],
                         ["[CLS]", "cyber", "-", "attacks", ",", "de", "##ja", "vu", ".", "[SEP]"])


if __name__ == "__main__":
    unittest.main()

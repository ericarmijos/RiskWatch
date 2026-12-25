import tempfile
import unittest

import numpy as np

from pipeline import store
from pipeline.compare import compare
from pipeline.embed import unique_paragraphs
from pipeline.extract import extract_risk_factors
from pipeline.moves import moves
from pipeline.years import by_year
from pipeline.stock_test import cosine, counts, fifths, pairs, pick_years, run

DATES = np.array([f"2025-{m:02d}-{d:02d}" for m in range(1, 13) for d in range(1, 29)])


class Moves(unittest.TestCase):
    def setUp(self):
        self.closes = np.full((len(DATES), 8), 100.0)
        self.sectors = np.array([""] + ["Energy"] * 7)

    def test_clock_starts_after_the_filing_day(self):
        self.closes[9:, 1] = 200                     # doubles on the filing day itself
        got = moves(self.closes, 1, self.sectors, DATES, DATES[9])
        self.assertEqual(got[1][0], 0)
        self.assertEqual(got[63][0], 0)

    def test_market_and_industry_are_measured_over_the_same_days(self):
        self.closes[11:, 0], self.closes[11:, 2:] = 110, 120
        self.assertEqual(moves(self.closes, 1, self.sectors, DATES, DATES[9])[1], [0, 0.1, 0.2])

    def test_unfinished_window_is_left_out(self):
        self.assertNotIn(126, moves(self.closes, 1, self.sectors, DATES, DATES[-60]))


class ChangeScore(unittest.TestCase):
    def test_same_words_score_one(self):
        a = counts({"paragraphs": ["A flood could harm us."]})
        self.assertAlmostEqual(cosine(a, a), 1)

    def test_only_reports_a_year_apart_are_paired(self):
        text = ["A flood could harm our business this year. " * 200]
        report = lambda filed: {"filed": filed, "form": "10-K", "status": "ok", "paragraphs": text}
        company = {"ticker": "X", "reports": [report("2025-02-20"), report("2024-02-21"), report("2021-02-20")]}
        self.assertEqual([r["filed"] for r in pairs([company], {})], ["2025-02-20"])


class TheTest(unittest.TestCase):
    def rows(self, effect):
        r = np.random.default_rng(5)
        out = []
        for year in range(2015, 2024):
            market = r.normal(0.1, 0.1)
            for k in range(300):
                score = r.random()
                move = market + effect * score + r.normal(0, 0.3)
                out.append({"ticker": f"T{k}", "filed": f"{year}-02-20", "year": year, "cosine": score, "moves": {250: [move, market, market]}})
        return out

    def test_first_fifth_rewrote_the_most(self):
        rows = self.rows(0)
        group = fifths(rows, "cosine")
        first = [r["cosine"] for r in rows if group[r["ticker"], r["filed"]] == 0]
        last = [r["cosine"] for r in rows if group[r["ticker"], r["filed"]] == 4]
        self.assertLess(np.mean(first), np.mean(last))

    def test_finds_an_effect_that_is_there(self):
        result = run(self.rows(0.2), draws=500)
        self.assertEqual(result["answer"], "worse")
        self.assertAlmostEqual(result["gap"], -16, delta=5)

    def test_says_nothing_when_there_is_nothing(self):
        self.assertEqual(run(self.rows(0), draws=500)["answer"], "none")


class Years(unittest.TestCase):
    def test_counts_companies_not_mentions(self):
        report = lambda text: {"filed": "2025-02-20", "form": "10-K", "status": "ok", "paragraphs": [text]}
        companies = [{"ticker": f"T{i}", "reports": [report("AI AI AI" if i < 30 else "We said it plainly.")]} for i in range(120)]
        self.assertEqual(by_year(companies)["subjects"][0]["share"], [25.0])


class YearsAsTheUnit(unittest.TestCase):
    def test_a_few_big_years_are_not_enough(self):
        self.assertEqual(pick_years([{"gap": g} for g in (-23, -18, -14, 1, 6, 7, 10, 0)])["answer"], "none")

    def test_a_steady_gap_is(self):
        self.assertEqual(pick_years([{"gap": g} for g in (-5, -4, -6, -3, -5, -7, -4, -5)])["answer"], "worse")


class EveryParagraphGetsAVector(unittest.TestCase):
    def test_hyphenated_words_are_counted_the_same_way_everywhere(self):
        text = "•interruption of service from third-party service providers"
        company = {"reports": [{"paragraphs": [text]}, {"paragraphs": [text + " again"]}]}
        kept = unique_paragraphs([company])
        self.assertEqual(len(kept), 2)
        compare([text], [text + " again"], {t: np.ones(3) for t in kept})


class Storage(unittest.TestCase):
    def test_parts_come_back_sorted(self):
        with tempfile.TemporaryDirectory() as folder:
            for part, ticker in enumerate("BA"):
                with store.write(f"{folder}/filings-{part}.jsonl.xz") as f:
                    f.write('{"ticker": "%s"}\n' % ticker)
            self.assertEqual([c["ticker"] for c in store.read(folder)], ["A", "B"])


class ForeignReports(unittest.TestCase):
    def test_reads_part_d_of_item_3(self):
        risk = "<p>Our business could be harmed and results may be materially adversely affected by this risk.</p>"
        page = ("<p>Item 3.</p><p>Key Information</p><p>Item 4.</p><p>Information on the Company</p>"
                "<p>Item 3. Key Information</p><p>D. Risk Factors</p>" + risk * 80 +
                "<p>Item 4. Information on the Company</p><p>We were founded in 1987.</p>")
        section = extract_risk_factors(page, "20-F")
        self.assertEqual((section.status, len(section.paragraphs)), ("ok", 80))


if __name__ == "__main__":
    unittest.main()

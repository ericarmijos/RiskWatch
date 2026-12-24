import random
import unittest

from pipeline.extract import extract_risk_factors
from pipeline.market import beat_market, compare_changers, move_after

DAYS = [f"2025-01-{d:02d}" for d in range(1, 11)]


class MoveAfter(unittest.TestCase):
    def test_clock_starts_the_day_after_the_filing(self):
        jump_on_filing_day = [100, 100, 200, 200, 210, 220, 220, 220, 220, 220]
        self.assertAlmostEqual(move_after((DAYS, jump_on_filing_day), "2025-01-03", 2), 0.10)

    def test_unfinished_window_is_left_out(self):
        self.assertIsNone(move_after((DAYS, [100] * 10), "2025-01-08", 5))

    def test_market_move_is_taken_off(self):
        stock = (DAYS, [100 + i for i in range(10)])
        self.assertAlmostEqual(beat_market(stock, stock, "2025-01-02", 3), 0)


class CompareChangers(unittest.TestCase):
    def rows(self, effect, n=300):
        r = random.Random(4)
        return [(c, -effect * c + r.gauss(0, 0.2)) for c in (r.random() for _ in range(n))]

    def test_finds_an_effect_that_is_there(self):
        self.assertEqual(compare_changers(self.rows(0.3))["answer"], "changers did worse")

    def test_says_nothing_when_there_is_nothing(self):
        self.assertEqual(compare_changers(self.rows(0))["answer"], "no clear difference")

    def test_refuses_a_tiny_sample(self):
        self.assertEqual(compare_changers(self.rows(0.3, 12))["answer"], "not enough companies")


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

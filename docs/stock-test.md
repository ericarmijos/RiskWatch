# The stock test: the plan

Written on December 24, 2026, before collecting the data or seeing a single result. Anything changed later is listed at the bottom.

## Question

When a company rewrites more of its risk section than others do, does its stock do worse over the next year?

A 2020 study says yes. Cohen, Malloy and Nguyen ("Lazy Prices," *Journal of Finance*) looked at American companies from 1995 to 2014. This test asks whether it still holds for S&P 500 companies after that study ended.

## Data

- Every Form 10-K filed since January 2014 by companies that are in the S&P 500 today.
- Each report is paired with the same company's report from the year before. The two filings must be 300 to 430 days apart, and both risk sections must be readable.
- Daily stock prices, adjusted for splits and dividends. The market is SPY, a fund that follows the S&P 500.

## Change score

Count every word in both risk sections and measure how closely the counts line up (cosine similarity, one of the study's own measures). Lower means more was rewritten.

Companies are ranked against others that filed in the same year and split into fifths. "Changers" are the fifth that rewrote the most. "Non-changers" are the fifth that rewrote the least.

## Stock move

- Start at the first closing price **after** the filing day. Many reports come out in the evening, so nobody could have bought any sooner.
- Measure the next 250 trading days, about one year.
- Subtract what the market did over the same days.
- If the 250 days are not over yet, the report is left out.

## Main result

For each year, take the average move of the changers minus the average move of the non-changers. Then average the years, each counting the same.

The range around that number comes from redoing the math 5,000 times with companies picked at random. All of a company's years stay together, because they are not independent.

## How it will be judged

- The whole 95% range is below zero: changers did worse. It matches the study.
- The whole range is above zero: changers did better. It contradicts the study.
- The range includes zero: no clear difference. That is what the site will say, even if the average looks good.

## Extra checks, reported either way

1. The same test over 63 and 126 trading days.
2. Compared with companies in the same industry instead of the whole market.
3. A second change score (Jaccard: the share of distinct words the two sections have in common).
4. The 250 trading days **before** the report. If changers were already falling, the rewrite may be describing bad news, not warning about it.
5. Year by year, to see whether one year drives the result.

## Known limits

- Only companies in the index today are included. Ones that failed or were dropped are missing, which can hide bad outcomes.
- About ten years is not many, and companies in one year move together.
- This is a test of one idea. It is not investment advice.

## Changes since this was written

No rule above was changed. After the main result was known, two harder checks were added, because the gap turned out to lean on a few years:

1. The same test without the single year that has the biggest gap.
2. A range that comes from picking whole years at random instead of companies.

They are shown on the site in their own table, marked as added later.

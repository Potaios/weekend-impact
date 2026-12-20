# Architecture

A Python pipeline writes one JSON file. A static website reads it. There is no server, database or build step.

```
Binance ZIPs -> data/raw -> data/processed -> docs/data/results.json -> docs/index.html
   download       build          estimate + export                         website
```

## Files

```
config.toml                  All settings
check_data.py                Checks data access (already written)
weekend_impact/
  __main__.py                Command line
  download.py                Fetch ZIPs, verify checksums, skip files already held
  build.py                   Parse, clean, make 5-minute bars
  estimate.py                Size-matched comparison, regression, robustness and exploratory checks
  export.py                  Write results.json
tests/
  test_build.py
  test_estimate.py
  test_pipeline.py
docs/                        The website, served by GitHub Pages
  index.html                 Structure and fixed explanations. Holds no results
  style.css
  app.js                     Reads results.json and writes every result and heading
  charts.js                  Draws the charts as SVG. Knows nothing about results
  .nojekyll                  Tells GitHub Pages to serve the files as they are
  fonts/                     Archivo (one file) and its license
  images/opening.png         Screenshot for the README. Not used by the website
  data/results.json          Committed
report/                      The written report. Not updated by the pipeline
  weekend-price-impact.md
  weekend-price-impact.pdf
  figure.png
data/                        Not committed
  raw/  processed/
```

## Commands

```
python -m weekend_impact download
python -m weekend_impact build
python -m weekend_impact estimate      # also exports results.json
python -m weekend_impact all
```

`--through YYYY-MM` sets the last month for the ongoing sample. Without it, only the primary and confirmation samples run. Running a command twice must give the same results.

Downloads use `truststore` to verify connections with the operating system's certificates, as in `check_data.py`. Never turn certificate checks off.

If a monthly file is missing (HTTP 404), stop with a message naming the file. Never continue silently with a partial sample.

## results.json

Full precision in the file; round only on the website. Use `null` for anything not estimated.

The `robustness` ids are, in order: `volatility_volume`, `weekend_alternate`, `bins_10`, `bins_40`, `weekly_bootstrap`.

The `exploratory` ids are, in order: `prior_volatility_1h`, `prior_volatility_4h`, `prior_volatility_24h`. They were added after seeing the first results, so they are never placed under `robustness` and never change `conclusion`. `status` is `planned_test` only for `prior_volatility_1h` in the `ongoing` sample, and `exploratory` everywhere else. `weekend_share_matched` is the share of weekend bars, within the flow-size edges, that had weekday bars to compare with.

```
{
  "schema_version": 1,
  "generated_at": "UTC timestamp",
  "code_commit": "git hash or null",
  "is_synthetic": false,
  "samples": [{
    "id": "primary | confirmation | ongoing | month-YYYY-MM",
    "symbol": "BTCUSDT", "start": "2025-12", "end": "2026-11",
    "n_bars": 0, "n_days": 0, "n_weekend_days": 0, "n_bars_dropped": 0,
    "main": {
      "unit": "bps at matched flow size",
      "weekday": {"estimate": 0, "ci_low": 0, "ci_high": 0},
      "weekend": {"estimate": 0, "ci_low": 0, "ci_high": 0},
      "difference": {"estimate": 0, "ci_low": 0, "ci_high": 0},
      "ratio": {"estimate": 0, "ci_low": 0, "ci_high": 0}
    },
    "straight_line": {"unit": "bps per $1 million", "weekday": {}, "weekend": {}, "difference": {}, "ratio": {}},
    "conclusion": "higher | higher_small | lower | unclear",
    "robustness": [{"id": "", "label": "", "unit": "", "weekday": {}, "weekend": {}, "difference": {}, "ratio": {}}],
    "by_hour": [{"hour_utc": 0, "weekday": {}, "weekend": {}, "ratio": {}}],
    "flow_bins": [{"flow_low_musd": 0, "flow_high_musd": 0, "weekday_return_bps": 0, "weekend_return_bps": 0, "n_weekday": 0, "n_weekend": 0}],
    "context": {"median_daily_volume_musd": {"weekday": 0, "weekend": 0}, "median_daily_volatility_bps": {"weekday": 0, "weekend": 0}},
    "exploratory": [{"id": "", "label": "", "unit": "", "status": "exploratory | planned_test", "lookback_hours": 1, "n_weekday": 0, "n_weekend": 0, "weekend_share_matched": 0.5, "weekday": {}, "weekend": {}, "difference": {}, "ratio": {}}]
  }]
}
```

## Website

One page, told as a case study, for a reader who knows basic finance but not market microstructure. They should get the finding in 30 seconds, the reasoning in 3 minutes, and the details if they want them. In this order:

1. **Finding.** A headline in plain words, built from `conclusion`. It must read correctly for every possible conclusion. The ratio and its interval come directly below it, with how the result compares with the original hypothesis. Then two bars of the same width, starting at zero: the weekday and weekend moves, with intervals. The author's name sits beside the headline.

   **Beside the headline, in a dashed frame:** one sentence on section 6, whether the look-backs disagree, and a link to it. It carries the same on-page note as section 6. It never changes the headline. On a common desktop screen it is visible without scrolling.
2. **Question.** Why it was asked, and what was expected before any data was analyzed.
3. **Key ideas.** Net taker flow, price impact and basis points, each with a small example. Made-up numbers are labeled "Illustration".
4. **Approach.** Size matching in four drawn steps, then why a straight line can mislead, shown with made-up data in which impact is identical on every day.
5. **Results.** Average move by flow size, weekday against weekend, for the latest year, with a slider to read one size group. Then the headline ratio for both coins and both years, as intervals. Then the straight-line result with the warning about it. A note on the page says that the largest flows are left out.
6. **Twist.** Every look-back in `exploratory`, as ratios with intervals, under the headline ratio for comparison. On the page itself, not only in a tooltip: "Added after seeing the results. Exploratory, and not part of the conclusion." Where `status` is `planned_test`, label it "Planned test, interim" until the ongoing sample's `end` is 2027-11.
7. **How sure.** What supports the finding and what weakens it, side by side, for both coins. Then every robustness check as ratios, with a line at 1.0. Then what the project cannot show. Two checks need a note on the page itself, not only in a tooltip:
   - Beside `volatility_volume`: "A ratio of 1 here does not mean equal impact per dollar. This check asks a different question from the headline." Set it apart from the other checks, in its own panel below them on the same scale, because the line at 1.0 does not mean the same thing for it.
   - Beside `weekly_bootstrap`: "Same estimate as the headline by design. Only the interval can change."
8. **Lessons.** What was added to the method and when, what was learned, and the planned test. The change log part is taken only from `spec/METHODS.md`. The part called "What I learned" is the author's own reflection.
9. **New months.** Hidden, in the page and in the navigation, until the ongoing sample exists. All new months combined, each month alone, and the planned test.
10. **Details.** Expandable: headline numbers, every size group for both years, impact by hour (labeled exploratory), median daily volume and volatility, data used, and the method in brief with a link to `spec/METHODS.md` on GitHub, because GitHub Pages serves only `docs/`.

Sections 3, 4 and 6 each end with a "Check your understanding" question. The answer expands.

A Bitcoin/Ether switch sits above each detailed chart in sections 5, 6, 7 and 10. All the switches move together. Headings, the opening and the four-interval chart in section 5 do not change with it, except the heading that describes the size chart.

Rules:

- Plain HTML, CSS and JavaScript, with no build step and no libraries. The font is in `docs/fonts/`, so the page loads nothing from another server.
- Every result comes from `results.json`. Nothing is typed into the HTML. The only numbers in `index.html` are method settings and labeled illustrations.
- Show an error message if the JSON fails to load. Show a large "SYNTHETIC DATA" banner if `is_synthetic` is anything but false.
- Use relative paths for the site's own files, because GitHub Pages serves the site from a subfolder.
- Works on a phone, with a keyboard, and with reduced motion. No text is smaller than 14 pixels, including inside charts.
- Every chart of results has its numbers in a table on the page, which may be folded.
- The key limits stay visible. Tables may be folded.
- Give the dates of each year beside its result. In sentences, call the primary sample "the latest year" and the confirmation sample "the earlier year".

Visual rules:

- The page grid is a week: five parts for the story and two parts for notes. The two note columns are tinted only where there is a note. The grid never sets the size of data.
- Weekdays are black, with solid lines and dots. Weekends are blue, with dashed lines and diamonds. In ratio charts, a filled dot is the latest year, an open dot the earlier year, and a triangle new months. Color is never the only cue.
- A dashed frame always means exploratory.

Wording rules in `app.js`. They choose words only. They are not part of the method and never change `conclusion`:

- **"Higher", "lower" or "no clear difference"** for any comparison: whether its 95% interval for the difference excludes 0. The by-hour counts use the ratio's interval and 1.0 instead, because the file has no hourly differences.
- **"Borderline":** the interval excludes 0 by less than one twentieth of its own width.
- **"Mostly disappears":** the headline is clear, the 1-hour matched difference is not, and more than half of the ratio's distance from 1.0 is gone.
- **"A likely explanation, not a proven one":** shown only if the conclusion is `lower`, weekends were calmer, and the 1-hour matched difference is not clear.
- **"The two lines nearly overlap for small flows and separate for larger ones":** for the coin shown, in the latest year, the average gap in the lower half of the size groups is under a quarter of the gap in the upper half, and the upper gap is more than one twentieth of the weekday move there. Otherwise the heading only names the chart. This describes a pattern in the chart. It is not a test, and the page says so.
- **"Supports" or "weakens":** a check supports the finding if all its results, for every coin and year, read the same way as the headline for that coin and year. Otherwise it is listed as weakening it. `volatility_volume` is in neither list, because it asks a different question.
- **Rounding:** two decimals, with more when rounding would otherwise show exactly 1.00 for a ratio or 0.00 for a difference.

The site cannot read `config.toml`, so `app.js` holds two values fixed in `spec/METHODS.md`: the planned test's last month (2027-11) and the 0.94 ratio that triggers its warning about incomplete matching. If either changes in the method, change it in `app.js` too. The fixed text in `index.html` also describes the method in words, so check it as well.

Preview with `python -m http.server --directory docs`, then open http://localhost:8000. Opening the HTML file directly will not work, because browsers block it from loading the JSON.

## Required tests

- Millisecond and microsecond timestamps give the same UTC time.
- Net flow is positive when takers are net buyers.
- A gap removes the incomplete bar and the return that follows it.
- Friday 23:55 UTC is a weekday; Saturday 00:00 UTC is a weekend.
- With simulated linear impact of 2.0 on weekdays and 3.0 on weekends, the straight-line model recovers both.
- With simulated concave impact that is identical on all days, and smaller weekend flows, the straight-line model shows a false weekend effect and the size-matched ratio is close to 1.
- With simulated weekend impact 20% higher at every size, the size-matched ratio is close to 1.2.
- The same seed gives the same intervals.
- Whole-week resampling leaves the estimates unchanged, uses Monday to Sunday UTC weeks, and gives a wider weekend interval when a Saturday and its Sunday share a shock.
- Prior volatility leaves out the bar itself, is missing after a gap, and can look back past the start of a sample.
- With simulated weekends that differ only in being calm more often, prior-volatility matching removes at least three quarters of the size-matched gap.
- Adding 20% to simulated weekend impact raises the prior-volatility ratio by about 20%.
- The exploratory section never changes `conclusion`, and only the 1-hour version in the ongoing sample is marked as the planned test.

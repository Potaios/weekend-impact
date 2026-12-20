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
  index.html
  style.css
  app.js
  .nojekyll                  Tells GitHub Pages to serve the files as they are
  lib/                       The charting library (Chart.js 4.5.1) and its license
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

One page, for a reader who knows basic finance but not market microstructure. In this order:

1. **The answer.** One sentence built from `conclusion`, with the ratio and its interval. The sentence must read correctly for every possible conclusion. Under it: the size of the difference in basis points, how the result compares with the original hypothesis, the headline for both coins and both years, and whether each coin meets the rule for "confirmed".

   **Directly below, in a frame marked exploratory:** a short summary of section 4, with every look-back for BTC and a sentence on ETH. It carries the same on-page note as section 4 and links to it. It never changes the answer.
2. **Main comparison.** Weekday and weekend price moves at matched flow sizes, with 95% intervals. Below it, median daily volume and volatility. The toggle between BTC and ETH sits above this section, stays in view, and controls the charts in sections 2 to 6.
3. **Does it hold up?** Primary, confirmation and every robustness check as ratios, with a line at 1.0. Above the chart, a list for both coins of what disagrees with the headline or only just agrees with it. Two checks need a note on the page itself, not only in a tooltip:
   - Beside `volatility_volume`: "A ratio of 1 here does not mean equal impact per dollar. This check asks a different question from the headline." Set it apart from the other checks, in its own panel below them on the same scale, because the line at 1.0 does not mean the same thing for it.
   - Beside `weekly_bootstrap`: "Same estimate as the headline by design. Only the interval can change."
4. **Is it the weekend, or the calm?** Every look-back in `exploratory`, as ratios with intervals, on a separate chart from section 3. On the page itself, not only in a tooltip: "Added after seeing the results. Exploratory, and not part of the conclusion." Where `status` is `planned_test`, label it "Planned test, interim" until the ongoing sample's `end` is 2027-11.
5. **Same size, different day.** Average directional return by flow bin, weekday against weekend, one chart per year. Next to it, the straight-line result and one sentence on why it can mislead.
6. **Impact by hour (UTC).** The ratio for each hour, one chart per year. Labeled exploratory.
7. **New months.** Hidden until the ongoing sample exists. All new months combined, each month alone, and the planned test.
8. **Method and limits.** Short, with a link to `spec/METHODS.md` on GitHub, because GitHub Pages serves only `docs/`.

Rules:

- Plain HTML, CSS and JavaScript, plus one charting library pinned to an exact version. The library is stored in `docs/lib/`, so the page loads nothing from another server.
- Every number comes from `results.json`. Nothing is typed into the HTML.
- Show an error message if the JSON fails to load. Show a large "SYNTHETIC DATA" banner if `is_synthetic` is true.
- Use relative paths for the site's own files, because GitHub Pages serves the site from a subfolder.
- Works on a phone. Do not rely on color alone to tell weekday from weekend.
- Every chart has its numbers in a table on the page.
- Sections 1 to 6 call the primary sample "Latest year" and the confirmation sample "Earlier year", and give the dates.

Wording rules in `app.js`. They choose words only. They are not part of the method and never change `conclusion`:

- **"Higher", "lower" or "no clear difference"** for any comparison: whether its 95% interval for the difference excludes 0. The by-hour counts use the ratio's interval and 1.0 instead, because the file has no hourly differences.
- **"Borderline":** the interval excludes 0 by less than one twentieth of its own width.
- **"Mostly disappears":** the headline is clear, the 1-hour matched difference is not, and more than half of the ratio's distance from 1.0 is gone.
- **"A likely explanation, not a proven one":** shown only if the conclusion is `lower`, weekends were calmer, and the 1-hour matched difference is not clear.
- **Rounding:** two decimals, with more when rounding would otherwise show exactly 1.00 for a ratio or 0.00 for a difference.

The site cannot read `config.toml`, so `app.js` holds two values fixed in `spec/METHODS.md`: the planned test's last month (2027-11) and the 0.94 ratio that triggers its warning about incomplete matching. If either changes in the method, change it in `app.js` too.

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

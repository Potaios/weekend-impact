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
  estimate.py                Size-matched comparison, regression, robustness checks
  export.py                  Write results.json
tests/
  test_build.py
  test_estimate.py
docs/                        The website, served by GitHub Pages
  index.html
  style.css
  app.js
  data/results.json          Committed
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
    "context": {"median_daily_volume_musd": {"weekday": 0, "weekend": 0}, "median_daily_volatility_bps": {"weekday": 0, "weekend": 0}}
  }]
}
```

## Website

One page, for a reader who knows basic finance but not market microstructure. In this order:

1. **The answer.** One sentence built from `conclusion`, with the ratio and its interval. The sentence must read correctly for every possible conclusion.
2. **Main comparison.** Weekday and weekend price moves at matched flow sizes, with 95% intervals. Toggle between BTC and ETH.
3. **Does it hold up?** Primary, confirmation and every robustness check on one chart of ratios, with a line at 1.0. Two checks need a note on the page itself, not only in a tooltip:
   - Beside `volatility_volume`: "A ratio of 1 here does not mean equal impact per dollar. This check asks a different question from the headline." Set it apart from the other checks, because the line at 1.0 does not mean the same thing for it.
   - Beside `weekly_bootstrap`: "Same estimate as the headline by design. Only the interval can change."
4. **Same size, different day.** Average directional return by flow bin, weekday against weekend. Next to it, the straight-line result and one sentence on why it can mislead.
5. **Impact by hour (UTC).** Labeled exploratory.
6. **New months.** Hidden until the ongoing sample exists.
7. **Method and limits.** Short, with a link to `spec/METHODS.md`.

Rules:

- Plain HTML, CSS and JavaScript, plus one charting library pinned to an exact version.
- Every number comes from `results.json`. Nothing is typed into the HTML.
- Show an error message if the JSON fails to load. Show a large "SYNTHETIC DATA" banner if `is_synthetic` is true.
- Use relative paths, because GitHub Pages serves the site from a subfolder.
- Works on a phone. Do not rely on color alone to tell weekday from weekend.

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

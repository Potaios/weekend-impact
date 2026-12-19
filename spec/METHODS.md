# Methods

Fixed on 2026-12-19, before any data was analyzed. Changes go in the change log at the end.

## Question and hypothesis

For the same amount of net taker buying or selling, how much more do BTC and ETH prices move on weekends than on weekdays?

Hypothesis: impact is higher on weekends, because fewer market makers are active and liquidity is thinner.

## Data

Binance spot monthly 1-minute klines for BTCUSDT (main) and ETHUSDT (replication).

| Sample | Months | Purpose |
|---|---|---|
| Primary | 2025-12 to 2026-11 | Headline result |
| Confirmation | 2024-12 to 2025-11 | Does the result hold in another year? |
| Ongoing | 2026-12 onward | New data, added monthly |

The files have no reliable header row. Columns, in order: open time, open, high, low, close, volume, close time, quote asset volume, number of trades, taker buy base volume, taker buy quote volume, ignore.

Timestamps are in milliseconds through December 2024 and microseconds from January 2025. Detect the unit from the size of the number, not from the file name. The confirmation sample contains both.

## Cleaning

- Verify each ZIP against its `.CHECKSUM` file.
- Remove duplicate minutes. Stop with an error if duplicates disagree.
- Build 5-minute bars aligned to UTC. Drop any bar that lacks all five minutes.
- Compute a return only when the previous 5-minute bar is also present.
- Never fill in missing prices.
- Report how many bars were dropped, by month. Do not remove outliers from the main result.

## Variables

For each 5-minute bar `t`:

- **Return, in basis points:** `r = 10000 * ln(close_t / close_{t-1})`
- **Net taker flow, in millions of USDT:** `F = (2 * taker_buy_quote_volume - quote_volume) / 1,000,000`
- **Weekend:** `W = 1` if the bar opens on a Saturday or Sunday in UTC, otherwise 0

USDT is treated as approximately one US dollar. State this wherever "$" is used.

## Headline estimate: size-matched comparison

Separately for each coin and sample:

1. Give each bar a directional return, `y = sign(F) * r`. It is positive when the price moved the same way as the net flow. Drop bars where `F = 0`.
2. Make 20 bins of `|F|`. The edges are evenly spaced quantiles, from 0 to 95%, of **weekend** `|F|`. Drop bars outside the edges, on both weekdays and weekends.
3. Average `y` in each bin, for weekdays and weekends separately.
4. Average the 20 bin means with equal weight. This gives one weekday number and one weekend number, in basis points.

- **Difference:** weekend minus weekday
- **Ratio:** weekend divided by weekday, the headline number

Get 95% intervals from a bootstrap of whole UTC days: 2,000 draws, percentile method, fixed seed. Resample weekdays and weekend days separately, and keep the bin edges fixed.

**Why not just fit a straight line?** Price impact is usually concave: each extra dollar moves the price less. Weekend flows are usually smaller, so a straight line looks steeper on weekends even when nothing else differs. In simulations run on 2026-12-19, before any real data was used, identical impact on all days still gave a large false weekend effect with a straight line. Limiting the line to similar flow sizes reduced the false effect but did not remove it. A square-root version worked only when impact really was square-root shaped. The size-matched comparison showed no systematic effect under the three shapes tried, and recovered a true 20% effect.

## Secondary: straight-line model

```
r = a + b*F + d*W + g*(F*W) + hour-of-day fixed effects + error
```

Ordinary least squares, with standard errors clustered by UTC day. `b` and `b + g` are the average weekday and weekend moves in basis points per $1 million. Get the interval for the ratio `(b + g) / b` with the delta method. Always show this next to the size-matched result, with the warning above.

## How to word the conclusion

Decided in advance, for BTC:

- **Weekends show higher impact:** the 95% interval for the size-matched difference is entirely above 0 in the primary sample, and the ratio is at least 1.10.
- **Statistically detectable but small:** the interval is entirely above 0, but the ratio is below 1.10.
- **Weekends show lower impact:** the interval is entirely below 0.
- **No clear difference:** the interval includes 0.

Call the result "confirmed" only if the confirmation sample also has an interval excluding 0 on the same side. Report ETH next to BTC, whatever it shows.

## Robustness checks

Report all of these, including any that disagree with the headline.

1. **Volatility and volume.** Repeat the size-matched comparison with `r / s` in place of `r` and `F / V` in place of `F`. Here `s` is the standard deviation of 5-minute returns on that UTC day, and `V` is that day's quote volume in millions. This asks whether weekends differ after accounting for how active the day was. `s` and `V` use the full day, so this is descriptive and cannot be used as a forecast.

   **A ratio of 1 here does not mean equal impact per dollar.** This check asks a different question from the headline. Dividing by volatility and volume gives a ratio of 1 only if the two fall together in a particular way on weekends, so it can differ from 1 in either direction even when impact per dollar is identical on all days. A result that differs from the headline does not by itself contradict it. Report it either way, with this note beside it.
2. **Weekend definition.** Use Saturday and Sunday in New York time. Keep bootstrapping by whole days, using New York dates.
3. **Number of bins.** Use 10 and 40 bins instead of 20.
4. **Whole-week resampling.** Repeat the headline comparison, but bootstrap whole weeks (Monday to Sunday, UTC) instead of days: 2,000 draws, percentile method, same seed, bin edges fixed. Each week drawn brings its weekdays and its weekend along together. A week cut off by the start or end of the sample counts as one week. The estimates are the same as the headline by design, and only the intervals can change. The headline treats days as independent, but neighboring days can resemble each other. These intervals can be wider or narrower than the headline's: a Saturday and Sunday that move together widen them, while a shock shared by a whole week partly cancels out of the difference. A single month has only about 5 weeks, too few for this interval to be reliable.

## Secondary results

- Size-matched comparison by UTC hour, using 10 bins made from that hour's weekend bars. Exploratory, because it involves 24 comparisons per coin.
- Average `y` by flow bin, for weekdays and weekends.
- Median daily volume and volatility, weekdays against weekends.

## Monthly updates

- Run the same code and settings. Do not re-choose anything.
- Report each new month alone, and all new months from 2026-12 combined.
- A single month has only 8 to 10 weekend days, so its estimate is noisy. Do not announce that the finding has changed because of one month.
- Keep the primary and confirmation results frozen.

## What this cannot show

- **Causation.** Orders and prices respond to the same news within a 5-minute bar.
- **Prediction.** Flow and return cover the same five minutes.
- **Total trading cost.** There are no spreads, fees or order-book depth in this data.
- **Other venues.** This is one exchange.

## Change log

| Date | Change | Reason |
|---|---|---|
| 2026-12-19 | First version | |
| 2026-12-19 | Added a note to robustness check 1: a ratio of 1 does not mean equal impact per dollar. No calculation changed. Decided before seeing any real results. | In synthetic data with no weekend effect, this check gave ratios of about 0.8 while the headline was close to 1. Readers could mistake that for evidence against the headline. |
| 2026-12-19 | Added robustness check 4: whole-week resampling (Monday to Sunday, UTC). The headline is unchanged. Decided before seeing any real results. | The headline bootstrap treats days as independent. This shows whether the intervals depend on that. |

# Methods

Fixed on 2026-12-19, before any data was analyzed, except for one section: "Exploratory: matching on prior volatility" was added later the same day, **after seeing the results**. Changes go in the change log at the end.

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

## Exploratory: matching on prior volatility

**Added after seeing the results.** This is not a robustness check and does not affect the conclusion. The headline had already shown lower weekend impact in both samples when this comparison was chosen, so on those samples it can suggest an explanation but cannot test one.

**Question:** Is the weekend gap still there when weekend bars are compared with weekday bars that came after a similarly calm or volatile period?

**Calculation**, separately for each coin and sample:

1. For each bar, take the **prior volatility**: the square root of the average squared 5-minute return over the look-back just before the bar. The bar itself is not included. Drop the bar from this comparison if any 5-minute return in the look-back is missing. The look-back may reach into the months before the sample starts.
2. Make 10 bins of `|F|`, with edges at evenly spaced quantiles, from 0 to 95%, of weekend `|F|`. Drop bars outside the edges.
3. Make 10 bins of prior volatility, with edges at the weekend deciles. The lowest and highest bins are open-ended, so no bar is dropped here.
4. Average `y` in each of the 100 cells, for weekdays and weekends separately. Leave out cells that lack either group, and report the share of weekend bars that could be matched.
5. Average the cells for both groups using the same weights: the number of weekend bars in each cell. Weekdays are therefore given the weekend's mix of flow sizes and prior volatility.

Difference, ratio and intervals are defined as in the headline: 2,000 draws of whole UTC days, percentile method, same seed, edges fixed. The weights are recounted in each draw.

**Look-backs:** 1 hour, 4 hours and 24 hours. Report all three, including any that disagree. The 1-hour result was seen before this section was written. The 4-hour and 24-hour results had also been calculated on the real data, in a separate chat, before they were added here.

**What else was tried.** The same review also looked at matching on same-day volatility, 12:00 to 20:59 UTC against other hours, Saturday against Sunday, each month alone, and leaving out one month at a time. A separate chat calculated the 1-hour, 4-hour and 24-hour versions on the real data, and for 1 hour also tried 5 volatility bins, and 10 flow bins by 20 volatility bins. They are listed here because choosing one comparison out of several makes it look stronger than it is.

**How to read it.** A ratio near 1 fits the idea that the headline gap reflects calmer markets on weekends. It does not prove it, and it does not make the headline wrong: the headline describes what happened at the same flow size, and this asks what might account for it. Being calm is also part of what a weekend is, so matching on volatility may remove some of a real weekend effect.

**Known limit: the matching is incomplete.** Past volatility measures the current state of the market with error, and 10 bins are coarse. In simulations run on 2026-12-19, weekends that differed only in being calmer, with a headline ratio of about 0.86, gave matched ratios of about 0.94 to 0.97 for 1 hour, 0.96 for 4 hours and 0.91 for 24 hours, not 1. The 24-hour version does worst because Saturday looks back at Friday. So a matched ratio slightly below 1 can still be only calm. In other simulations, where flows themselves caused most of the volatility, the ratio came out slightly above 1 (about 1.07) with no weekend effect. These simulations were run after all three versions had been calculated on the real data in a separate chat.

### Planned test on new data

Fixed on 2026-12-19, before any data from December 2026 or later was downloaded.

- **Question:** In new data, is there still a weekend difference after matching on flow size and prior-hour volatility?
- **Calculation:** the 1-hour version above, with no changes to bins, look-back, draws or seed. The 4-hour and 24-hour versions stay exploratory.
- **Data:** all new months from 2026-12 combined (the ongoing sample). BTC is the main result, and ETH is reported next to it.
- **When to read it:** once, when 12 new months are in (2026-12 to 2027-11), the same length as the other samples. Publish it every month until then, labeled "interim", and draw no conclusion from it. Looking every month and stopping at a convenient result would make a false finding more likely. Months after 2027-11 are reported as updates and do not replace that reading.
- **Wording**, from the 95% interval for the difference:
  - entirely below 0: **"Lower weekend impact remains after matching on prior-hour volatility."**
  - entirely above 0: **"Weekend impact is higher after matching on prior-hour volatility."**
  - includes 0: **"No clear difference after matching on prior-hour volatility."** This does not show that the two are equal. Always give the ratio and its interval with it.
- **Because the matching is incomplete,** "lower weekend impact remains" with a ratio of about 0.94 or higher must be reported together with the known limit above: calmer weekends alone could produce it.
- **Read it next to the headline for the same 12 months.** The calm-market explanation is supported only if the headline again shows lower weekend impact and the matched comparison shows no clear difference. If the headline itself shows no clear difference, there is no gap to explain, and the test says nothing about the explanation.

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
| 2026-12-19 | **Added after seeing the results:** an exploratory comparison that also matches on prior volatility, over 1, 4 and 24 hours. It is reported in its own section and does not affect the conclusion. The headline, the straight-line model, all robustness checks and the secondary results are unchanged. | Weekend impact came out lower, not higher as expected. The strongest argument against a weekend effect is that weekends are calmer, and this looks at that directly. |
| 2026-12-19 | **Added after seeing the results, before downloading any data from December 2026 or later:** fixed the 1-hour version as a planned test on new data, read once at 12 months. | An explanation found in the existing samples has to be tested on data that did not suggest it. |

# Weekend price impact in BTC and ETH

Author: Daniel Han

Data through November 2026. Every result here comes from `docs/data/results.json`, generated 2026-12-19 from code version `a27034a`.

## Summary

For the same net taker buying or selling, BTC moved less on weekends than on weekdays in the latest year: **0.85 times as much (95% interval 0.78 to 0.93)**. ETH and the year before point the same way, although BTC's earlier year is borderline. My original hypothesis was the opposite, that prices would move more on weekends.

**Exploratory, added after seeing the results:** the gap mostly disappears when weekend and weekday bars are also matched on volatility over the prior hour. BTC's ratio becomes 0.99 (0.93 to 1.06). Longer look-backs give different answers, so all three are reported. Calmer markets are a likely explanation for the gap, not a proven one.

![Weekend divided by weekday price moves for BTC and ETH. The headline is below 1.0 in both years. After matching on prior volatility the three look-backs disagree.](figure.png)

## Question

For the same amount of net taker buying or selling, how much more do BTC and ETH prices move on weekends than on weekdays? My hypothesis, written before any data was analyzed, was that weekend moves are larger because fewer market makers are active.

## Data

The data is one-minute candles from Binance spot for BTCUSDT and ETHUSDT, combined into five-minute bars. The latest year is December 2025 to November 2026 and gives the headline. The earlier year, December 2024 to November 2025, checks whether it repeats. Each coin has 105,120 bars per year, with 104 weekend days in the latest year and 105 in the earlier one. No bars were dropped. USDT is treated as approximately one US dollar.

## Method

**Net taker flow** is taker buying minus taker selling in each bar. Each bar's price move counts as positive when the price went the same way as the flow.

**Size matching.** Weekend flows are usually smaller than weekday flows, so a plain average would compare different things. Bars are sorted into 20 groups by flow size, with group edges set by weekend flows. The average move is taken in each group, separately for weekdays and weekends, and the groups are then averaged with equal weight. The **ratio** is the weekend average divided by the weekday average, so 1.0 means no difference. Bars with net flow above the 95th percentile of weekend flow are left out. That is about 9 to 11% of weekday bars and 5% of weekend bars, so the result does not cover the largest flows.

**Intervals.** Whole days are redrawn at random many times and the calculation is repeated each time. The 95% interval covers the middle 95% of those answers. A difference is called clear only when its interval excludes zero. The method was fixed before the data was analyzed, except for the volatility matching below. Exact settings are in `spec/METHODS.md`.

## Results

Moves are in basis points (bps, 0.01%), with 95% intervals in brackets. "Latest" and "earlier" are the two years above.

| | BTC latest | BTC earlier | ETH latest | ETH earlier |
|---|---|---|---|---|
| Weekday, bps | 3.74 (3.61 to 3.88) | 3.81 (3.68 to 3.95) | 4.14 (3.96 to 4.33) | 6.46 (6.21 to 6.74) |
| Weekend, bps | 3.20 (2.95 to 3.46) | 3.54 (3.31 to 3.77) | 3.61 (3.32 to 3.91) | 5.91 (5.51 to 6.33) |
| Difference, bps | −0.54 (−0.82 to −0.25) | −0.27 (−0.53 to −0.01) | −0.53 (−0.87 to −0.19) | −0.54 (−1.00 to −0.08) |
| **Ratio** | 0.85 (0.78 to 0.93) | 0.93 (0.86 to 0.998) | 0.87 (0.80 to 0.95) | 0.92 (0.85 to 0.99) |

All four differences are clearly below zero, so both coins meet the rule set in advance for calling a result confirmed. BTC's earlier year only just does: its interval for the difference ends at −0.009 bps.

### Exploratory: also matched on prior volatility

Weekends were calmer. BTC's median daily volatility in the latest year was 7.7 bps per five-minute bar on weekends and 13.0 on weekdays. This comparison asks whether the gap remains when weekend bars are set against weekday bars that followed a similarly calm or volatile period. Cells show the ratio, then the difference in bps.

| | BTC latest | BTC earlier | ETH latest | ETH earlier |
|---|---|---|---|---|
| Prior 1 hour | 0.99 (0.93 to 1.06)<br>−0.02 (−0.22 to 0.19) | 1.05 (0.99 to 1.10)<br>0.17 (−0.02 to 0.35) | 0.97 (0.90 to 1.05)<br>−0.09 (−0.39 to 0.20) | 0.99 (0.93 to 1.06)<br>−0.06 (−0.46 to 0.33) |
| Prior 4 hours | 1.06 (0.98 to 1.13)<br>0.18 (−0.05 to 0.38) | 1.11 (1.04 to 1.16)<br>0.35 (0.13 to 0.52) | 1.02 (0.93 to 1.11)<br>0.08 (−0.26 to 0.37) | 1.04 (0.97 to 1.11)<br>0.21 (−0.19 to 0.62) |
| Prior 24 hours | 0.80 (0.72 to 0.95)<br>−0.80 (−1.17 to −0.20) | 0.99 (0.92 to 1.11)<br>−0.03 (−0.31 to 0.36) | 0.92 (0.75 to 1.01)<br>−0.33 (−1.16 to 0.04) | 1.02 (0.88 to 1.10)<br>0.10 (−0.79 to 0.54) |

- **1 hour:** no clear weekend difference for either coin in either year.
- **4 hours:** BTC in the earlier year shows *higher* weekend impact. The other three are not clear.
- **24 hours:** BTC in the latest year still shows *lower* weekend impact. The other three are not clear.

"No clear difference" does not mean equal. BTC's one-hour interval for the latest year still allows weekend moves about 7% smaller or 6% larger than weekday moves.

## Robustness

Ratios with 95% intervals. All checks were fixed in advance.

| | BTC latest | BTC earlier | ETH latest | ETH earlier |
|---|---|---|---|---|
| Headline | 0.85 (0.78 to 0.93) | 0.93 (0.86 to 0.998) | 0.87 (0.80 to 0.95) | 0.92 (0.85 to 0.99) |
| New York weekend | 0.92 (0.84 to 0.998) | 0.95 (0.88 to 1.02) | 0.92 (0.83 to 1.01) | 0.93 (0.85 to 1.003) |
| 10 flow groups | 0.85 (0.78 to 0.93) | 0.92 (0.86 to 0.99) | 0.87 (0.79 to 0.95) | 0.91 (0.84 to 0.98) |
| 40 flow groups | 0.85 (0.78 to 0.93) | 0.93 (0.86 to 0.999) | 0.87 (0.80 to 0.95) | 0.92 (0.85 to 0.99) |
| Whole-week resampling | 0.85 (0.78 to 0.93) | 0.93 (0.88 to 0.98) | 0.87 (0.81 to 0.94) | 0.92 (0.86 to 0.98) |
| Straight line | 0.99 (0.78 to 1.20) | 0.96 (0.81 to 1.11) | 0.77 (0.36 to 1.18) | 1.09 (0.89 to 1.29) |
| *Volatility and volume\** | 0.91 (0.87 to 0.94) | 0.92 (0.88 to 0.95) | 0.82 (0.77 to 0.87) | 0.88 (0.84 to 0.91) |

\* A ratio of 1 here does not mean equal impact per dollar. This asks a different question from the headline.

**Checks that weaken the headline**

- **New York weekends.** All four results point the same way, but three are not clearly different from zero. The exception is BTC in the latest year, and it is borderline: −0.31 (−0.63 to −0.01) bps.
- **The straight line.** It shows no clear difference in any of the four cases, and its ratios run from 0.77 to 1.09. It can mislead, because each extra dollar usually moves the price less and weekend flows are usually smaller. The line can then look steeper on weekends even when nothing else differs.
- **Hour of day (exploratory).** BTC's ratio in the latest year is clearly below 1.0 in 10 of 24 hours but clearly above it at 23:00 UTC, at 1.31 (1.11 to 1.55). With 24 comparisons, some will stand out by chance.

**Checks that support it.** Using 10 or 40 flow groups, or redrawing whole weeks instead of days, leaves all four differences clearly below zero, although BTC's earlier year stays borderline with 40 groups. Redrawing weeks keeps the same estimate by design; only the interval can change.

## Limits

- **Not a cause.** Orders and prices respond to the same news, so this does not show that weekends cause the gap.
- **Not liquidity or trading cost.** The data has no spreads, fees or order-book depth.
- **Not a prediction, and not general.** Flow and price cover the same five minutes, on one exchange, for two coins.
- **The volatility matching was chosen after the gap was known.** It can suggest an explanation but cannot test one on these two years. It makes 12 comparisons, with no adjustment for that number.
- **That matching is also imperfect.** Past volatility is a rough measure of current calm, so some gap can remain even if calm is the whole story. The 24-hour look-back is the roughest, because Saturday looks back at Friday. But calm is part of what a weekend is, so matching may also remove some of a real effect.

**Next:** the one-hour version is now a planned test on data from December 2026 onward. It will be read once, when twelve new months are in. This is research, not investment advice.

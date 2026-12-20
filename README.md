# Do weekends move Bitcoin more?

**For the same net buying or selling, Bitcoin moved less on weekends than on weekdays: 0.85 times as much (95% interval 0.78 to 0.93), December 2025 to November 2026.** I expected the opposite.

[![The website's opening: two bars show Bitcoin's average move at matched flow sizes, 3.74 basis points on weekdays and 3.20 on weekends.](docs/images/opening.png)](https://potaios.github.io/weekend-impact/)

**[Website](https://potaios.github.io/weekend-impact/)** | **[Report (PDF, three pages)](report/weekend-price-impact.pdf)** | **[Method](spec/METHODS.md)**

## The question

For the same amount of net taker buying or selling, how much more do BTC and ETH prices move on weekends than on weekdays?

Net taker flow is taker buying minus taker selling. Takers are the traders who accept the price on offer right away.

## The result

Weekend move divided by weekday move at matched flow sizes, with 95% intervals. Below 1.0 means smaller moves on weekends.

| | Dec 2025 to Nov 2026 | Dec 2024 to Nov 2025 |
|---|---|---|
| BTC | **0.85** (0.78 to 0.93) | 0.93 (0.86 to 0.998), borderline |
| ETH | 0.87 (0.80 to 0.95) | 0.92 (0.85 to 0.99) |

**The twist.** Added after seeing the results, exploratory, and not part of the conclusion: when volatility is matched too, the gap mostly disappears, but the three look-backs disagree. For BTC in the latest year, the ratio is 0.99 (0.93 to 1.06) with the prior 1 hour matched, 1.06 (0.98 to 1.13) with 4 hours, and 0.80 (0.72 to 0.95) with 24 hours. Calmer markets are a likely explanation, not a proven one. The website shows both coins and both years.

## How it works

```mermaid
flowchart LR
  A["Binance 1-minute candles"] --> B["5-minute bars:<br>net flow and price move"]
  B --> C["Compare weekdays and weekends<br>at the same flow size"]
  C --> D["results.json"]
  D --> E["Website"]
```

The method was fixed before any data was analyzed. [`spec/METHODS.md`](spec/METHODS.md) also logs what was added after seeing the results.

## Run it

```
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
python check_data.py             # confirms your computer can reach the data
python -m weekend_impact all     # downloads, builds and estimates
python -m http.server --directory docs
```

Then open http://localhost:8000. Run the tests with `python -m pytest`.

## Where things are

| Path | What it holds |
|---|---|
| `weekend_impact/` | The Python pipeline |
| `config.toml` | Every setting: dates, coins, thresholds |
| `tests/` | Tests, run on synthetic data |
| `docs/` | The website. Plain HTML, CSS and JavaScript, no build step |
| `docs/data/results.json` | Every number the website shows |
| `report/` | The written report |
| `spec/` | The method, and the [code layout](spec/ARCHITECTURE.md) |

Raw data comes from [Binance public data](https://github.com/binance/binance-public-data) and is not committed.

## Limits

- **Not a cause.** Orders and prices respond to the same news. Nothing here shows that weekends cause the difference.
- **Not liquidity or total trading cost.** The candles have no spreads, fees or order-book depth.
- **Not the largest flows.** About 9 to 11% of weekday bars and 5% of weekend bars are left out, because few weekend flows are that large.
- **Not every check agrees.** With weekends in New York time, all four results point the same way, but only BTC's latest year is clearly different from zero, and only just.
- **One exchange, two coins,** priced in USDT, treated as approximately one US dollar.

Made with the assistance of Claude.

This is research, not investment advice.

# Weekend price impact in crypto

**Question:** For the same amount of net taker buying or selling, how much more do BTC and ETH prices move on weekends than on weekdays?

**Status:** First complete version, December 2026. Covers December 2024 to November 2026. Updated monthly from here.

## Result

For the same net taker buying or selling, **BTC moved less on weekends than on weekdays: 0.85 times as much (95% interval 0.78 to 0.93)**, December 2025 to November 2026. My original hypothesis was the opposite.

Weekend move divided by weekday move at matched flow sizes, with 95% intervals:

| | Dec 2025 to Nov 2026 | Dec 2024 to Nov 2025 |
|---|---|---|
| BTC | 0.85 (0.78 to 0.93) | 0.93 (0.86 to 0.998), borderline |
| ETH | 0.87 (0.80 to 0.95) | 0.92 (0.85 to 0.99) |

**Exploratory, added after seeing the results:** the gap mostly disappears when volatility is matched too, but the look-backs disagree. For BTC:

| Volatility matched over | Dec 2025 to Nov 2026 | Dec 2024 to Nov 2025 |
|---|---|---|
| Prior 1 hour | 0.99 (0.93 to 1.06), no clear difference | 1.05 (0.99 to 1.10), no clear difference |
| Prior 4 hours | 1.06 (0.98 to 1.13), no clear difference | 1.11 (1.04 to 1.16), higher on weekends |
| Prior 24 hours | 0.80 (0.72 to 0.95), lower on weekends | 0.99 (0.92 to 1.11), no clear difference |

Calmer markets are a likely explanation for the gap, not a proven one. With weekends defined in New York time, all four results point the same way, but only BTC's latest year is clearly different from zero, and only just.

- **Website:** https://potaios.github.io/weekend-impact/
- **Report:** [`report/weekend-price-impact.pdf`](report/weekend-price-impact.pdf), three pages

## How it works

1. Download Binance spot 1-minute candles (public, no account needed).
2. Combine them into 5-minute bars with returns and net taker flow.
3. Compare price moves on weekdays and weekends at matching order-flow sizes.
4. Write the results to `docs/data/results.json`, which the website reads.

The method is fixed in [`spec/METHODS.md`](spec/METHODS.md), which also logs what was added after seeing the results. The code layout is in [`spec/ARCHITECTURE.md`](spec/ARCHITECTURE.md).

## Setup

```
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
python check_data.py
```

`check_data.py` downloads two small monthly files and confirms that your computer can reach the data. Run it before anything else.

To run everything, then preview the website at http://localhost:8000:

```
python -m weekend_impact all
python -m http.server --directory docs
```

## Data

Source: [Binance public data](https://github.com/binance/binance-public-data). Raw files are not committed to this repository.

## Limits

- This measures price impact, not total trading cost. The candles contain no bid-ask spread.
- Results are associations. They do not prove that orders caused the price moves.
- One exchange, two coins, priced in USDT rather than US dollars.
- This is research, not investment advice.

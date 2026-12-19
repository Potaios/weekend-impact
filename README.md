# Weekend price impact in crypto

**Question:** For the same amount of net taker buying or selling, how much more do BTC and ETH prices move on weekends than on weekdays?

**Status:** Set up. No results yet.

## How it works

1. Download Binance spot 1-minute candles (public, no account needed).
2. Combine them into 5-minute bars with returns and net taker flow.
3. Compare price moves on weekdays and weekends at matching order-flow sizes.
4. Write the results to `docs/data/results.json`, which the website reads.

The method is fixed in [`spec/METHODS.md`](spec/METHODS.md). The code layout is in [`spec/ARCHITECTURE.md`](spec/ARCHITECTURE.md).

## Setup

```
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
python check_data.py
```

`check_data.py` downloads two small monthly files and confirms that your computer can reach the data. Run it before anything else.

## Data

Source: [Binance public data](https://github.com/binance/binance-public-data). Raw files are not committed to this repository.

## Limits

- This measures price impact, not total trading cost. The candles contain no bid-ask spread.
- Results are associations. They do not prove that orders caused the price moves.
- One exchange, two coins, priced in USDT rather than US dollars.
- This is research, not investment advice.

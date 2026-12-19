"""Turn 1-minute klines into clean 5-minute bars with returns and net taker flow."""

import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

from weekend_impact.config import PipelineError, months_between, needed_months
from weekend_impact.download import checksum_matches, zip_path

COLUMNS = ["open_time", "open", "high", "low", "close", "volume", "close_time",
           "quote_volume", "trades", "taker_buy_base", "taker_buy_quote", "ignore"]


def to_utc(raw):
    """Convert Binance timestamps to UTC.

    Milliseconds have 13 digits and microseconds have 16, so the size of each
    number shows its unit.
    """
    raw = np.asarray(raw, dtype="int64")
    microseconds = np.where(raw > 10**14, raw, raw * 1000)
    return pd.DatetimeIndex(microseconds.astype("datetime64[us]")).tz_localize("UTC")


def month_start(month):
    return pd.Timestamp(f"{month}-01", tz="UTC")


def month_end(month):
    """The first instant after the month."""
    return month_start(month) + pd.offsets.MonthBegin(1)


def read_klines(path, month):
    """Read one monthly ZIP and check that its contents make sense."""
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if len(names) != 1:
            raise PipelineError(f"{path.name}: expected one file inside, found {len(names)}.")
        with archive.open(names[0]) as file:
            has_header = not file.readline().strip().strip(b'"')[:1].isdigit()
        with archive.open(names[0]) as file:
            minutes = pd.read_csv(file, header=None, skiprows=int(has_header))
    if minutes.shape[1] != len(COLUMNS):
        raise PipelineError(f"{path.name}: expected {len(COLUMNS)} columns, "
                            f"found {minutes.shape[1]}. The file format may have changed.")
    minutes.columns = COLUMNS
    minutes["open_time"] = to_utc(minutes["open_time"])

    times = minutes["open_time"]
    if times.min() < month_start(month) or times.max() >= month_end(month):
        raise PipelineError(f"{path.name}: dates run {times.min()} to {times.max()}, outside {month}.")
    if (times != times.dt.floor("min")).any():
        raise PipelineError(f"{path.name}: some rows do not start on a whole minute.")
    numbers = minutes[["close", "quote_volume", "taker_buy_quote"]]
    if numbers.isna().any().any() or (minutes["close"] <= 0).any():
        raise PipelineError(f"{path.name}: missing numbers or a price that is not positive.")
    if (minutes["taker_buy_quote"] > minutes["quote_volume"] * 1.000001).any():
        raise PipelineError(f"{path.name}: taker buy volume exceeds total volume.")
    return minutes


def remove_duplicates(minutes):
    """Drop repeated minutes. Stop if two rows for the same minute disagree."""
    # close_time repeats open_time in the file's own unit, and "ignore" has no meaning.
    unique = minutes.drop(columns=["close_time", "ignore"]).drop_duplicates()
    conflicts = unique.loc[unique["open_time"].duplicated(), "open_time"]
    if len(conflicts):
        raise PipelineError(f"{len(conflicts)} minute(s) appear twice with different values, "
                            f"the first at {conflicts.iloc[0]}.")
    return unique.sort_values("open_time")


def make_bars(minutes, bar_minutes):
    """Combine clean 1-minute rows into complete bars aligned to UTC.

    A bar is kept only if every minute is present. Its return is kept only if
    the bar just before it was kept too. Nothing is filled in.
    """
    width = pd.Timedelta(minutes=bar_minutes)
    grouped = minutes.groupby(minutes["open_time"].dt.floor(width))
    bars = grouped.agg(minutes=("close", "size"), close=("close", "last"),
                       quote_volume=("quote_volume", "sum"),
                       taker_buy_quote=("taker_buy_quote", "sum"))
    bars = bars[bars["minutes"] == bar_minutes]

    has_previous = bars.index.to_series().diff() == width
    log_change = np.log(bars["close"]).diff()
    return pd.DataFrame({
        "return_bps": (10_000 * log_change).where(has_previous),
        "flow_musd": (2 * bars["taker_buy_quote"] - bars["quote_volume"]) / 1_000_000,
        "volume_musd": bars["quote_volume"] / 1_000_000,
    }, index=bars.index)


def expected_bars(start, end, bar_minutes):
    """Bars in a complete calendar from month start to month end, both included."""
    return int((month_end(end) - month_start(start)) / pd.Timedelta(minutes=bar_minutes))


def monthly_report(bars, months, bar_minutes):
    """Bars kept and dropped in each month."""
    month_of_bar = bars.index.strftime("%Y-%m")
    rows = []
    for month in months:
        inside = bars[month_of_bar == month]
        expected = expected_bars(month, month, bar_minutes)
        rows.append({"month": month, "bars_expected": expected, "bars_kept": len(inside),
                     "bars_dropped": expected - len(inside),
                     "kept_without_return": int(inside["return_bps"].isna().sum())})
    return pd.DataFrame(rows)


def build(config, root, through=None):
    """Write one file of bars per symbol, plus the report of dropped bars."""
    processed = Path(root) / "data" / "processed"
    processed.mkdir(parents=True, exist_ok=True)
    months = needed_months(config, through)
    bar_minutes = config["model"]["bar_minutes"]
    reports = []
    for symbol in config["data"]["symbols"]:
        monthly = []
        for month in months:
            path = zip_path(config, root, symbol, month)
            if not checksum_matches(path):
                raise PipelineError(f"{path.name} is not held, or does not match its checksum. "
                                    "Run the download command first, with the same --through.")
            monthly.append(read_klines(path, month))
        bars = make_bars(remove_duplicates(pd.concat(monthly, ignore_index=True)), bar_minutes)
        bars.to_parquet(processed / f"{symbol}.parquet")
        report = monthly_report(bars, months, bar_minutes)
        report.insert(0, "symbol", symbol)
        reports.append(report)
    report = pd.concat(reports, ignore_index=True)
    report.to_csv(processed / "dropped_bars.csv", index=False)
    print(report.to_string(index=False))
    print(f"Build finished: {report['bars_kept'].sum():,} bars kept, "
          f"{report['bars_dropped'].sum():,} dropped.")


def load_all_bars(root, symbol):
    """Every processed bar held for one symbol, whatever sample it belongs to."""
    path = Path(root) / "data" / "processed" / f"{symbol}.parquet"
    if not path.exists():
        raise PipelineError(f"{path.name} not found. Run the build command first.")
    return pd.read_parquet(path)


def load_bars(config, root, symbol, start, end):
    """Processed bars for one symbol and sample. Stops if any month is missing."""
    bars = load_all_bars(root, symbol)
    bars = bars[(bars.index >= month_start(start)) & (bars.index < month_end(end))]
    absent = sorted(set(months_between(start, end)) - set(bars.index.strftime("%Y-%m")))
    if absent:
        raise PipelineError(f"{symbol}: no bars for {', '.join(absent)}. "
                            "Run download and build first, with the same --through.")
    return bars

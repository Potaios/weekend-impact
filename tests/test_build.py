"""Tests for parsing, cleaning and 5-minute bars."""

import numpy as np
import pandas as pd
import pytest

from weekend_impact.build import make_bars, monthly_report, read_klines, remove_duplicates, to_utc
from weekend_impact.config import PipelineError
from weekend_impact.estimate import is_weekend, local_days

from synthetic import simulate_minutes, write_zip


def minutes(start, count, quote=100.0, taker=60.0):
    """Plain 1-minute rows whose price rises by 1 each minute."""
    return pd.DataFrame({"open_time": pd.date_range(start, periods=count, freq="min", tz="UTC"),
                         "close": 1000.0 + np.arange(count), "quote_volume": quote,
                         "taker_buy_quote": taker, "close_time": 0, "ignore": 0})


# ---------- Required by spec/ARCHITECTURE.md ----------

def test_milliseconds_and_microseconds_give_the_same_utc_time():
    milliseconds = 1_735_689_540_000   # 2024-12-31 23:59:00 UTC
    times = to_utc([milliseconds, milliseconds * 1000])
    assert times[0] == times[1] == pd.Timestamp("2024-12-31 23:59", tz="UTC")


def test_net_flow_is_positive_when_takers_are_net_buyers():
    buyers = make_bars(minutes("2026-01-05", 5, quote=1e6, taker=0.6e6), 5)
    sellers = make_bars(minutes("2026-01-05", 5, quote=1e6, taker=0.4e6), 5)
    assert buyers["flow_musd"].iloc[0] == pytest.approx(1.0)    # 2 * 3.0 - 5.0
    assert sellers["flow_musd"].iloc[0] == pytest.approx(-1.0)


def test_gap_removes_the_incomplete_bar_and_the_return_after_it():
    rows = minutes("2026-01-05", 25).drop(index=12)   # one minute of the third bar (00:10)
    bars = make_bars(rows, 5)
    assert list(bars.index.strftime("%H:%M")) == ["00:00", "00:05", "00:15", "00:20"]
    assert list(bars["return_bps"].isna()) == [True, False, True, False]
    assert bars["return_bps"].iloc[1] == pytest.approx(1e4 * np.log(1009 / 1004))


def test_weekend_starts_at_saturday_midnight_utc():
    times = pd.DatetimeIndex(["2026-01-02 23:55", "2026-01-03 00:00",    # Friday, Saturday
                              "2026-01-04 23:55", "2026-01-05 00:00"], tz="UTC")   # Sunday, Monday
    assert list(is_weekend(local_days(times, "UTC"))) == [False, True, True, False]


# ---------- Extra ----------

def test_new_york_weekend_follows_daylight_saving():
    times = pd.DatetimeIndex(["2026-01-03 04:55", "2026-01-03 05:00",    # winter: UTC-5
                              "2026-07-04 03:55", "2026-07-04 04:00"], tz="UTC")   # summer: UTC-4
    assert list(is_weekend(local_days(times, "America/New_York"))) == [False, True, False, True]


def test_exact_duplicates_are_removed_and_conflicts_stop_the_build():
    rows = minutes("2026-01-05", 10)
    assert len(remove_duplicates(pd.concat([rows, rows.iloc[2:4]]))) == 10
    conflict = rows.iloc[[3]].assign(close=1.0)
    with pytest.raises(PipelineError, match="different values"):
        remove_duplicates(pd.concat([rows, conflict]))


@pytest.mark.parametrize("header", [False, True])
def test_zip_is_read_with_or_without_a_header_row(tmp_path, header):
    frame, _ = simulate_minutes("2026-02", 90_000.0, 1.0, np.random.default_rng(0))
    path = tmp_path / "BTCUSDT-1m-2026-02.zip"
    write_zip(frame, path, header)
    rows = read_klines(path, "2026-02")
    assert len(rows) == len(frame)
    with pytest.raises(PipelineError, match="outside 2026-03"):
        read_klines(path, "2026-03")


def test_dropped_bars_are_counted_by_month():
    rows = minutes("2026-02-01", 28 * 1440).drop(index=range(1000, 1007))
    report = monthly_report(make_bars(rows, 5), ["2026-02"], 5).iloc[0]
    assert report["bars_expected"] == 28 * 288
    assert report["bars_dropped"] == 2
    assert report["kept_without_return"] == 2   # the first bar, and the one after the gap

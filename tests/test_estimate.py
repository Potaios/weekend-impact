"""Tests for the estimators. All data here is SYNTHETIC."""

import numpy as np
import pandas as pd
import pytest

from weekend_impact.config import REPOSITORY, load_config
from weekend_impact.estimate import (conclusion, estimate_sample, exploratory_checks, is_weekend,
                                     local_days, prior_volatility, size_matched, straight_line,
                                     volatility_matched, week_starts, weekend_mix)

from synthetic import simulate_bars

MODEL = load_config(REPOSITORY)["model"]


def run_size_matched(bars, model=MODEL, by_week=False):
    days = local_days(bars.index, "UTC")
    return size_matched(bars["return_bps"], bars["flow_musd"], days, is_weekend(days),
                        model["flow_bins"], model, weeks=week_starts(days) if by_week else None)[0]


def width(result):
    return result["ci_high"] - result["ci_low"]


def run_straight_line(bars):
    days = local_days(bars.index, "UTC")
    return straight_line(bars, days, is_weekend(days), MODEL)


# ---------- Required by spec/ARCHITECTURE.md ----------

def test_straight_line_recovers_linear_impact():
    bars = simulate_bars(lambda size: 2.0 * size, weekend_multiplier=1.5)   # 2.0 and 3.0
    bars["return_bps"] += 0.5 * bars.index.hour   # absorbed by the hour-of-day effects
    result = run_straight_line(bars)
    assert result["weekday"]["estimate"] == pytest.approx(2.0, abs=0.05)
    assert result["weekend"]["estimate"] == pytest.approx(3.0, abs=0.05)
    assert result["difference"]["estimate"] == pytest.approx(1.0, abs=0.05)
    # Not "the interval contains 1.5": a correct 95% interval misses 1 time in 20.
    assert result["ratio"]["estimate"] == pytest.approx(1.5, abs=0.05)


def test_concave_impact_fools_the_straight_line_but_not_size_matching():
    bars = simulate_bars(lambda size: 4 * np.sqrt(size))   # identical on all days
    line, matched = run_straight_line(bars), run_size_matched(bars)
    assert line["ratio"]["estimate"] > 1.2 and line["ratio"]["ci_low"] > 1.1   # false effect
    assert matched["ratio"]["estimate"] == pytest.approx(1.0, abs=0.04)
    assert conclusion(matched, MODEL["meaningful_ratio"]) == "unclear"


def test_size_matching_recovers_a_true_20_percent_effect():
    bars = simulate_bars(lambda size: 4 * np.sqrt(size), weekend_multiplier=1.2)
    matched = run_size_matched(bars)
    assert matched["ratio"]["estimate"] == pytest.approx(1.2, abs=0.05)
    assert conclusion(matched, MODEL["meaningful_ratio"]) == "higher"


def test_same_seed_gives_the_same_intervals():
    bars = simulate_bars(np.sqrt, weeks=8)
    assert run_size_matched(bars) == run_size_matched(bars)
    other = run_size_matched(bars, {**MODEL, "random_seed": 1})
    assert other["ratio"]["estimate"] == run_size_matched(bars)["ratio"]["estimate"]
    assert other["ratio"]["ci_low"] != run_size_matched(bars)["ratio"]["ci_low"]


def test_weeks_run_from_monday_to_sunday_utc():
    times = pd.DatetimeIndex(["2026-01-04 23:55", "2026-01-05 00:00", "2026-01-11 23:55"], tz="UTC")
    weeks = week_starts(local_days(times, "UTC"))   # Sunday, Monday, the next Sunday
    assert list(weeks.strftime("%Y-%m-%d")) == ["2025-12-29", "2026-01-05", "2026-01-05"]


def test_whole_weeks_widen_the_weekend_interval_when_saturday_and_sunday_share_a_shock():
    bars = simulate_bars(lambda size: 4 * np.sqrt(size), noise=2.0)
    days = local_days(bars.index, "UTC")
    shock = np.random.default_rng(3).uniform(0.5, 1.5, 52)[pd.factorize(week_starts(days))[0]]
    bars["return_bps"] *= np.where(is_weekend(days), shock, 1.0)
    by_day, by_week = run_size_matched(bars), run_size_matched(bars, by_week=True)
    for name in by_day:
        # Equal except for rounding in the last digit, because the sums run in another order.
        assert by_week[name]["estimate"] == pytest.approx(by_day[name]["estimate"], rel=1e-12)
    # Two fully dependent days hold half the information, so theory says sqrt(2) = 1.41 times wider.
    assert width(by_week["weekend"]) / width(by_day["weekend"]) == pytest.approx(1.41, abs=0.2)


def simulate_calm_weekends(weekend_multiplier=1.0):
    """SYNTHETIC bars where every move is three times larger on wild days than on calm days.

    80% of weekend days are calm, and 30% of weekdays. Apart from that,
    weekends differ only by weekend_multiplier.
    """
    bars = simulate_bars(np.sqrt, weekend_multiplier=weekend_multiplier, noise=2.0)
    weekend = is_weekend(bars.index[::288])
    calm = np.random.default_rng(5).random(len(weekend)) < np.where(weekend, 0.8, 0.3)
    bars["return_bps"] *= np.repeat(np.where(calm, 1.0, 3.0), 288)
    return bars


def run_volatility_matched(bars, hours=1):
    days = local_days(bars.index, "UTC")
    return volatility_matched(bars["return_bps"], bars["flow_musd"], prior_volatility(bars, hours, 5),
                              days, is_weekend(days), MODEL)


def test_prior_volatility_by_hand():
    times = pd.date_range("2026-01-01", periods=40, freq="5min", tz="UTC")
    bars = pd.DataFrame({"return_bps": np.arange(40.0)}, index=times)
    prior = prior_volatility(bars, 1, 5)
    assert prior.iloc[:12].isna().all()   # fewer than 12 earlier bars
    assert prior.iloc[12] == pytest.approx(np.sqrt(np.mean(np.arange(12.0) ** 2)))   # bars 0 to 11, not 12
    # Remove bar 20. The next 12 bars have an incomplete look-back, and the one after is complete.
    gap = prior_volatility(bars.drop(times[20]), 1, 5)
    assert gap.loc[times[21]:times[32]].isna().all() and gap.notna().loc[times[33]]
    assert gap.loc[times[19]] == pytest.approx(prior.loc[times[19]])


def test_prior_volatility_looks_back_past_the_start_of_the_sample():
    bars = simulate_bars(np.sqrt, weeks=8)
    late = bars[bars.index >= bars.index[0] + pd.Timedelta(days=28)]
    days = local_days(late.index, "UTC")
    with_history = exploratory_checks(late, bars, "primary", days, is_weekend(days), MODEL)
    without = exploratory_checks(late, late, "primary", days, is_weekend(days), MODEL)
    # The sample starts on a Monday, so 24 hours of weekday bars are lost without the history.
    assert with_history[2]["n_weekday"] > without[2]["n_weekday"]


def test_weekend_mix_by_hand():
    # Cell 3 has no weekday bars and cell 4 no weekend bars, so only cells 1 and 2 count,
    # with weights 1 and 3. Weekday means are 2 and 4, weekend means are 1 and 5.
    weekday, weekend = weekend_mix(np.array([20.0, 4, 0, 9]), np.array([10.0, 1, 0, 9]),
                                   np.array([1.0, 15, 8, 0]), np.array([1.0, 3, 2, 0]))
    assert weekday == pytest.approx((2 * 1 + 4 * 3) / 4)
    assert weekend == pytest.approx((1 * 1 + 5 * 3) / 4)


def test_prior_volatility_matching_removes_most_of_a_gap_that_is_only_calm():
    bars = simulate_calm_weekends()
    gap = 1 - run_size_matched(bars)["ratio"]["estimate"]
    matched = run_volatility_matched(bars)
    left = 1 - matched["ratio"]["estimate"]
    assert gap > 0.3
    # Not zero: one hour measures the market state with error, and the bins are coarse.
    # spec/METHODS.md states this limit.
    assert abs(left) < 0.25 * gap
    assert matched["weekend_share_matched"] == 1.0


def test_prior_volatility_matching_keeps_a_true_weekend_effect():
    # The same days with 20% more weekend impact give a ratio 20% higher.
    without = run_volatility_matched(simulate_calm_weekends())["ratio"]["estimate"]
    with_effect = run_volatility_matched(simulate_calm_weekends(1.2))["ratio"]["estimate"]
    assert with_effect / without == pytest.approx(1.2, abs=0.04)


def test_exploratory_section_is_separate_and_only_one_version_is_planned():
    bars = simulate_calm_weekends()
    dates = {"start": "2025-12", "end": "2026-11"}
    primary = estimate_sample(bars, {"id": "primary", **dates}, "TEST", MODEL)
    ongoing = estimate_sample(bars, {"id": "ongoing", **dates}, "TEST", MODEL)
    assert [c["status"] for c in primary["exploratory"]] == ["exploratory"] * 3
    assert [c["status"] for c in ongoing["exploratory"]] == ["planned_test", "exploratory", "exploratory"]
    assert [c["lookback_hours"] for c in ongoing["exploratory"]] == [1, 4, 24]
    assert primary["conclusion"] == conclusion(primary["main"], MODEL["meaningful_ratio"]) == "lower"
    assert not any("prior" in c["id"] for c in primary["robustness"])


# ---------- Extra ----------

def test_whole_weeks_cancel_a_shock_that_hits_the_whole_week():
    # The reason each week must bring its weekdays and weekend along together.
    bars = simulate_bars(lambda size: 4 * np.sqrt(size), noise=2.0)
    week = pd.factorize(week_starts(local_days(bars.index, "UTC")))[0]
    bars["return_bps"] *= np.random.default_rng(3).uniform(0.5, 1.5, 52)[week]
    by_day, by_week = run_size_matched(bars), run_size_matched(bars, by_week=True)
    assert width(by_week["weekday"]) > 1.5 * width(by_day["weekday"])
    assert width(by_week["ratio"]) < 0.7 * width(by_day["ratio"])


def test_bootstrap_interval_is_as_wide_as_theory_says():
    # With independent bars and one bin, the standard error is close to noise / sqrt(n).
    # Over 300 seeds the width averaged 99% of theory, with a spread of up to 8% (weekends),
    # because the bootstrap sees only 104 weekend days. 25% allows about three times that.
    bars = simulate_bars(lambda size: np.ones_like(size), noise=10.0)
    days = local_days(bars.index, "UTC")
    result, bins = size_matched(bars["return_bps"], bars["flow_musd"], days, is_weekend(days), 1, MODEL)
    for name in ("weekday", "weekend"):
        expected = 2 * 1.96 * 10.0 / np.sqrt(bins[0][f"n_{name}"])
        assert result[name]["ci_high"] - result[name]["ci_low"] == pytest.approx(expected, rel=0.25)


def test_zero_flow_bars_are_ignored():
    bars = simulate_bars(np.sqrt, weeks=8)
    extra = bars.copy()
    extra.index = extra.index + np.timedelta64(56, "D")
    extra["flow_musd"], extra["return_bps"] = 0.0, 999.0
    assert run_size_matched(pd.concat([bars, extra])) == run_size_matched(bars)


def test_interval_is_empty_when_a_draw_cannot_fill_every_bin():
    bars = simulate_bars(np.sqrt, weeks=1)
    days = local_days(bars.index, "UTC")
    few = bars.index.hour == 0   # 12 bars on each of 2 weekend days, for 20 bins
    result, _ = size_matched(bars["return_bps"][few], bars["flow_musd"][few], days[few],
                             is_weekend(days)[few], 20, MODEL)
    assert result["weekend"]["ci_low"] is None and result["ratio"]["ci_high"] is None


@pytest.mark.parametrize("low, high, ratio, expected", [
    (0.1, 0.5, 1.10, "higher"), (0.1, 0.5, 1.09, "higher_small"), (-0.5, -0.1, 0.9, "lower"),
    (-0.1, 0.5, 1.2, "unclear"), (0.0, 0.5, 1.2, "unclear"), (None, None, 1.2, None)])
def test_conclusion_rule(low, high, ratio, expected):
    results = {"difference": {"ci_low": low, "ci_high": high}, "ratio": {"estimate": ratio}}
    assert conclusion(results, 1.10) == expected


def test_volatility_and_volume_check_removes_a_pure_activity_difference():
    # Weekend returns and flows are both exactly half of weekday size, so the
    # adjusted comparison should see no difference even though raw impact differs.
    bars = simulate_bars(lambda size: 3 * size, weekend_flow_scale=1.0)
    weekend = is_weekend(local_days(bars.index, "UTC"))
    bars.loc[weekend] *= [0.5, 0.25, 0.25]
    result = estimate_sample(bars, {"id": "primary", "start": "2025-12", "end": "2026-11"}, "TEST", MODEL)
    check = {c["id"]: c for c in result["robustness"]}["volatility_volume"]
    assert result["main"]["ratio"]["estimate"] > 1.5
    assert check["ratio"]["estimate"] == pytest.approx(1.0, abs=0.05)

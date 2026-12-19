"""Estimate weekday and weekend price impact. The method is fixed in spec/METHODS.md."""

from statistics import NormalDist

import numpy as np
import pandas as pd
import statsmodels.api as sm

from weekend_impact.build import expected_bars, load_all_bars, load_bars
from weekend_impact.config import list_samples


# ---------- Days and weekends ----------

def local_days(times, timezone):
    """The calendar day of each bar in the given time zone."""
    return times.tz_convert(timezone).tz_localize(None).normalize()


def is_weekend(days):
    return np.asarray(days.day_of_week >= 5)   # Monday is 0, Saturday is 5


def week_starts(days):
    """The Monday that starts each day's week (Monday to Sunday)."""
    return days - pd.to_timedelta(days.day_of_week, unit="D")


# ---------- Intervals ----------

def value(number):
    """A plain float for the JSON file, or None if it could not be estimated."""
    return float(number) if np.isfinite(number) else None


def bootstrap_result(estimate, draws, confidence_level):
    """An estimate with a percentile interval.

    If any draw could not be computed, the interval is left empty instead of
    being based on the draws that happened to work.
    """
    tail = (1 - confidence_level) / 2
    low, high = np.quantile(draws, [tail, 1 - tail]) if np.isfinite(draws).all() else (np.nan, np.nan)
    return {"estimate": value(estimate), "ci_low": value(low), "ci_high": value(high)}


def safe_ratio(weekend, weekday):
    """Weekend divided by weekday. Not defined unless weekday impact is positive."""
    weekend, weekday = np.asarray(weekend, float), np.asarray(weekday, float)
    ratio = np.full(weekday.shape, np.nan)
    return np.divide(weekend, weekday, out=ratio, where=weekday > 0)


# ---------- Headline: size-matched comparison ----------

def bin_totals(y, bin_number, unit_number, n_units, n_bins):
    """Sum of y and number of bars, for every day or week (rows) and bin (columns)."""
    cell = unit_number * n_bins + bin_number
    size, shape = n_units * n_bins, (n_units, n_bins)
    return (np.bincount(cell, weights=y, minlength=size).reshape(shape),
            np.bincount(cell, minlength=size).reshape(shape).astype(float))


def draw_with_replacement(rng, n, draws):
    """How often each of n days (or weeks) is picked, one row per bootstrap draw."""
    return rng.multinomial(n, np.full(n, 1 / n), size=draws).astype(float)


def mean_by_bin(sums, counts):
    return np.divide(sums, counts, out=np.full(np.shape(sums), np.nan), where=counts > 0)


def size_matched(returns, flow, days, weekend, n_bins, model, weeks=None):
    """Compare weekday and weekend directional returns at matching flow sizes.

    All inputs are arrays with one value per bar. Returns the four results
    (weekday, weekend, difference, ratio) and a table of the bins.

    The bootstrap draws whole days, weekdays and weekend days separately. If
    `weeks` is given, it draws whole weeks instead, and each week brings its
    weekdays and its weekend along together. Only the intervals change.
    """
    returns, flow = np.asarray(returns, float), np.asarray(flow, float)
    usable = np.isfinite(returns) & np.isfinite(flow) & (flow != 0)
    y = (np.sign(flow) * returns)[usable]
    size = np.abs(flow)[usable]
    days, weekend = np.asarray(days)[usable], np.asarray(weekend)[usable]

    # Bin edges come from weekend flow sizes only, and stay fixed in the bootstrap.
    edges = np.quantile(size[weekend], np.linspace(0, model["flow_max_percentile"] / 100, n_bins + 1))
    inside = (size >= edges[0]) & (size <= edges[-1])
    bin_number = np.clip(np.searchsorted(edges, size, side="right") - 1, 0, n_bins - 1)

    rng = np.random.default_rng(model["random_seed"])
    n_draws = model["bootstrap_draws"]
    if weeks is not None:
        unique_weeks, week_number = np.unique(np.asarray(weeks)[usable], return_inverse=True)
        weeks_drawn = draw_with_replacement(rng, len(unique_weeks), n_draws)

    estimates, draws, bin_means, bin_counts = {}, {}, {}, {}
    for name, group in (("weekday", ~weekend), ("weekend", weekend)):
        # Every day or week can be drawn, even one with no bar inside the edges.
        if weeks is None:
            unique_days, unit_number = np.unique(days[group], return_inverse=True)
            times_drawn = draw_with_replacement(rng, len(unique_days), n_draws)
        else:
            unit_number, times_drawn = week_number[group], weeks_drawn   # same weeks for both groups
        keep = inside[group]
        sums, counts = bin_totals(y[group][keep], bin_number[group][keep], unit_number[keep],
                                  times_drawn.shape[1], n_bins)

        bin_means[name] = mean_by_bin(sums.sum(axis=0), counts.sum(axis=0))
        bin_counts[name] = counts.sum(axis=0)
        estimates[name] = bin_means[name].mean()
        draws[name] = mean_by_bin(times_drawn @ sums, times_drawn @ counts).mean(axis=1)

    level = model["confidence_level"]
    results = {name: bootstrap_result(estimates[name], draws[name], level) for name in estimates}
    results["difference"] = bootstrap_result(estimates["weekend"] - estimates["weekday"],
                                             draws["weekend"] - draws["weekday"], level)
    results["ratio"] = bootstrap_result(safe_ratio(estimates["weekend"], estimates["weekday"]),
                                        safe_ratio(draws["weekend"], draws["weekday"]), level)
    bins = [{"flow_low_musd": float(edges[i]), "flow_high_musd": float(edges[i + 1]),
             "weekday_return_bps": value(bin_means["weekday"][i]),
             "weekend_return_bps": value(bin_means["weekend"][i]),
             "n_weekday": int(bin_counts["weekday"][i]), "n_weekend": int(bin_counts["weekend"][i])}
            for i in range(n_bins)]
    return results, bins


# ---------- Exploratory: also matched on prior volatility ----------

def prior_volatility(bars, lookback_hours, bar_minutes):
    """Root mean square 5-minute return over the hours just before each bar.

    The bar itself is not included. The value is missing unless every earlier
    bar in the look-back is present and has a return.
    """
    n_back = lookback_hours * 60 // bar_minutes
    every_bar = pd.date_range(bars.index[0], bars.index[-1], freq=pd.Timedelta(minutes=bar_minutes))
    squared = (bars["return_bps"] ** 2).reindex(every_bar)   # gaps become missing values
    return np.sqrt(squared.shift(1).rolling(n_back).mean()).reindex(bars.index)


def weekend_mix(weekday_sums, weekday_counts, weekend_sums, weekend_counts):
    """Weekday and weekend averages over cells, both weighted by the weekend bars in each cell.

    Cells without bars from both groups are left out. Works on one row of
    cells, or on one row per bootstrap draw.
    """
    weight = np.where((weekday_counts > 0) & (weekend_counts > 0), weekend_counts, 0.0)
    total = weight.sum(axis=-1)
    averages = []
    for sums, counts in ((weekday_sums, weekday_counts), (weekend_sums, weekend_counts)):
        means = np.divide(sums, counts, out=np.zeros(np.shape(sums)), where=counts > 0)
        averages.append(np.divide((means * weight).sum(axis=-1), total,
                                  out=np.full(np.shape(total), np.nan), where=total > 0))
    return averages


def volatility_matched(returns, flow, prior, days, weekend, model):
    """Compare directional returns at matching flow size and matching prior volatility.

    Each bar goes into a cell: its flow-size bin by its prior-volatility bin.
    Both sets of edges come from weekend bars and stay fixed in the bootstrap,
    which draws whole days, weekdays and weekend days separately.
    """
    returns, flow, prior = (np.asarray(v, float) for v in (returns, flow, prior))
    usable = np.isfinite(returns) & np.isfinite(flow) & np.isfinite(prior) & (flow != 0)
    y = (np.sign(flow) * returns)[usable]
    size, prior = np.abs(flow)[usable], prior[usable]
    days, weekend = np.asarray(days)[usable], np.asarray(weekend)[usable]

    n_flow, n_vol = model["exploratory_flow_bins"], model["exploratory_volatility_bins"]
    flow_edges = np.quantile(size[weekend], np.linspace(0, model["flow_max_percentile"] / 100, n_flow + 1))
    vol_edges = np.quantile(prior[weekend], np.linspace(0, 1, n_vol + 1))
    inside = (size >= flow_edges[0]) & (size <= flow_edges[-1])
    flow_bin = np.clip(np.searchsorted(flow_edges, size, side="right") - 1, 0, n_flow - 1)
    # Only the inner edges are used, so the calmest and wildest bins are open-ended.
    cell = flow_bin * n_vol + np.searchsorted(vol_edges[1:-1], prior, side="left")

    rng = np.random.default_rng(model["random_seed"])
    totals, draws = [], []
    for group in (~weekend, weekend):
        unique_days, day_number = np.unique(days[group], return_inverse=True)
        times_drawn = draw_with_replacement(rng, len(unique_days), model["bootstrap_draws"])
        keep = inside[group]
        sums, counts = bin_totals(y[group][keep], cell[group][keep], day_number[keep],
                                  len(unique_days), n_flow * n_vol)
        totals += [sums.sum(axis=0), counts.sum(axis=0)]
        draws += [times_drawn @ sums, times_drawn @ counts]

    weekday, weekend_average = weekend_mix(*totals)
    weekday_draws, weekend_draws = weekend_mix(*draws)
    level = model["confidence_level"]
    weekday_counts, weekend_counts = totals[1], totals[3]
    return {
        "n_weekday": int(weekday_counts.sum()), "n_weekend": int(weekend_counts.sum()),
        "weekend_share_matched": value(weekend_counts[weekday_counts > 0].sum() / weekend_counts.sum()),
        "weekday": bootstrap_result(weekday, weekday_draws, level),
        "weekend": bootstrap_result(weekend_average, weekend_draws, level),
        "difference": bootstrap_result(weekend_average - weekday, weekend_draws - weekday_draws, level),
        "ratio": bootstrap_result(safe_ratio(weekend_average, weekday),
                                  safe_ratio(weekend_draws, weekday_draws), level),
    }


def exploratory_checks(bars, history, sample_id, days, weekend, model):
    """Added after seeing the first results. Kept apart from the robustness checks."""
    checks = []
    for hours in model["exploratory_lookback_hours"]:
        prior = prior_volatility(history, hours, model["bar_minutes"]).reindex(bars.index)
        planned = sample_id == "ongoing" and hours == model["planned_lookback_hours"]
        checks.append({
            "id": f"prior_volatility_{hours}h",
            "label": f"Also matched on volatility over the prior {hours} hour{'s' if hours > 1 else ''}",
            "unit": "bps at matched flow size and prior volatility",
            "status": "planned_test" if planned else "exploratory",
            "lookback_hours": hours,
            **volatility_matched(bars["return_bps"], bars["flow_musd"], prior, days, weekend, model)})
    return checks


# ---------- Secondary: straight line ----------

def straight_line(bars, days, weekend, model):
    """r = a + b*F + d*W + g*(F*W) + hour-of-day fixed effects, clustered by day."""
    usable = bars["return_bps"].notna().to_numpy()
    flow = bars["flow_musd"].to_numpy()[usable]
    w = np.asarray(weekend)[usable].astype(float)
    hour = bars.index.hour.to_numpy()[usable]
    # One hour is left out, because the constant already covers it.
    hours = [(hour == h).astype(float) for h in np.unique(hour)[1:]]
    x = np.column_stack([np.ones(len(flow)), flow, w, flow * w, *hours])
    day_number = pd.factorize(days[usable])[0]
    fit = sm.OLS(bars["return_bps"].to_numpy()[usable], x).fit(
        cov_type="cluster", cov_kwds={"groups": day_number})

    b, g = fit.params[1], fit.params[3]
    covariance = fit.cov_params()[np.ix_([1, 3], [1, 3])]
    z = NormalDist().inv_cdf(0.5 + model["confidence_level"] / 2)

    def result(estimate, slope_b, slope_g):
        """Delta method: slope_b and slope_g are how the estimate changes with b and g."""
        slopes = np.array([slope_b, slope_g])
        error = z * np.sqrt(slopes @ covariance @ slopes)
        return {"estimate": value(estimate), "ci_low": value(estimate - error),
                "ci_high": value(estimate + error)}

    nothing = {"estimate": None, "ci_low": None, "ci_high": None}
    return {"weekday": result(b, 1, 0), "weekend": result(b + g, 1, 1), "difference": result(g, 0, 1),
            "ratio": result((b + g) / b, -g / b**2, 1 / b) if b > 0 else nothing}


# ---------- Conclusion ----------

def conclusion(results, meaningful_ratio):
    """The wording rule fixed in advance in spec/METHODS.md."""
    low, high = results["difference"]["ci_low"], results["difference"]["ci_high"]
    ratio = results["ratio"]["estimate"]
    if low is None or ratio is None:
        return None
    if low > 0:
        return "higher" if ratio >= meaningful_ratio else "higher_small"
    return "lower" if high < 0 else "unclear"


# ---------- One sample ----------

def robustness_checks(bars, days, weekend, model):
    returns, flow = bars["return_bps"], bars["flow_musd"]
    unit = "bps at matched flow size"
    checks = []

    def add(id, label, unit, *arguments, weeks=None):
        results, _ = size_matched(*arguments, model, weeks=weeks)
        checks.append({"id": id, "label": label, "unit": unit, **results})

    daily_volatility = returns.groupby(days).transform("std")
    daily_volume = bars["volume_musd"].groupby(days).transform("sum")
    add("volatility_volume", "Adjusted for daily volatility and volume",
        "daily standard deviations at matched share of daily volume",
        returns / daily_volatility, flow / daily_volume, days, weekend, model["flow_bins"])

    timezone = model["alternate_weekend_timezone"]
    other_days = local_days(bars.index, timezone)
    add("weekend_alternate", f"Weekend in {timezone.split('/')[-1].replace('_', ' ')} time", unit,
        returns, flow, other_days, is_weekend(other_days), model["flow_bins"])

    for n_bins in model["robustness_flow_bins"]:
        add(f"bins_{n_bins}", f"{n_bins} flow bins", unit, returns, flow, days, weekend, n_bins)

    add("weekly_bootstrap", "Resampling whole weeks", unit,
        returns, flow, days, weekend, model["flow_bins"], weeks=week_starts(days))
    return checks


def impact_by_hour(bars, days, weekend, model):
    rows = []
    for hour in range(24):
        now = bars.index.hour == hour
        results, _ = size_matched(bars["return_bps"][now], bars["flow_musd"][now], days[now],
                                  weekend[now], model["by_hour_flow_bins"], model)
        rows.append({"hour_utc": hour, **{k: results[k] for k in ("weekday", "weekend", "ratio")}})
    return rows


def daily_context(bars, days, weekend):
    """Median daily volume and volatility, for weekdays and weekends."""
    daily = pd.DataFrame({"volume": bars["volume_musd"].groupby(days).sum(),
                          "volatility": bars["return_bps"].groupby(days).std()})
    on_weekend = is_weekend(daily.index)
    return {f"median_daily_{name}_{unit}": {"weekday": value(daily.loc[~on_weekend, name].median()),
                                           "weekend": value(daily.loc[on_weekend, name].median())}
            for name, unit in (("volume", "musd"), ("volatility", "bps"))}


def estimate_sample(bars, sample, symbol, model, history=None):
    """Every result for one coin and one sample, in the results.json layout.

    `history` is every bar held for the coin. Only the exploratory section uses
    it, to look back past the first bar of the sample.
    """
    days = local_days(bars.index, model["weekend_timezone"])
    weekend = is_weekend(days)
    main, bins = size_matched(bars["return_bps"], bars["flow_musd"], days, weekend,
                              model["flow_bins"], model)
    unique_days = days.unique()
    return {
        "id": sample["id"], "symbol": symbol, "start": sample["start"], "end": sample["end"],
        "n_bars": len(bars), "n_days": len(unique_days),
        "n_weekend_days": int(is_weekend(unique_days).sum()),
        "n_bars_dropped": expected_bars(sample["start"], sample["end"], model["bar_minutes"]) - len(bars),
        "main": {"unit": "bps at matched flow size", **main},
        "straight_line": {"unit": "bps per $1 million", **straight_line(bars, days, weekend, model)},
        "conclusion": conclusion(main, model["meaningful_ratio"]),
        "robustness": robustness_checks(bars, days, weekend, model),
        "by_hour": impact_by_hour(bars, days, weekend, model),
        "flow_bins": bins,
        "context": daily_context(bars, days, weekend),
        "exploratory": exploratory_checks(bars, bars if history is None else history,
                                          sample["id"], days, weekend, model),
    }


def print_result(result):
    def line(label, part):
        numbers = [part[k][f] for k in ("weekday", "weekend", "difference", "ratio")
                   for f in ("estimate", "ci_low", "ci_high")]
        text = ["n/a" if n is None else f"{n:.4g}" for n in numbers]
        cells = [f"{text[i]} [{text[i + 1]}, {text[i + 2]}]" for i in range(0, 12, 3)]
        print(f"  {label:<42}" + "".join(f"{cell:<32}" for cell in cells).rstrip())

    print(f"\n{result['symbol']} {result['id']} ({result['start']} to {result['end']}): "
          f"{result['n_bars']:,} bars, {result['n_bars_dropped']:,} dropped, "
          f"{result['n_days']} days, {result['n_weekend_days']} on weekends")
    print(f"  {'':<42}{'weekday':<32}{'weekend':<32}{'difference':<32}ratio")
    line("HEADLINE size-matched", result["main"])
    line("Straight line (can mislead)", result["straight_line"])
    for check in result["robustness"]:
        line(check["label"], check)
    print(f"  Conclusion: {result['conclusion']}")
    print("  Exploratory, added after seeing the first results. Not part of the conclusion:")
    for check in result["exploratory"]:
        planned = " (planned test)" if check["status"] == "planned_test" else ""
        line(f"Matched on prior {check['lookback_hours']}h volatility{planned}", check)


def estimate(config, root, through=None):
    """Estimate every sample for every symbol. Returns the list for results.json."""
    results = []
    for sample in list_samples(config, through):
        for symbol in config["data"]["symbols"]:
            bars = load_bars(config, root, symbol, sample["start"], sample["end"])
            results.append(estimate_sample(bars, sample, symbol, config["model"],
                                           history=load_all_bars(root, symbol)))
            print_result(results[-1])
    return results

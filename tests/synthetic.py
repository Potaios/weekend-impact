"""SYNTHETIC DATA, for tests only. Nothing here describes real markets.

simulate_bars  makes 5-minute bars in memory, to test the estimators.
write_files    makes fake monthly Binance ZIPs, to test the whole pipeline.

To run the whole pipeline on synthetic data in a temporary folder:
    python tests/synthetic.py
"""

import functools
import hashlib
import http.server
import sys
import tempfile
import threading
import zipfile
from contextlib import contextmanager
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from weekend_impact.build import COLUMNS, month_end, month_start   # noqa: E402
from weekend_impact.config import REPOSITORY, load_config, needed_months   # noqa: E402


def simulate_bars(impact, weekend_flow_scale=0.5, weekend_multiplier=1.0, weeks=52, noise=8.0, seed=1):
    """5-minute bars where return = impact(size) in the flow's direction, plus noise.

    Flow sizes are heavy-tailed. Weekend flows are scaled by weekend_flow_scale,
    and weekend impact at every size is multiplied by weekend_multiplier.
    """
    rng = np.random.default_rng(seed)
    times = pd.date_range("2025-12-01", periods=weeks * 7 * 288, freq="5min", tz="UTC")
    weekend = times.day_of_week >= 5
    size = np.exp(1.2 * rng.standard_normal(len(times))) * np.where(weekend, weekend_flow_scale, 1.0)
    sign = rng.choice([-1.0, 1.0], len(times))
    signal = sign * impact(size) * np.where(weekend, weekend_multiplier, 1.0)
    return pd.DataFrame({"return_bps": signal + noise * rng.standard_normal(len(times)),
                         "flow_musd": sign * size, "volume_musd": 5 * size}, index=times)


def simulate_minutes(month, price, weekend_multiplier, rng):
    """One month of 1-minute klines, with some gaps and some exact duplicates."""
    times = pd.date_range(month_start(month), month_end(month), freq="min", inclusive="left")
    weekend = (times.day_of_week >= 5)[::5]
    n_bars = len(times) // 5
    # 5-minute flow in $ millions, then split over the bar's five minutes.
    flow = np.exp(1.2 * rng.standard_normal(n_bars)) * np.where(weekend, 0.5, 1.0)
    flow *= rng.choice([-1.0, 1.0], n_bars)
    impact = np.sign(flow) * 4 * np.sqrt(np.abs(flow)) * np.where(weekend, weekend_multiplier, 1.0)
    returns = np.repeat(impact / 5, 5) + rng.normal(0, 3, len(times))
    minute_flow = np.repeat(flow / 5, 5) * 1e6
    quote = np.abs(minute_flow) * rng.uniform(2, 10, len(times)) + 1
    taker = (quote + minute_flow) / 2

    close = np.round(price * np.exp(np.cumsum(returns) / 10_000), 2)
    opened = np.r_[price, close[:-1]]
    # Real files switched from milliseconds to microseconds in January 2025.
    per_second = 1_000 if month <= "2024-12" else 1_000_000
    open_time = times.as_unit("s").asi8 * per_second
    frame = pd.DataFrame(dict(zip(COLUMNS, [
        open_time, opened, np.maximum(opened, close), np.minimum(opened, close), close,
        quote / close, open_time + 60 * per_second - 1, quote, rng.integers(1, 5000, len(times)),
        taker / close, taker, 0])))

    kept = np.ones(len(frame), bool)
    kept[1000:1007] = False                        # 7 missing minutes spoil bars 200 and 201
    kept[rng.integers(2000, len(frame))] = False   # 1 missing minute spoils one more bar
    frame = frame[kept]
    return pd.concat([frame, frame.iloc[500:503]]), close[-1]   # 3 exact duplicates


def write_zip(frame, path, header=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(path.stem + ".csv", frame.to_csv(index=False, header=header))
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    path.with_name(path.name + ".CHECKSUM").write_text(f"{digest}  {path.name}\n")


def write_files(config, server, through=None, weekend_multipliers=(1.2, 1.0)):
    """Fake files in the same folder layout as the Binance server."""
    for number, symbol in enumerate(config["data"]["symbols"]):
        rng, price = np.random.default_rng(100 + number), (90_000.0, 3_000.0)[number]
        for month in needed_months(config, through):
            frame, price = simulate_minutes(month, price, weekend_multipliers[number], rng)
            interval = config["data"]["interval"]
            write_zip(frame, Path(server) / symbol / interval / f"{symbol}-{interval}-{month}.zip",
                      header=month.endswith("-03"))   # "no reliable header row": some files have one


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


@contextmanager
def local_server(folder):
    """Serve a folder on this computer only, in place of data.binance.vision."""
    handler = functools.partial(QuietHandler, directory=str(folder))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()


def make_root(folder, base_url, months=None):
    """A folder with config.toml and the SYNTHETIC marker, ready for --root.

    The settings are copied from the repository. Only the server changes and,
    to make tests faster, the months: {"primary": (start, end), ...}.
    """
    original = load_config(REPOSITORY)
    text = (REPOSITORY / "config.toml").read_text(encoding="utf-8")
    text = text.replace(original["data"]["base_url"], base_url)
    for name, (start, end) in (months or {}).items():
        old = original["samples"][name]
        text = text.replace(f'[samples.{name}]\nstart = "{old["start"]}"\nend = "{old["end"]}"',
                            f'[samples.{name}]\nstart = "{start}"\nend = "{end}"')
    folder = Path(folder)
    (folder / "data").mkdir(parents=True)
    (folder / "data" / "SYNTHETIC").write_text("Made by tests/synthetic.py. Not real data.\n")
    (folder / "config.toml").write_text(text, encoding="utf-8")
    return folder


if __name__ == "__main__":
    from weekend_impact.__main__ import main
    through = sys.argv[1] if len(sys.argv) > 1 else None
    folder = Path(tempfile.mkdtemp(prefix="weekend_impact_SYNTHETIC_"))
    print(f"SYNTHETIC DATA in {folder}\n"
          "Built-in truth: BTC weekend impact is 20% higher at every size, ETH has no weekend effect.")
    with local_server(folder / "server") as url:
        root = make_root(folder / "root", url)
        write_files(load_config(root), folder / "server", through)
        main(["all", "--root", str(root)] + (["--through", through] if through else []))

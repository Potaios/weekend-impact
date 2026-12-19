"""Read config.toml and work out which months each sample needs."""

import re
import tomllib
from pathlib import Path

REPOSITORY = Path(__file__).resolve().parent.parent


class PipelineError(Exception):
    """A problem the user can act on. Shown as a message, without a traceback."""


def load_config(root):
    path = Path(root) / "config.toml"
    if not path.exists():
        raise PipelineError(f"{path} not found. Run this from the repository folder.")
    return tomllib.loads(path.read_text(encoding="utf-8"))


def months_between(start, end):
    """Every month from start to end, both included, as 'YYYY-MM'."""
    for month in (start, end):
        if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
            raise PipelineError(f"'{month}' is not a month. Use YYYY-MM, for example 2026-12.")
    first = int(start[:4]) * 12 + int(start[5:]) - 1
    last = int(end[:4]) * 12 + int(end[5:]) - 1
    return [f"{n // 12}-{n % 12 + 1:02d}" for n in range(first, last + 1)]


def list_samples(config, through=None):
    """Samples to estimate, as dicts with id, start and end.

    Primary and confirmation always run. With `through`, add all new months
    combined ("ongoing") and each new month alone ("month-YYYY-MM").
    """
    samples = [{"id": name, **config["samples"][name]} for name in ("primary", "confirmation")]
    if through is not None:
        start = config["samples"]["ongoing"]["start"]
        new_months = months_between(start, through)
        if not new_months:
            raise PipelineError(f"--through {through} is before the ongoing sample starts ({start}).")
        samples.append({"id": "ongoing", "start": start, "end": through})
        samples += [{"id": f"month-{m}", "start": m, "end": m} for m in new_months]
    return samples


def needed_months(config, through=None):
    """Every month that any sample uses, in date order, without repeats."""
    return sorted({month for sample in list_samples(config, through)
                   for month in months_between(sample["start"], sample["end"])})


def is_synthetic(root):
    """The test-data generator leaves this marker next to the data it makes."""
    return (Path(root) / "data" / "SYNTHETIC").exists()

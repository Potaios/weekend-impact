"""Run the whole pipeline on SYNTHETIC files from a local server, in a temporary folder."""

import json
import re

import pytest

from weekend_impact import export as export_module
from weekend_impact.__main__ import main
from weekend_impact.config import REPOSITORY, PipelineError, list_samples, load_config, needed_months

from synthetic import local_server, make_root, write_files

# The confirmation months cover the switch from milliseconds to microseconds.
MONTHS = {"confirmation": ("2024-12", "2025-01"), "primary": ("2026-10", "2026-11")}
THROUGH = "2026-12"


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    folder = tmp_path_factory.mktemp("synthetic")
    with local_server(folder / "server") as url:
        root = make_root(folder / "root", url, MONTHS)
        write_files(load_config(root), folder / "server", THROUGH)
        main(["all", "--root", str(root), "--through", THROUGH])
        yield folder, root, url


def read_results(root):
    return json.loads((root / "docs" / "data" / "results.json").read_text())


def spec_example():
    """The results.json example in spec/ARCHITECTURE.md, with {} replaced by a full interval."""
    text = (REPOSITORY / "spec" / "ARCHITECTURE.md").read_text(encoding="utf-8")
    block = re.search(r"```\n(\{\n  \"schema_version\".*?)```", text, re.S).group(1)
    return json.loads(block.replace("{}", '{"estimate": 0, "ci_low": 0, "ci_high": 0}'))


def differences(example, actual, where="$"):
    """Every place where the keys or types of `actual` do not match the example."""
    if actual is None:
        return []   # null means "not estimated"
    if isinstance(example, dict):
        if not isinstance(actual, dict) or list(example) != list(actual):
            return [f"{where}: {list(example)} != {actual if not isinstance(actual, dict) else list(actual)}"]
        return [d for key in example for d in differences(example[key], actual[key], f"{where}.{key}")]
    if isinstance(example, list):
        if not isinstance(actual, list) or not actual:
            return [f"{where}: expected a list with entries"]
        return [d for i, item in enumerate(actual) for d in differences(example[0], item, f"{where}[{i}]")]
    kinds = (int, float) if isinstance(example, int) and not isinstance(example, bool) else type(example)
    good = isinstance(actual, kinds) and isinstance(actual, bool) == isinstance(example, bool)
    return [] if good else [f"{where}: {actual!r} has the wrong type"]


def test_json_matches_the_format_in_the_spec(site):
    results = read_results(site[1])
    assert differences(spec_example(), results) == []
    assert results["is_synthetic"] is True
    assert [(s["id"], s["symbol"]) for s in results["samples"]] == [
        (id, symbol) for id in ("primary", "confirmation", "ongoing", "month-2026-12")
        for symbol in ("BTCUSDT", "ETHUSDT")]
    for sample in results["samples"]:
        assert len(sample["by_hour"]) == 24 and len(sample["flow_bins"]) == 20
        assert [c["id"] for c in sample["robustness"]] == [
            "volatility_volume", "weekend_alternate", "bins_10", "bins_40", "weekly_bootstrap"]
        assert [c["id"] for c in sample["exploratory"]] == [
            "prior_volatility_1h", "prior_volatility_4h", "prior_volatility_24h"]
        planned = [c["id"] for c in sample["exploratory"] if c["status"] == "planned_test"]
        assert planned == (["prior_volatility_1h"] if sample["id"] == "ongoing" else [])
        weekly = sample["robustness"][4]
        assert weekly["ratio"]["estimate"] == pytest.approx(sample["main"]["ratio"]["estimate"], rel=1e-12)
        # Every synthetic month has three spoiled bars.
        months = 1 if sample["start"] == sample["end"] else 2
        assert sample["n_bars_dropped"] == 3 * months


def test_second_run_gives_the_same_results_and_downloads_nothing(site, capsys):
    _, root, _ = site
    before = read_results(root)
    main(["all", "--root", str(root), "--through", THROUGH])
    assert "0 new, 10 already held" in capsys.readouterr().out
    assert read_results(root)["samples"] == before["samples"]


def test_adding_new_months_leaves_the_frozen_samples_unchanged(site):
    _, root, _ = site
    with_new = read_results(root)["samples"]
    main(["estimate", "--root", str(root)])
    assert read_results(root)["samples"] == with_new[:4]


def test_missing_file_stops_and_is_named(site):
    _, root, _ = site
    with pytest.raises(SystemExit, match="BTCUSDT-1m-2027-01.zip is missing on the server"):
        main(["all", "--root", str(root), "--through", "2027-01"])


def test_wrong_checksum_stops(site, tmp_path):
    folder, _, _ = site
    bad = tmp_path / "server" / "BTCUSDT" / "1m"
    bad.mkdir(parents=True)
    name = "BTCUSDT-1m-2024-12.zip"
    (bad / name).write_bytes(b"damaged")
    (bad / f"{name}.CHECKSUM").write_text("0" * 64 + f"  {name}\n")
    with local_server(tmp_path / "server") as url:
        root = make_root(tmp_path / "root", url, MONTHS)
        with pytest.raises(SystemExit, match="checksum does not match"):
            main(["download", "--root", str(root)])
    assert not list((root / "data" / "raw").rglob("*.zip"))


def test_synthetic_results_never_reach_the_website_folder(site, monkeypatch):
    _, root, _ = site
    path = root / "docs" / "data" / "results.json"
    before = path.read_bytes()
    monkeypatch.setattr(export_module, "REPOSITORY", root)   # pretend this is the repository
    with pytest.raises(PipelineError, match="synthetic"):
        export_module.export([], root)
    assert path.read_bytes() == before


def test_samples_follow_the_config():
    config = load_config(REPOSITORY)
    assert [s["id"] for s in list_samples(config)] == ["primary", "confirmation"]
    months = needed_months(config, "2027-02")
    assert (months[0], months[-1], len(months)) == ("2024-12", "2027-02", 27)
    for bad in ("2026-11", "2026-13", "December"):
        with pytest.raises(PipelineError):
            list_samples(config, bad)

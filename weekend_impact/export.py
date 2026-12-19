"""Write docs/data/results.json in the format fixed in spec/ARCHITECTURE.md."""

import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from weekend_impact.config import REPOSITORY, PipelineError, is_synthetic


def code_commit():
    """The current git commit, or None if the code or settings differ from it."""
    def git(*arguments):
        return subprocess.run(["git", "-C", str(REPOSITORY), *arguments],
                              capture_output=True, text=True, check=True).stdout.strip()
    try:
        commit = git("rev-parse", "HEAD")
        changed = git("status", "--porcelain", "--", "weekend_impact", "config.toml")
    except (OSError, subprocess.CalledProcessError):
        return None
    return None if changed else commit


def export(samples, root):
    path = Path(root) / "docs" / "data" / "results.json"
    synthetic = is_synthetic(root)
    if synthetic and path.resolve() == (REPOSITORY / "docs" / "data" / "results.json").resolve():
        raise PipelineError("data/ holds synthetic test data, so docs/data/results.json was not "
                            "written. Delete the data folder and download the real files.")
    document = {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "code_commit": code_commit(),
        "is_synthetic": synthetic,
        "samples": samples,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    # allow_nan=False: NaN is not valid JSON and would break the website.
    path.write_text(json.dumps(document, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(f"\nWrote {path}" + ("  *** SYNTHETIC DATA ***" if synthetic else ""))
    if document["code_commit"] is None:
        print("Note: code_commit is null, because the code or config.toml is not committed to git.")

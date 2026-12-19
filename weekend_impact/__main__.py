"""Command line. Run: python -m weekend_impact {download,build,estimate,all}"""

import argparse
import sys
from pathlib import Path

from weekend_impact.build import build
from weekend_impact.config import REPOSITORY, PipelineError, list_samples, load_config
from weekend_impact.download import download
from weekend_impact.estimate import estimate
from weekend_impact.export import export


def main(arguments=None):
    parser = argparse.ArgumentParser(prog="python -m weekend_impact")
    parser.add_argument("command", choices=["download", "build", "estimate", "all"],
                        help="estimate also writes docs/data/results.json")
    parser.add_argument("--through", metavar="YYYY-MM",
                        help="last month of the ongoing sample (default: no ongoing sample)")
    parser.add_argument("--root", type=Path, default=REPOSITORY,
                        help="folder with config.toml, data/ and docs/ (for tests; default: this repository)")
    options = parser.parse_args(arguments)
    try:
        config = load_config(options.root)
        list_samples(config, options.through)   # reject a bad --through before doing any work
        if options.command in ("download", "all"):
            download(config, options.root, options.through)
        if options.command in ("build", "all"):
            build(config, options.root, options.through)
        if options.command in ("estimate", "all"):
            export(estimate(config, options.root, options.through), options.root)
    except PipelineError as error:
        sys.exit(f"FAILED: {error}")


if __name__ == "__main__":
    main()

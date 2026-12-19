"""Download monthly ZIP files from Binance and verify each against its checksum."""

import hashlib
import ssl
import urllib.error
import urllib.request
from pathlib import Path

import truststore

from weekend_impact.config import PipelineError, needed_months

# Verify connections with the operating system's certificates, as in check_data.py.
SSL_CONTEXT = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)


def zip_path(config, root, symbol, month):
    name = f"{symbol}-{config['data']['interval']}-{month}.zip"
    return Path(root) / "data" / "raw" / symbol / name


def checksum_path(path):
    return path.with_name(path.name + ".CHECKSUM")


def checksum_matches(path):
    """True if the ZIP and its .CHECKSUM file are both held and agree."""
    if not path.exists() or not checksum_path(path).exists():
        return False
    expected = checksum_path(path).read_text(encoding="utf-8").split()
    return bool(expected) and hashlib.sha256(path.read_bytes()).hexdigest() == expected[0].lower()


def fetch(url):
    name = url.rsplit("/", 1)[-1]
    try:
        with urllib.request.urlopen(url, timeout=120, context=SSL_CONTEXT) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        if error.code == 404:
            raise PipelineError(f"{name} is missing on the server (HTTP 404): {url}\n"
                                "Nothing was estimated. A new month is usually published "
                                "early in the following month.") from error
        raise PipelineError(f"the server answered {error.code} for {name}: {url}\n"
                            "403 or 451 suggests a block on your network or region.") from error
    except OSError as error:   # no connection, timeout, certificate problem
        raise PipelineError(f"could not download {name} ({error}).\n"
                            "Run the command again. Files already held are kept.") from error


def download(config, root, through=None):
    """Fetch every file the samples need, skipping verified files already held."""
    data = config["data"]
    downloaded = held = 0
    for symbol in data["symbols"]:
        for month in needed_months(config, through):
            path = zip_path(config, root, symbol, month)
            if checksum_matches(path):
                held += 1
                continue
            url = f"{data['base_url']}/{symbol}/{data['interval']}/{path.name}"
            content, checksum = fetch(url), fetch(url + ".CHECKSUM")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
            checksum_path(path).write_bytes(checksum)
            if not checksum_matches(path):
                path.unlink()
                raise PipelineError(f"{path.name}: checksum does not match. Run the command again.")
            downloaded += 1
            print(f"  {path.name}  {len(content) / 1e6:.1f} MB, checksum OK", flush=True)
    print(f"Download finished: {downloaded} new, {held} already held.")

"""Check that this computer can download the data, and that it looks as expected.

Run: python check_data.py
Install requirements.txt first. Saves nothing.
"""

import csv
import hashlib
import io
import ssl
import sys
import urllib.error
import urllib.request
import zipfile
from datetime import datetime, timezone

try:
    import truststore
except ImportError:
    sys.exit("FAILED: the 'truststore' package is missing from this Python:\n"
             f"  {sys.executable}\n"
             "Install it by running:\n"
             f'  "{sys.executable}" -m pip install -r requirements.txt')

BASE = "https://data.binance.vision/data/spot/monthly/klines"
# One file from each timestamp format, at the two ends of the study period.
FILES = [("BTCUSDT", "2024-12"), ("BTCUSDT", "2026-11")]


# Verify connections with the operating system's certificates, not Python's own.
SSL_CONTEXT = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)


def fetch(url):
    with urllib.request.urlopen(url, timeout=120, context=SSL_CONTEXT) as response:
        return response.read()


def to_utc(raw):
    """Timestamps are milliseconds in older files and microseconds in newer ones."""
    value = int(raw)
    seconds = value / (1_000_000 if value > 10**14 else 1_000)
    return datetime.fromtimestamp(seconds, tz=timezone.utc)


def check(symbol, month):
    name = f"{symbol}-1m-{month}.zip"
    url = f"{BASE}/{symbol}/1m/{name}"
    content = fetch(url)
    expected = fetch(url + ".CHECKSUM").decode().split()[0]
    if hashlib.sha256(content).hexdigest() != expected:
        raise ValueError(f"{name}: checksum does not match. Try again.")

    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        text = archive.read(archive.namelist()[0]).decode()
    rows = [row for row in csv.reader(io.StringIO(text)) if row and row[0].isdigit()]
    if not rows or len(rows[0]) != 12:
        raise ValueError(f"{name}: expected 12 columns. The file format may have changed.")

    first, last = to_utc(rows[0][0]), to_utc(rows[-1][0])
    if first.strftime("%Y-%m") != month or last.strftime("%Y-%m") != month:
        raise ValueError(f"{name}: dates run {first} to {last}, outside {month}.")
    if any(float(row[10]) > float(row[7]) * 1.000001 for row in rows):
        raise ValueError(f"{name}: taker buy volume exceeds total volume.")

    year, mon = map(int, month.split("-"))
    start = datetime(year, mon, 1, tzinfo=timezone.utc)
    end = datetime(year + mon // 12, mon % 12 + 1, 1, tzinfo=timezone.utc)
    missing = int((end - start).total_seconds() // 60) - len(rows)
    print(f"OK  {name}: {len(rows):,} minutes, {missing:,} missing")


def main():
    try:
        for symbol, month in FILES:
            check(symbol, month)
    except urllib.error.HTTPError as error:
        sys.exit(f"FAILED: the server answered {error.code} for {error.url}\n"
                 "403 or 451 suggests a block on your network or region. 404 means the file is missing.")
    except urllib.error.URLError as error:
        sys.exit(f"FAILED: could not connect ({error.reason}).\n"
                 f"Python used: {sys.executable} ({sys.version.split()[0]})")
    except (ValueError, zipfile.BadZipFile) as error:
        sys.exit(f"FAILED: {error}")
    print("\nThe data is reachable and looks right. You can start the project.")


if __name__ == "__main__":
    main()

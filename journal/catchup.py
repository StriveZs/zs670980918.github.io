"""Decide whether the backup schedule should run the normal Pages publisher."""
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import json
import os
import urllib.request

UTC = timezone.utc
INDEX = 'https://strivezs.com/brief-data/index.json'


def reason(now, modified, files):
    if not isinstance(files, list) or not files or not all(isinstance(k, str) for k in files):
        return 'invalid edition index'
    if not modified or not modified.tzinfo or modified > now + timedelta(minutes=5):
        return 'unknown publish time'
    age = now - modified
    if age >= timedelta(hours=2):
        return 'last release at least two hours ago'
    # The most recent 21:00 Asia/Shanghai deadline, including checks after midnight.
    day = (now.astimezone(UTC) - timedelta(hours=13)).date()
    if age >= timedelta(minutes=20) and any(
            f'{topic}-daily-{day}.html' not in files for topic in ('ai', 'finance')):
        return 'daily edition missing'
    return ''


def check():
    # Use the same identifiable client as the archive restore step.
    request = urllib.request.Request(INDEX, headers={
        'User-Agent': 'StriveZs-Archive/1.0 (+https://strivezs.com/)',
        'Cache-Control': 'no-cache',
    })
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            stamp = parsedate_to_datetime(response.headers.get('Last-Modified', ''))
            return reason(datetime.now(UTC), stamp, json.load(response))
    except (OSError, ValueError, TypeError, OverflowError):
        # Normal publication has separate archive checks and refuses to drop any issue.
        return 'could not confirm publication'


if __name__ == '__main__':
    why = check()
    print('Catch-up requested: ' + why if why else 'Recent publication verified, skipping refresh.')
    if 'GITHUB_OUTPUT' in os.environ:
        with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
            print('due=' + str(bool(why)).lower(), file=output)

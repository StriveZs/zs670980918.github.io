"""Stable, opaque analytics IDs for already published static notes."""
from hashlib import sha256
import json
from pathlib import Path
from urllib.parse import quote
from fieldnotes import GUIDES

BASE = Path(__file__).resolve().parent
CATALOG = BASE / 'cloudflare' / 'reading-catalog.json'

def reading_catalog():
    notes = [(path, title) for path, title, _ in json.loads((BASE/'archive.json').read_text())]
    notes.extend(('en/note-'+slug+'.html', title) for _, slug, _, title, *_ in GUIDES)
    result = {}
    for path, title in notes:
        key = 't:' + sha256(path.encode()).hexdigest()[:16]
        if key in result:
            raise ValueError('Duplicate reading ID')
        result[key] = [quote(path), title]
    return result

if __name__ == '__main__':
    CATALOG.write_text(json.dumps(reading_catalog(), ensure_ascii=False, indent=1)+'\n', encoding='utf8')

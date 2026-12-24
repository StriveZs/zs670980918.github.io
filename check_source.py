"""Run before publication or locally after staging. Only inspect tracked inputs."""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ALLOWED = {'CNAME', '.gitattributes', '.gitignore', 'README.md',
           'check_source.py', '.github/workflows/strivezs.yml',
           '.github/workflows/catchup.yml'}
UNSAFE = re.compile(
    r'(^|/)(node_modules|\.wrangler|\.env[^/]*|\.dev\.vars[^/]*|db\.json|_config\.yml|'
    r'wrangler\.jsonc?|[^/]+\.(?:log|zip|bundle|key|pem|p12|sqlite3?|bak|xml))($|/)', re.I)
MARKERS = re.compile(
    rb'\A\s*\{\s*"format"\s*:\s*"strivezs-v1"|<wp:(?:comment_author|author_email|post_password)|-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----'
    rb'|/Users/[\w.-]+/|https?://(?:\d{1,3}\.){3}\d{1,3}/wp-content/', re.I)


def verify():
    tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
    names = set(filter(None, tracked))
    for name in sorted(names):
        path = ROOT / name
        if ((name not in ALLOWED and not name.startswith('journal/')) or
                UNSAFE.search(name) or path.resolve() != path or not path.is_file()):
            raise SystemExit(f'Unexpected input in repository: {name}')
        if MARKERS.search(path.read_bytes()):
            raise SystemExit(f'Check sensitive data in {name}')
    catalog = json.loads((ROOT / 'journal/archive.json').read_text(encoding='utf8'))
    expected = {'journal/' + entry[0] + 'index.html' for entry in catalog}
    notes = {name for name in names if re.fullmatch(r'journal/20\d\d/\d\d/\d\d/[^/]+/index.html', name)}
    if len(notes) < 479 or expected != notes or len(notes) != len(catalog):
        raise SystemExit('Published note paths differ from the archive')
    print(f'Checked {len(names)} inputs and {len(notes)} archived notes')


if __name__ == '__main__':
    verify()

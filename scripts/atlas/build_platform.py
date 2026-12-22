"""Build public/atlas/index.html (the page /admin/atlas frames) from scripts/atlas/atlas.html.

The same source also runs as the Claude artifact, where it loads d3, pdf.js and SheetJS from cdnjs.
On pier.vip the page runs on our own origin with an admin's token, so it must not run third-party
scripts: this points them at copies under public/atlas/vendor/ (same versions, checked against npm).

  python3 scripts/atlas/build_platform.py
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'scripts', 'atlas', 'atlas.html')
OUT = os.path.join(ROOT, 'public', 'atlas', 'index.html')
VENDOR = os.path.join(ROOT, 'public', 'atlas', 'vendor')
CDN = 'https://cdnjs.cloudflare.com/ajax/libs/'

s = open(SRC, encoding='utf-8').read()
missing = [p for p in sorted(set(re.findall(re.escape(CDN) + r'([\w./-]+)', s))) if not os.path.isfile(os.path.join(VENDOR, p))]
if missing:
    sys.exit('Add these to public/atlas/vendor/ first: ' + ', '.join(missing))
s = s.replace(CDN, 'vendor/')
leftover = [u for u in re.findall(r'<script[^>]+src="(https?://[^"]+)"', s)]
if leftover:
    sys.exit('Third-party scripts left in the page: ' + ', '.join(leftover))
open(OUT, 'w', encoding='utf-8').write(s)
print('wrote', os.path.relpath(OUT, ROOT), len(s), 'bytes')

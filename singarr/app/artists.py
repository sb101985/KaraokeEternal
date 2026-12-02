"""Artist name standardization: Lidarr first, then MusicBrainz (1 request/second, per their rules)."""
import json
import re
import time
import urllib.parse
import urllib.request

from names import loose

MB_URL = 'https://musicbrainz.org/ws/2/artist/'
UA = 'Singarr/1.0 ( https://baylorlab.com )'
SPLIT_FEAT = re.compile(r'\s+(feat\.|ft\.|featuring|vs\.?|with)\s+', re.I)
SPLIT_AND = re.compile(r'\s+(&|and|x|\+)\s+|\s*,\s+', re.I)

_last_call = [0.0]


def mb_search(name, limit=10):
    wait = 1.1 - (time.time() - _last_call[0])
    if wait > 0:
        time.sleep(wait)
    q = 'artist:"%s" OR alias:"%s"' % (name.replace('"', ''), name.replace('"', ''))
    url = MB_URL + '?' + urllib.parse.urlencode({'query': q, 'fmt': 'json', 'limit': limit})
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    for attempt in range(3):
        try:
            _last_call[0] = time.time()
            data = json.loads(urllib.request.urlopen(req, timeout=30).read())
            break
        except urllib.error.HTTPError as e:
            if e.code == 503:  # rate limited: back off
                time.sleep(3 + attempt * 3)
                continue
            raise
    else:
        raise RuntimeError('MusicBrainz is rate limiting')
    out = []
    for a in data.get('artists', []):
        names = [a.get('name', ''), a.get('sort-name', '')] + [x.get('name', '') for x in a.get('aliases') or []]
        out.append({'name': a.get('name', ''), 'mbid': a.get('id'), 'score': int(a.get('score', 0)),
                    'disambiguation': a.get('disambiguation', ''), 'country': a.get('country', ''),
                    'type': a.get('type', ''), 'looks': list({loose(n) for n in names if n})})
    return out


def judge(name, cands):
    """('auto'|'review'|'nomatch', best candidate or None)."""
    # MusicBrainz's special-purpose artists ('[traditional]', '[unknown]', '[anonymous]') aren't names
    cands = [c for c in cands if not c['name'].startswith('[')]
    if not cands:
        return 'nomatch', None
    k = loose(name)
    exact = [c for c in cands if loose(c['name']) == k]
    alias = [c for c in cands if k in c['looks']]
    if exact and exact[0]['score'] >= 90:
        best = exact[0]
        # an unrelated, equally-named artist could outrank the famous one; only auto-apply
        # when the spelling change is cosmetic (casing, spacing, punctuation) — it always is
        # for an exact loose match, so the choice between same-named artists doesn't matter
        return 'auto', best
    if alias and alias[0]['score'] >= 95:
        return 'review', alias[0]
    if cands[0]['score'] >= 85:
        return 'review', cands[0]
    return 'nomatch', cands[0]


def _no_repeats(name):
    """'Alison Krauss & Union Station & Union Station' -> 'Alison Krauss & Union Station'. A member whose own
    name already covers the next one (Alison Krauss -> Alison Krauss & Union Station) used to add it again
    on every pass, growing the name until it was too long to save."""
    parts = re.split(r'(\s+&\s+)', name)
    seen, keep = set(), []
    for p in parts[::2]:
        k = loose(p)
        if k and k not in seen:
            seen.add(k)
            keep.append(p.strip())
    return ' & '.join(keep) if keep else name


class ArtistMapper:
    """Holds the raw→canonical map and works through unchecked names in the background."""

    def __init__(self, db, log):
        self.db = db  # context manager returning a sqlite connection
        self.log = log
        with db() as c:
            c.executescript('''
            CREATE TABLE IF NOT EXISTS artist_map(key TEXT PRIMARY KEY, raw TEXT, canonical TEXT, source TEXT,
                status TEXT, score INTEGER, mbid TEXT, candidates TEXT, checked REAL, songs INTEGER DEFAULT 0);
            CREATE INDEX IF NOT EXISTS am_status ON artist_map(status);
            ''')
        self.cache = {}
        self.reload()

    def reload(self):
        with self.db() as c:
            self.cache = {r['key']: r['canonical'] for r in c.execute(
                "SELECT key, canonical FROM artist_map WHERE status IN ('auto','manual') AND canonical IS NOT NULL")
                if r['canonical'] and not r['canonical'].startswith('[')}

    # ---------------------------------------------------------------- lookups used by the organizer
    def canonical(self, artist):
        """Best known spelling of a (possibly collaborative) artist string, or None if unknown."""
        out = self._canonical(artist)
        if out is None:
            # a name that only needs its repeats taken out ("A & B & B", left by an older bug)
            out = _no_repeats(artist)
            return out if out != artist else None
        out = _no_repeats(out)
        return out if out != artist else None

    def _canonical(self, artist):
        k = loose(artist)
        if k in self.cache:
            return self.cache[k]
        parts = SPLIT_FEAT.split(artist)
        if len(parts) > 1:  # "A feat. B & C"
            fixed = []
            for i, p in enumerate(parts):
                if i % 2:
                    fixed.append(p.lower() if p.lower() in ('feat.', 'ft.') else p)
                else:
                    fixed.append(self.canonical(p) or p)
            out = ' '.join(fixed)
            return out if out != artist else None
        bits = re.split(r'(\s+&\s+)', artist)
        if len(bits) > 1:
            fixed = [b if i % 2 else (self.cache.get(loose(b)) or b) for i, b in enumerate(bits)]
            out = ''.join(fixed)
            return out if out != artist else None
        return None

    # ---------------------------------------------------------------- bookkeeping
    def register(self, artists_counts):
        """artists_counts: {raw artist string: number of songs}. Adds unseen names (and duo members)."""
        rows = []
        for raw, n in artists_counts.items():
            names = {raw}
            for p in SPLIT_FEAT.split(raw)[::2]:
                names.add(p.strip())
                for b in re.split(r'\s+&\s+', p):
                    names.add(b.strip())
            for nm in names:
                if nm:
                    rows.append((loose(nm), nm, n if nm == raw else 0))
        with self.db() as c:
            # counts describe the library as it is now: names that were renamed or removed drop to 0
            # (their rows, and any manual fixes, are kept for future downloads under the old spelling)
            c.execute('UPDATE artist_map SET songs=0')
            c.executemany("INSERT OR IGNORE INTO artist_map(key, raw, status, songs) VALUES(?,?,'pending',?)", rows)
            c.executemany("UPDATE artist_map SET songs=? WHERE key=? AND ?>0", [(n, k, n) for k, _, n in rows])

    def apply_lidarr(self, lidarr_artists):
        """lidarr_artists: list of (name, mbid). Exact-ish (loose) matches are taken as canonical."""
        by_key = {loose(n): (n, m) for n, m in lidarr_artists}
        n = 0
        with self.db() as c:
            for r in c.execute("SELECT key FROM artist_map WHERE status IN ('pending','nomatch')").fetchall():
                hit = by_key.get(r['key'])
                if hit:
                    c.execute("UPDATE artist_map SET canonical=?, mbid=?, source='lidarr', status='auto', score=100, "
                              "checked=? WHERE key=?", (hit[0], hit[1], time.time(), r['key']))
                    n += 1
        if n:
            self.reload()
        return n

    def tick(self):
        """Look up one pending name on MusicBrainz. Returns True if it did any work."""
        with self.db() as c:
            r = c.execute("SELECT * FROM artist_map WHERE status='pending' ORDER BY songs DESC, key LIMIT 1").fetchone()
        if not r:
            return False
        raw = r['raw']
        # a collaboration whose members resolve on their own doesn't need its own lookup
        if SPLIT_FEAT.search(raw) or re.search(r'\s+&\s+', raw):
            cands = mb_search(raw)
            status, best = judge(raw, cands)
            if status != 'auto':
                with self.db() as c:
                    c.execute("UPDATE artist_map SET status='combo', checked=?, candidates=? WHERE key=?",
                              (time.time(), json.dumps(cands[:5]), r['key']))
                return True
        else:
            cands = mb_search(raw)
            status, best = judge(raw, cands)
        with self.db() as c:
            c.execute("UPDATE artist_map SET status=?, canonical=?, mbid=?, score=?, source='musicbrainz', "
                      "candidates=?, checked=? WHERE key=?",
                      (status, best['name'] if best and status == 'auto' else (best['name'] if best else None),
                       best['mbid'] if best else None, best['score'] if best else 0,
                       json.dumps(cands[:5]), time.time(), r['key']))
        if status == 'auto' and best and best['name'] != raw:
            self.cache[r['key']] = best['name']
            self.log('artist', raw, best['name'], 'MusicBrainz match')
        elif status == 'auto':
            self.cache[r['key']] = best['name']
        return True

    def set_manual(self, key, canonical):
        with self.db() as c:
            if canonical:
                c.execute("UPDATE artist_map SET canonical=?, status='manual', source='manual', checked=? WHERE key=?",
                          (canonical.strip(), time.time(), key))
            else:
                c.execute("UPDATE artist_map SET status='ignored', checked=? WHERE key=?", (time.time(), key))
        self.reload()

    def stats(self):
        with self.db() as c:
            return {r['status']: r['n'] for r in c.execute(
                'SELECT status, COUNT(*) n FROM artist_map WHERE songs > 0 GROUP BY status')}

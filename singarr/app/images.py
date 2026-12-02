"""Artist pictures for the library list (Deezer's public API: no key, generous limits; TheAudioDB for the
artists Deezer doesn't carry, e.g. Charlie Rich or Bobby Vee). Cached on disk."""
import json
import os
import re
import threading
import time
import urllib.parse
import urllib.request

from names import loose, main_artist

UA = 'Singarr/1.0 ( https://baylorlab.com )'
SIZE = 120            # px, square; shown at 36px (3x for sharp screens)
RETRY_DAYS = 30       # look again for artists that had no picture

_lock = threading.Lock()
_key_locks = {}
_last = [0.0]
_adb_lock = threading.Lock()
_adb_last = [0.0]
ADB = 'https://www.theaudiodb.com/api/v1/json/123/search.php?'   # free public key: ~30 look-ups a minute


def _get(url, timeout=10):
    with _lock:  # ~8 requests/second at most
        wait = 0.12 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    return urllib.request.urlopen(req, timeout=timeout).read()


def _search_adb(name):
    with _adb_lock:
        wait = 2.1 - (time.time() - _adb_last[0])
        if wait > 0:
            time.sleep(wait)
        _adb_last[0] = time.time()
    k = loose(name)
    if k in ('variousartists', 'various', 'soundtrack', 'cast'):   # a stock placeholder, not a picture of anyone
        return None
    data = json.loads(_get(ADB + urllib.parse.urlencode({'s': name})) or b'{}')
    for a in data.get('artists') or []:
        if loose(a.get('strArtist') or '') == k and a.get('strArtistThumb'):
            return a['strArtistThumb'].replace('http://', 'https://') + '/small'
    return None


def _search(name):
    return _search_deezer(name) or _search_adb(name)


def _search_deezer(name):
    data = json.loads(_get('https://api.deezer.com/search/artist?' + urllib.parse.urlencode({'q': name, 'limit': 8})))
    k = loose(name)
    hits = [a for a in data.get('data', []) if loose(a.get('name', '')) == k
            and a.get('picture_medium') and '/artist//' not in a['picture_medium']]
    if not hits:
        return None
    best = max(hits, key=lambda a: a.get('nb_fan') or 0)
    return best['picture_medium'].replace('250x250', f'{SIZE}x{SIZE}')


class ArtistImages:
    def __init__(self, db, data_dir, canonical=None):
        self.db = db
        self.dir = os.path.join(data_dir, 'artist-images')
        self.canonical = canonical or (lambda n: None)
        os.makedirs(self.dir, exist_ok=True)
        with db() as c:
            c.execute('CREATE TABLE IF NOT EXISTS artist_images(key TEXT PRIMARY KEY, name TEXT, status TEXT, '
                      'url TEXT, checked REAL)')

    def path(self, key, big=False):
        return os.path.join(self.dir, re.sub(r'[^a-z0-9]', '_', key)[:120] + ('-big' if big else '') + '.jpg')

    def get(self, name, big=False):
        """Path of the artist's picture, looking it up if needed; None if there isn't one."""
        key = loose(name)
        if not key:
            return None
        if big:  # the large one for the artist page, from the same match
            small = self.get(name)
            if not small:
                return None
            pb = self.path(key, True)
            if not os.path.exists(pb):
                with self.db() as c:
                    r = c.execute('SELECT url FROM artist_images WHERE key=?', (key,)).fetchone()
                try:
                    img = _get(r['url'].replace(f'{SIZE}x{SIZE}', '500x500').replace('/small', '/medium'))
                    with open(pb + '.tmp', 'wb') as f:
                        f.write(img)
                    os.replace(pb + '.tmp', pb)
                except Exception:
                    return small
            return pb
        p = self.path(key)
        if os.path.exists(p):
            return p
        with self.db() as c:
            r = c.execute('SELECT status, checked FROM artist_images WHERE key=?', (key,)).fetchone()
        if r and r['status'] == 'none' and time.time() - r['checked'] < RETRY_DAYS * 86400:
            return None
        lk = _key_locks.setdefault(key, threading.Lock())
        with lk:
            if os.path.exists(p):
                return p
            url = None
            try:
                tries = []
                for n in (self.canonical(name), name, main_artist(name),
                          re.split(r'\s+(?:&|and|,|x|\+)\s+', main_artist(name), maxsplit=1)[0]):
                    if n and n not in tries:
                        tries.append(n)
                for n in tries:
                    url = _search(n)
                    if url:
                        break
                if url:
                    img = _get(url)
                    tmp = p + '.tmp'
                    with open(tmp, 'wb') as f:
                        f.write(img)
                    os.replace(tmp, p)
            except Exception:
                return None  # network trouble: try again next time
            finally:
                _key_locks.pop(key, None)
            with self.db() as c:
                c.execute('INSERT OR REPLACE INTO artist_images(key, name, status, url, checked) VALUES(?,?,?,?,?)',
                          (key, name, 'ok' if url else 'none', url, time.time()))
            return p if url else None

    def forget(self, name):
        """Drop the cached picture (e.g. a wrong match) so the next look-up starts fresh."""
        key = loose(name)
        for big in (False, True):
            try:
                os.remove(self.path(key, big))
            except FileNotFoundError:
                pass
        with self.db() as c:
            c.execute('DELETE FROM artist_images WHERE key=?', (key,))


# ---------------------------------------------------------------- prefill (so pictures are there before you scroll)
FEAT = re.compile(r'\s+(?:feat\.?|ft\.?|featuring)\s+', re.I)
JOIN = re.compile(r'\s*,\s*|\s+(?:&|and|x|\+|with|vs\.?)\s+', re.I)


def _k(s):
    return re.sub(r'[^\w]+', '', re.sub(r'^the\s+', '', s.lower()), flags=re.U).replace('_', '')


def display_names(names):
    """The artist names the library shows: each artist, plus the members of collaborations
    (the same rule the app uses: split when at least one part is an artist on its own)."""
    known = {_k(n) for n in names}
    out = set()
    for n in names:
        out.add(n)
        for g in FEAT.split(n):
            bits = [b.strip() for b in JOIN.split(g) if b.strip()]
            if len(bits) > 1 and any(_k(b) in known for b in bits) and all(len(_k(b)) > 1 for b in bits):
                out.update(bits)
            else:
                out.add(g.strip())
    return sorted(out, key=str.lower)


def prefill(images, ke_db, log, stop=lambda: False):
    """Look up every artist's picture in the background (about 8 a second at most)."""
    import sqlite3
    try:
        con = sqlite3.connect(f'file:{ke_db}?mode=ro&immutable=1', uri=True)
        names = [r[0] for r in con.execute('SELECT name FROM artists')]
        con.close()
    except Exception as e:
        log('error', 'artist pictures', None, str(e))
        return 0
    todo = [n for n in display_names(names) if loose(n) and not os.path.exists(images.path(loose(n)))]
    with images.db() as c:
        recent = {r['key'] for r in c.execute("SELECT key FROM artist_images WHERE status='none' AND checked > ?",
                                              (time.time() - RETRY_DAYS * 86400,))}
    todo = [n for n in todo if loose(n) not in recent]
    found = 0
    for n in todo:
        if stop():
            break
        if images.get(n):
            found += 1
    if todo:
        log('artist', 'pictures', None, f'{found} of {len(todo)} artist pictures found')
    return found

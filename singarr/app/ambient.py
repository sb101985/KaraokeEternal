"""Background music for the player: the best-known songs in the music library, well mixed.

Popularity comes from Deezer (each artist's top tracks, ranked by plays). Nothing is copied:
songs are converted for the browser while they play.
"""
import json
import os
import random
import re
import subprocess
import time
import urllib.parse
import urllib.request

from images import _get
from names import loose

MUSIC = os.environ.get('MUSIC', '/media/Music')
AUDIO = ('.m4a', '.flac', '.mp3', '.ogg', '.opus', '.aac', '.wav')
REFRESH_DAYS = 14
VERSION = 2  # bump when matching changes

_TRACK = re.compile(r' - (?:\d{1,2}-)?\d{1,3} - (.+)$')
_YEAR = re.compile(r'\((\d{4})\)\s*$')
_EXTRA = re.compile(r'\s*[\(\[][^)\]]*(remaster|version|edit|mix|mono|stereo|live|single|deluxe|bonus|feat|explicit|clean|radio)[^)\]]*[\)\]]', re.I)


def title_key(t):
    t = _EXTRA.sub('', t)
    t = re.sub(r'\s+-\s+(\d{4} )?remaster.*$', '', t, flags=re.I)
    return loose(t)


def _init(db):
    with db() as c:
        c.execute('CREATE TABLE IF NOT EXISTS ambient_artists(folder TEXT PRIMARY KEY, deezer_id INTEGER, '
                  'fans INTEGER, checked REAL)')
        c.execute('CREATE TABLE IF NOT EXISTS track_features(path TEXT PRIMARY KEY, bpm REAL, energy REAL, upbeat REAL, '
                  'dance REAL, party REAL, happy REAL, sad REAL, relaxed REAL)')
        c.execute('CREATE TABLE IF NOT EXISTS ambient_meta(k TEXT PRIMARY KEY, v INTEGER)')
        v = c.execute("SELECT v FROM ambient_meta WHERE k='version'").fetchone()
        if (v[0] if v else 0) < VERSION:  # matching rules changed: look everyone up again
            c.execute('DROP TABLE IF EXISTS ambient_artists')
            c.execute('DROP TABLE IF EXISTS ambient_tracks')
            c.execute('CREATE TABLE ambient_artists(folder TEXT PRIMARY KEY, deezer_id INTEGER, fans INTEGER, checked REAL)')
            c.execute("INSERT OR REPLACE INTO ambient_meta VALUES ('version', ?)", (VERSION,))
        c.execute('CREATE TABLE IF NOT EXISTS ambient_tracks(id INTEGER PRIMARY KEY, folder TEXT, artist TEXT, '
                  'title TEXT, album TEXT, year INTEGER, rank INTEGER, explicit INTEGER, path TEXT UNIQUE)')
        cols = {r[1] for r in c.execute('PRAGMA table_info(ambient_tracks)')}
        for col in ('deezer_track INTEGER', 'bpm REAL', 'gain REAL'):  # tempo, for upbeat-only mixes
            if col.split()[0] not in cols:
                c.execute(f'ALTER TABLE ambient_tracks ADD COLUMN {col}')


def _local_tracks(folder):
    """{title_key: (path, title, album, year)} for one artist folder; the earliest album wins."""
    out = {}
    base = os.path.join(MUSIC, folder)
    try:
        albums = sorted(os.listdir(base))
    except OSError:
        return out
    for album in albums:
        apath = os.path.join(base, album)
        if not os.path.isdir(apath):
            continue
        m = _YEAR.search(album)
        year = int(m.group(1)) if m else None
        album_name = _YEAR.sub('', album).strip()
        for root, _, files in os.walk(apath):
            for f in files:
                stem, ext = os.path.splitext(f)
                if ext.lower() not in AUDIO:
                    continue
                m = _TRACK.search(stem)
                title = m.group(1) if m else stem
                k = title_key(title)
                if not k:
                    continue
                # the plain album version beats remixes/live/edits; then the earliest album
                rank = (1 if _EXTRA.search(title) or re.search(r'live|remix|demo|acoustic', album_name, re.I) else 0, year or 9999)
                if k not in out or rank < out[k][4]:
                    out[k] = (os.path.join(root, f), title, album_name, year, rank)
    return {k: v[:4] for k, v in out.items()}


def _deezer_artist(name):
    data = json.loads(_get('https://api.deezer.com/search/artist?' + urllib.parse.urlencode({'q': name, 'limit': 8})))
    k = loose(name)
    hits = [a for a in data.get('data', []) if loose(a.get('name', '')) == k]
    if not hits:
        return None, 0
    best = max(hits, key=lambda a: a.get('nb_fan') or 0)
    return best['id'], best.get('nb_fan') or 0


def _deezer_track(tid):
    """(bpm, gain) for a Deezer track; bpm 0 means Deezer doesn't know it."""
    d = json.loads(_get(f'https://api.deezer.com/track/{tid}'))
    return float(d.get('bpm') or 0), float(d.get('gain') or 0)


def fill_tempo(db, log, state):
    """Look up the tempo of songs found before tempo was kept (one request per song)."""
    with db() as c:
        todo = [dict(r) for r in c.execute(
            'SELECT a.folder, a.deezer_id FROM ambient_artists a WHERE a.deezer_id IS NOT NULL AND EXISTS '
            '(SELECT 1 FROM ambient_tracks t WHERE t.folder = a.folder AND t.bpm IS NULL)')]
    if not todo:
        return 0
    state.update(building=True, done=0, total=len(todo), phase='tempo')
    n = 0
    for i, a in enumerate(todo):
        state['done'] = i
        try:
            with db() as c:
                mine = {title_key(r['title']): r['id'] for r in c.execute(
                    'SELECT id, title FROM ambient_tracks WHERE folder=? AND bpm IS NULL', (a['folder'],))}
            for t in _deezer_top(a['deezer_id']):
                k = title_key(t.get('title_short') or t.get('title') or '')
                if k in mine:
                    bpm, gain = _deezer_track(t['id'])
                    with db() as c:
                        c.execute('UPDATE ambient_tracks SET deezer_track=?, bpm=?, gain=? WHERE id=?',
                                  (t['id'], bpm, gain, mine.pop(k)))
                    n += 1
            with db() as c:  # songs no longer in the artist's top list
                c.executemany('UPDATE ambient_tracks SET bpm=0 WHERE id=?', [(v,) for v in mine.values()])
        except Exception as e:
            log('error', f'background music tempo: {a["folder"]}', None, str(e)[:200])
            time.sleep(2)
    state.update(building=False, done=len(todo), phase='')
    log('ambient', 'background music', None, f'looked up the tempo of {n} songs')
    return n


def _deezer_top(aid, limit=15):
    data = json.loads(_get(f'https://api.deezer.com/artist/{aid}/top?limit={limit}'))
    return data.get('data', [])


def _newest(folder):
    """Latest change to an artist folder or any album folder directly inside it."""
    p = os.path.join(MUSIC, folder)
    try:
        t = os.stat(p).st_mtime
        for d in os.scandir(p):
            if d.is_dir():
                t = max(t, d.stat().st_mtime)
        return t
    except OSError:
        return 0


def build(db, log, state):
    """Look up every artist (re-checking after REFRESH_DAYS) and rebuild the track list."""
    _init(db)
    try:
        folders = sorted(f for f in os.listdir(MUSIC) if os.path.isdir(os.path.join(MUSIC, f)))
    except OSError as e:
        log('error', 'background music', None, f'music library not found: {e}')
        return
    state.update(building=True, done=0, total=len(folders))
    stale = time.time() - REFRESH_DAYS * 86400
    with db() as c:
        checked = {r['folder']: r['checked'] for r in c.execute('SELECT folder, checked FROM ambient_artists')}
    added = 0
    for i, folder in enumerate(folders):
        state['done'] = i
        # an artist checked recently is skipped unless music was added since (a new album folder,
        # or new files in one), so new songs by known artists are considered the next day, not in 2 weeks
        if checked.get(folder, 0) > stale and _newest(folder) <= checked[folder]:
            continue
        try:
            aid, fans = _deezer_artist(folder)
            rows = []
            if aid:
                local = _local_tracks(folder)
                seen = set()
                for t in _deezer_top(aid):
                    k = title_key(t.get('title_short') or t.get('title') or '')
                    if k in local and k not in seen:
                        seen.add(k)
                        p, title, album, year = local[k]
                        try:
                            bpm, gain = _deezer_track(t['id'])
                        except Exception:
                            bpm, gain = None, None
                        rows.append((folder, folder, title, album, year, int(t.get('rank') or 0),
                                     int(bool(t.get('explicit_lyrics'))), p, t.get('id'), bpm, gain))
            with db() as c:
                c.execute('DELETE FROM ambient_tracks WHERE folder=?', (folder,))
                c.executemany('INSERT OR REPLACE INTO ambient_tracks(folder, artist, title, album, year, rank, explicit, '
                              'path, deezer_track, bpm, gain) VALUES (?,?,?,?,?,?,?,?,?,?,?)', rows)
                c.execute('INSERT OR REPLACE INTO ambient_artists VALUES (?,?,?,?)', (folder, aid, fans, time.time()))
            added += len(rows)
        except Exception as e:  # one bad artist shouldn't stop the rest
            log('error', f'background music: {folder}', None, str(e)[:200])
            time.sleep(2)
    state.update(building=False, done=len(folders), built=time.time())
    log('ambient', 'background music', None, f'checked {len(folders)} artists, {added} songs matched')
    return fill_tempo(db, log, state) or added  # something changed: the Plex mixes need rewriting


MIN_FANS = 150000  # artists most people would know
_NOT_ORIGINAL = re.compile(r'\b(live|remix|demo|acoustic|instrumental|karaoke|commentary|interview|rehearsal)\b', re.I)
_HOLIDAY = re.compile(r'christmas|xmas|santa|jingle|sleigh|mistletoe|rudolph|reindeer|noel|silent night|holly|snowman|let it snow|feliz navidad|winter wonderland|happy holiday|new year', re.I)


def holiday_season(now=None):
    t = time.localtime(now)
    return (t.tm_mon == 11 and t.tm_mday >= 20) or t.tm_mon == 12


DECADES = [  # (id, label, from, to)
    ('decade:1900', 'The 70s and earlier', 1900, 1979),
    ('decade:1980', 'The 80s', 1980, 1989),
    ('decade:1990', 'The 90s', 1990, 1999),
    ('decade:2000', 'The 2000s', 2000, 2009),
    ('decade:2010', 'The 2010s and today', 2010, 2100),
]




def sync_features(db, url, log):
    """Tempo/energy/mood for every song, from the Job Runner's Music Analysis (AI VM). Returns rows changed.
    Only songs whose scores changed are written, a batch at a time: the database is shared with the
    player's background music and guest requests, and rewriting all ~150,000 rows in one go (one commit
    per row) used to lock them out for minutes."""
    if not url:
        return 0
    try:
        req = urllib.request.Request(url.rstrip('/') + '/api/music/tracks')
        with urllib.request.urlopen(req, timeout=120) as f:
            rows = json.load(f).get('tracks', [])
    except Exception as e:
        log('error', 'music analysis', None, f'Job Runner not reachable: {str(e)[:150]}')
        return 0
    cols = ('bpm', 'energy', 'upbeat', 'dance', 'party', 'happy', 'sad', 'relaxed')
    new = {MUSIC.rstrip('/') + '/' + r['rel']: tuple(r.get(k) for k in cols) for r in rows if r.get('rel')}
    with db() as c:
        c.execute('CREATE TABLE IF NOT EXISTS track_features(path TEXT PRIMARY KEY, bpm REAL, energy REAL, upbeat REAL, '
                  'dance REAL, party REAL, happy REAL, sad REAL, relaxed REAL)')
        old = {r[0]: tuple(r[1:]) for r in c.execute('SELECT path, ' + ', '.join(cols) + ' FROM track_features')}
    changed = [(p, *v) for p, v in new.items() if old.get(p) != v]
    added = sum(1 for p in new if p not in old)
    for i in range(0, len(changed), 1000):
        with db() as c:
            c.execute('BEGIN')
            try:
                c.executemany('INSERT OR REPLACE INTO track_features VALUES (?,?,?,?,?,?,?,?,?)', changed[i:i + 1000])
                c.execute('COMMIT')
            except Exception:
                c.execute('ROLLBACK')
                raise
        time.sleep(0.05)  # let waiting requests in between batches
    if changed:
        log('ambient', 'music analysis', None, f'{len(new):,} songs analysed (+{added:,} new, {len(changed) - added:,} rescored)')
    return len(changed)


def playlist(db, size=300, per_artist=2, min_rank=550000, clean=False, years=None, min_upbeat=0):
    """The best-known songs, at most `per_artist` each, shuffled so artists and decades mix.
    min_upbeat (0-100): Music Analysis's upbeat score a song needs (tempo, danceability and mood together).
    Songs it hasn't reached yet fall back to Deezer's tempo (100+ BPM) until they're analysed."""
    _init(db)
    where, args = '', [min_rank, MIN_FANS]
    if years:
        where = 'AND t.year BETWEEN ? AND ? '
        args += list(years)
    if min_upbeat:
        where += ('AND ((f.upbeat IS NOT NULL AND f.upbeat >= ?) OR '
                  '(f.upbeat IS NULL AND (t.bpm IS NULL OR t.bpm >= 100))) ')
        args += [min_upbeat / 100]
    with db() as c:
        rows = [dict(r) for r in c.execute(
            'SELECT t.id, t.artist, t.title, t.album, t.year, t.rank, t.explicit, t.path, '
            'COALESCE(f.bpm, NULLIF(t.bpm, 0)) AS bpm, f.upbeat, f.energy, (f.upbeat IS NOT NULL) AS analysed '
            'FROM ambient_tracks t JOIN ambient_artists a ON a.folder = t.folder LEFT JOIN track_features f ON f.path = t.path '
            'WHERE t.rank >= ? AND a.fans >= ? ' + where
            + ('AND t.explicit = 0 ' if clean else '') + 'ORDER BY t.rank DESC', args)]
    picked, per = [], {}
    season = holiday_season()
    for r in rows:
        if _NOT_ORIGINAL.search(r['title']) or re.search(r'\b(live|unplugged)\b', r['album'] or '', re.I):
            continue  # live cuts and remixes sound out of place
        if not season and _HOLIDAY.search(r['title']):
            continue  # holiday songs only from late November through December
        if per.get(r['artist'], 0) >= per_artist:
            continue
        per[r['artist']] = per.get(r['artist'], 0) + 1
        picked.append(r)
        if len(picked) >= size:
            break
    return mix(picked)


def mix(tracks, gap=12, seed=None):
    """Shuffle, keeping the same artist at least `gap` songs apart and avoiding runs of one decade."""
    rnd = random.Random(seed)
    pool = tracks[:]
    rnd.shuffle(pool)
    out = []
    while pool:
        recent = {t['artist'] for t in out[-gap:]}
        last_dec = [(t['year'] or 0) // 10 for t in out[-2:]]
        pick = None
        for j, t in enumerate(pool):
            if t['artist'] in recent:
                continue
            if len(last_dec) == 2 and last_dec[0] == last_dec[1] == (t['year'] or 0) // 10 and t['year']:
                continue
            pick = j
            break
        if pick is None:
            pick = next((j for j, t in enumerate(pool) if t['artist'] not in recent), 0)
        out.append(pool.pop(pick))
    return out


def track_path(db, tid):
    with db() as c:
        r = c.execute('SELECT path FROM ambient_tracks WHERE id=?', (tid,)).fetchone()
    return r['path'] if r and os.path.isfile(r['path']) else None


def stream(path):
    """Convert to MP3 on the fly (no copy is kept)."""
    proc = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', path, '-vn', '-map', '0:a:0', '-c:a', 'libmp3lame',
                             '-b:a', '192k', '-f', 'mp3', 'pipe:1'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    try:
        while True:
            chunk = proc.stdout.read(64 * 1024)
            if not chunk:
                break
            yield chunk
    finally:
        proc.kill()
        proc.wait()

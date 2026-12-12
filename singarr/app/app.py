"""Singarr — requests, gradual fill and library upkeep for Karaoke Eternal."""
import datetime
import json
import os
import re
import sqlite3
import sys
import threading
import random
import time
import traceback
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from contextlib import contextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

import organizer as org
import youtube as yt
import artists as am
import images as ai
import ambient
import plexlists
import names
import soundchoice
from names import build_name, folder_name, song_key, clean_part

DATA = os.environ.get('DATA', '/data')
KE_URL = os.environ.get('KE_URL', 'http://192.168.1.223:8094')
KE_DB = os.environ.get('KE_DB', '/ke/database.sqlite3')
KE_PATH_ID = int(os.environ.get('KE_PATH_ID', '2'))
LIDARR_URL = os.environ.get('LIDARR_URL', 'http://192.168.1.223:8686')
LIDARR_CONFIG = os.environ.get('LIDARR_CONFIG', '/lidarr/config.xml')
STATIC = os.path.join(os.path.dirname(__file__), 'static')

DEFAULTS = {
    'trusted': yt.DEFAULT_TRUSTED,
    'requests_enabled': True,
    'fill_enabled': True,
    'lidarr_enabled': True,
    'fill_minutes': 4,          # one wanted search every N minutes
    'daily_cap': 150,           # fill downloads per day, spaced evenly (guest requests don't count)
    'per_artist': 3,            # songs per Lidarr artist per rotation
    'auto_organize': False,     # turned on after the first full cleanup
    'organize_minutes': 30,
    'holding_days': 30,
    'request_rate_per_hour': 12,
    'artist_fix': True,         # standardize artist names (Lidarr, then MusicBrainz)
    'other_channels': True,     # use clear karaoke matches from channels outside the trusted list
    'replace_sc': True,         # swap Sound Choice CD+G tracks for trusted-channel videos (they stay until one is found)
    'ambient_size': 300,        # background music: songs in the mix
    'ambient_per_artist': 2,    # ...at most this many from one artist
    'ambient_min_rank': 550000, # ...Deezer popularity (0-1,000,000) a song needs
    'ambient_clean': False,     # ...leave out explicit songs
    'ambient_min_upbeat': 50,   # ...Music Analysis upbeat score (0-100) a song needs (0 = any song)
    'ambient_refresh_day': 0,   # ...full refresh of every artist weekly on this day (0 = Monday … 6 = Sunday, -1 = off)
    'plex_url': 'http://192.168.1.223:32400',  # Plex playlists as background music
    'plex_token': '',
    'jobrunner_url': 'http://192.168.1.29:8899',  # Music Analysis (tempo/energy/mood) on the AI VM
}
SOURCE_RANK = {'request-review': 0, 'no-lyrics': 1, 'manual': 2, 'lidarr': 3, 'sound-choice': 4}
SC = 'sound-choice'  # wanted source for Sound Choice replacements

os.makedirs(DATA, exist_ok=True)
if os.path.exists(os.path.join(DATA, 'karaokarr.db')) and not os.path.exists(os.path.join(DATA, 'singarr.db')):
    for ext in ('', '-wal', '-shm'):  # renamed from Karaokarr; keep the WAL with its database
        if os.path.exists(os.path.join(DATA, 'karaokarr.db' + ext)):
            os.rename(os.path.join(DATA, 'karaokarr.db' + ext), os.path.join(DATA, 'singarr.db' + ext))
_db = sqlite3.connect(os.path.join(DATA, 'singarr.db'), check_same_thread=False, isolation_level=None)
_db.row_factory = sqlite3.Row
_db.execute('PRAGMA journal_mode=WAL')
_lock = threading.RLock()


@contextmanager
def db():
    with _lock:
        yield _db


with db() as c:
    c.executescript('''
    CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, artist TEXT, title TEXT, requester TEXT, ip TEXT,
        created REAL, updated REAL, status TEXT, detail TEXT, video TEXT, file TEXT, candidates TEXT);
    CREATE TABLE IF NOT EXISTS wanted(id INTEGER PRIMARY KEY, kind TEXT, artist TEXT, title TEXT, source TEXT,
        added REAL, last_searched REAL, attempts INTEGER DEFAULT 0, status TEXT DEFAULT 'wanted', detail TEXT,
        ref TEXT, ext_id TEXT, found INTEGER DEFAULT 0, UNIQUE(kind, artist, title, source));
    CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, ts REAL, op TEXT, src TEXT, dst TEXT, info TEXT);
    CREATE TABLE IF NOT EXISTS downloads(id INTEGER PRIMARY KEY, ts REAL, video TEXT, file TEXT, origin TEXT);
    CREATE TABLE IF NOT EXISTS skip_videos(video TEXT PRIMARY KEY, ts REAL, why TEXT);
    CREATE INDEX IF NOT EXISTS ev_ts ON events(ts);
    CREATE INDEX IF NOT EXISTS w_pick ON wanted(status, last_searched);
    CREATE TABLE IF NOT EXISTS sc_check(path TEXT PRIMARY KEY, size INTEGER, mtime REAL, sc INTEGER);
    ''')

    # 'a different version' requests (the song is already in the library)
    if 'other' not in [r[1] for r in c.execute('PRAGMA table_info(requests)')]:
        c.execute('ALTER TABLE requests ADD COLUMN other INTEGER DEFAULT 0')

    # one-time repair: disc codes ('VSPH04-706 - Artist - Title') were read as the artist
    for r in c.execute("SELECT id, artist, title FROM wanted WHERE kind='song'").fetchall():
        if re.fullmatch(r'[A-Z]{2,6}\s?\d{1,5}[A-Z]?(?:[-_.]\d{1,3})?', r['artist'] or '') and ' - ' in (r['title'] or ''):
            parsed = names.parse_stem(r['title'])
            a2, t2 = (parsed[0], parsed[1]) if parsed else r['title'].split(' - ', 1)
            try:
                c.execute("UPDATE wanted SET artist=?, title=?, status='wanted', attempts=0, last_searched=NULL, detail=NULL "
                          "WHERE id=?", (a2.strip(), t2.strip(), r['id']))
            except sqlite3.IntegrityError:
                c.execute('DELETE FROM wanted WHERE id=?', (r['id'],))


def setting(k):
    with db() as c:
        r = c.execute('SELECT v FROM settings WHERE k=?', (k,)).fetchone()
    return json.loads(r['v']) if r else DEFAULTS.get(k)


def set_setting(k, v):
    with db() as c:
        c.execute('INSERT OR REPLACE INTO settings VALUES(?,?)', (k, json.dumps(v)))


# the old Tempo setting (BPM) became an upbeat score from Music Analysis; "any tempo" stays "any song"
with db() as c:
    _old = c.execute("SELECT v FROM settings WHERE k='ambient_min_bpm'").fetchone()
    if _old is not None:
        if json.loads(_old['v']) == 0 and not c.execute("SELECT 1 FROM settings WHERE k='ambient_min_upbeat'").fetchone():
            c.execute("INSERT INTO settings VALUES('ambient_min_upbeat', '0')")
        c.execute("DELETE FROM settings WHERE k='ambient_min_bpm'")


def log(op, src, dst=None, info=''):
    with db() as c:
        c.execute('INSERT INTO events(ts,op,src,dst,info) VALUES(?,?,?,?,?)', (time.time(), op, src, dst, info))
    print(f"[{op}] {src} -> {dst or ''} {info}", flush=True)


MAPPER = None  # set after db helpers exist
IMAGES = None

STATE = {'index': {}, 'songs': 0, 'artists': 0, 'last_organize': None, 'last_organize_result': None,
         'busy': '', 'scan_due': 0, 'last_lidarr': 0, 'preview': None, 'ytdlp': '', 'last_error': '',
         'unparsed': 0, 'organizing': False, 'sc': {}, 'yt_block': {'until': 0, 'since': 0, 'count': 0, 'msg': ''}}


# ---------------------------------------------------------------- YouTube bot checks
def yt_blocked():
    return time.time() < STATE['yt_block']['until']


def on_botcheck(e):
    """YouTube wants a sign-in: stop asking for a while instead of burning through the wanted list.
    Waits 30 minutes, doubling on each refusal in a row up to 12 hours."""
    b, now = STATE['yt_block'], time.time()
    b['count'] += 1
    b['since'] = b['since'] or now
    b['msg'] = str(e)[:300]
    wait = min(12 * 3600, 1800 * 2 ** (b['count'] - 1))
    b['until'] = now + wait
    STATE['busy'] = ''
    STATE['progress'] = None
    what = 'refused the download (HTTP 403)' if '403' in b['msg'] else 'asked Singarr to sign in (bot check)'
    log('youtube', 'YouTube', None, f'YouTube {what}, {b["count"]} in a row — '
        f'pausing downloads for {round(wait / 60)} minutes' + ('' if yt.signed_in() else
        '. Add a YouTube sign-in under Settings to stop this.'))


def skipped_videos():
    with db() as c:
        return {r[0] for r in c.execute('SELECT video FROM skip_videos')}


def skip_video(vid, what, why='age-restricted'):
    """A video YouTube won't hand over (age-restricted): never pick it again. Downloads carry on."""
    with db() as c:
        c.execute('INSERT OR REPLACE INTO skip_videos VALUES(?,?,?)', (vid, time.time(), why))
    log('skip', what, None, f'YouTube video {vid} is {why} — skipped, downloads carry on')


def yt_ok():
    b = STATE['yt_block']
    if b['count'] or b['until']:
        log('youtube', 'YouTube', None, 'YouTube is answering again — downloads resumed')
    STATE['yt_block'] = {'until': 0, 'since': 0, 'count': 0, 'msg': ''}


def yt_status():
    b = STATE['yt_block']
    try:
        st = os.stat(yt.COOKIES)
        cookies = {'present': True, 'updated': st.st_mtime, 'signed_in': yt.signed_in()}
    except OSError:
        cookies = {'present': False, 'updated': None, 'signed_in': False}
    with db() as c:
        last = c.execute('SELECT MAX(ts) FROM downloads').fetchone()[0]
    return {'blocked': yt_blocked(), 'blocked_until': b['until'] or None, 'blocked_since': b['since'] or None,
            'block_count': b['count'], 'block_msg': b['msg'], 'cookies': cookies, 'pot_helper': bool(yt.POT_URL), 'proxy': bool(yt.YT_PROXY),
            'last_download': last}


# ---------------------------------------------------------------- Karaoke Eternal
def ke_token():
    import jwt
    con = sqlite3.connect(f'file:{KE_DB}?mode=ro&immutable=1', uri=True)
    key = json.loads(con.execute("SELECT data FROM prefs WHERE key='jwtKey'").fetchone()[0])
    uid, uname = con.execute("SELECT u.userId, u.username FROM users u JOIN roles r ON r.roleId=u.roleId "
                             "WHERE r.name='admin' ORDER BY (u.username='root') DESC LIMIT 1").fetchone()
    con.close()
    now = int(time.time())
    return jwt.encode({'isAdmin': True, 'isGuest': False, 'name': 'Singarr', 'roomId': None,
                       'userId': uid, 'username': uname, 'iat': now, 'exp': now + 600}, key, algorithm='HS256')


def ke_scan():
    try:
        req = urllib.request.Request(f'{KE_URL}/api/prefs/path/{KE_PATH_ID}/scan', method='POST', data=b'{}',
                                     headers={'Cookie': 'keToken=' + ke_token(), 'Content-Type': 'application/json'})
        urllib.request.urlopen(req, timeout=30).read()
        log('ke-scan', 'Karaoke Eternal', None, 'rescan requested')
    except Exception as e:
        log('error', 'Karaoke Eternal scan', None, str(e))


def ke_add_file(path):
    """Have Karaoke Eternal add one new file right away (no full scan); False if that didn't work."""
    try:
        body = json.dumps({'relPath': os.path.relpath(path, org.LIB)}).encode()
        req = urllib.request.Request(f'{KE_URL}/api/prefs/path/{KE_PATH_ID}/scan-file', method='POST', data=body,
                                     headers={'Cookie': 'keToken=' + ke_token(), 'Content-Type': 'application/json'})
        urllib.request.urlopen(req, timeout=120).read()
        log('ke-scan', 'Karaoke Eternal', path, 'added to the library')
        return True
    except Exception as e:
        log('error', 'Karaoke Eternal add', path, str(e))
        return False


def want_scan():
    STATE['scan_due'] = STATE['scan_due'] or time.time() + 45


# ---------------------------------------------------------------- library
def refresh_index(units=None):
    if units is None:
        units, _ = org.scan()
    STATE['index'] = org.library_index(units)
    STATE['index_alt'] = org.library_index(units, cleaned=True)
    STATE['songs'] = len(STATE['index'])
    STATE['artists'] = len({k.split('|')[0] for k in STATE['index']})
    STATE['unparsed'] = sum(1 for u in units if u.kind in ('video', 'cdg', 'zip') and not u.parsed)


def have(artist, title):
    k = song_key(artist, title)
    return STATE['index'].get(k) or STATE.get('index_alt', {}).get(k)


def on_hold(u, info, held):
    if not info.startswith(('nolyrics', 'orphan')) or not u.parsed:
        return
    a, t, _ = u.parsed
    with db() as c:
        c.execute('INSERT OR IGNORE INTO wanted(kind,artist,title,source,added,ref) VALUES(?,?,?,?,?,?)',
                  ('song', a, t, 'no-lyrics', time.time(), json.dumps(list(held.values()))))


def register_artists(units):
    counts = {}
    for u in units:
        if u.kind in ('video', 'cdg', 'zip') and u.parsed:
            counts[u.parsed[0]] = counts.get(u.parsed[0], 0) + 1
    MAPPER.register(counts)


def organize(dry=False):
    STATE['busy'] = 'Scanning library'
    units, junk = org.scan()
    register_artists(units)
    acts = org.plan(units, junk, MAPPER.canonical if setting('artist_fix') else None)
    summ = org.summarize(acts)
    if dry:
        sample = []
        for op, x, dest, info in acts:
            if op == 'rename' and len([s for s in sample if s['op'] == 'rename']) < 40:
                sample.append({'op': op, 'from': os.path.relpath(x.main, org.LIB),
                               'to': os.path.relpath(os.path.join(dest[0], dest[1] + os.path.splitext(x.main)[1]), org.LIB)})
            elif op == 'hold' and len([s for s in sample if s['op'] == op and s['info'][:5] == info[:5]]) < 15:
                sample.append({'op': op, 'from': os.path.relpath(x.main, org.LIB), 'info': info})
        STATE['preview'] = {'ts': time.time(), 'summary': summ, 'sample': sample}
        refresh_index(units)
        STATE['busy'] = ''
        return STATE['preview']
    STATE['busy'] = f'Organizing ({sum(summ.values())} changes)'
    STATE['organizing'] = True
    os.makedirs(os.path.join(DATA, 'organize-logs'), exist_ok=True)
    lf = open(os.path.join(DATA, 'organize-logs', time.strftime('%Y%m%d-%H%M%S') + '.tsv'), 'a')

    def _log(op, s, d, i):
        lf.write(f"{op}\t{s}\t{d or ''}\t{i}\n")
        if op in ('error', 'hold', 'move') or len(acts) < 400:
            log(op, s, d, i)
    try:
        res = org.execute(acts, _log, on_hold=on_hold)
        org.purge_holding(setting('holding_days'), log)
    finally:
        lf.close()
        STATE['organizing'] = False
    STATE['last_organize'] = time.time()
    STATE['last_organize_result'] = dict(res)
    if sum(res.values()):
        log('organize', 'library', None, json.dumps(dict(res)))
        want_scan()
    refresh_index()
    STATE['busy'] = ''
    return dict(res)


# ---------------------------------------------------------------- downloads
def downloads_today():
    t = time.localtime()
    start = time.mktime((t.tm_year, t.tm_mon, t.tm_mday, 0, 0, 0, 0, 0, -1))
    with db() as c:
        return c.execute("SELECT COUNT(*) FROM downloads WHERE ts>=? AND origin!='request'", (start,)).fetchone()[0]


def last_fill_download():
    with db() as c:
        return c.execute("SELECT MAX(ts) FROM downloads WHERE origin!='request'").fetchone()[0] or 0


def fill_gap():
    """Seconds between fill downloads: the daily cap spaced evenly over the day, give or take a little
    so the timing doesn't look machine-regular. Re-rolled after each download."""
    cap = max(1, setting('daily_cap'))
    if not STATE.get('fill_gap') or STATE.get('fill_gap_cap') != cap:
        STATE['fill_gap'], STATE['fill_gap_cap'] = 86400 / cap * random.uniform(0.8, 1.25), cap
    return STATE['fill_gap']


def fill_allowance():
    """How many fill downloads may have happened by now today. One at a time, each at least one gap
    after the last — nothing saved up while paused or blocked, so it never catches up in a burst."""
    today, cap = downloads_today(), setting('daily_cap')
    if today >= cap:
        return cap
    return today + (1 if time.time() - last_fill_download() >= fill_gap() else 0)


def lib_dest(artist, title, brand):
    fn = folder_name(artist)
    try:
        for d in os.listdir(org.LIB):
            if org.loose(d) == org.loose(fn):
                fn = d
                break
    except OSError:
        pass
    return os.path.join(org.LIB, fn, build_name(artist, title, brand))


def fetch(entry, artist, title, origin):
    """Download a chosen video into the library. Returns path."""
    p = yt.parse_video_title(entry['title'], entry['channel'], artist)
    if p and yt._cov(title, p[1]) >= 0.8 and yt._cov(artist, p[0]) >= 0.5:
        artist, title = p  # the channel's spelling is usually cleaner than what was typed
    brand = entry.get('brand') or yt.trusted_brand(entry['channel'], setting('trusted'))[1] or 'Karaoke'
    STATE['busy'] = f'Downloading {artist} - {title}'
    STATE['progress'] = {'phase': 'downloading', 'title': f'{artist} - {title}', 'channel': entry.get('channel', ''),
                         'pct': 0, 'speed': 0, 'eta': None, 'started': time.time()}

    def on_progress(d):
        p = STATE.get('progress') or {}
        if d.get('status') == 'downloading':
            total = d.get('total_bytes') or d.get('total_bytes_estimate') or 0
            # video and audio come down separately; show each part's progress
            p.update(pct=round(100 * d.get('downloaded_bytes', 0) / total, 1) if total else p.get('pct', 0),
                     speed=d.get('speed') or 0, eta=d.get('eta'), part=os.path.basename(d.get('filename', ''))[-12:])
        elif d.get('status') == 'converting':
            p.update(phase='converting', pct=100, speed=0, eta=None)
        STATE['progress'] = p
    try:
        path = yt.download(entry['id'], lib_dest(artist, title, brand), log, on_progress)
    finally:
        STATE['progress'] = None
    yt_ok()
    with db() as c:
        c.execute('INSERT INTO downloads(ts,video,file,origin) VALUES(?,?,?,?)', (time.time(), entry['id'], path, origin))
    if origin != 'request':
        STATE['fill_gap'] = None  # new spacing before the next fill download
    STATE['index'][song_key(artist, title)] = f'{artist} - {title}'
    STATE['songs'] = len(STATE['index'])
    log('download', entry['id'], path, f'{origin}: {entry["channel"]} — {entry["title"]}')
    # show it in the library now; the regular scan a little later tidies up anything else
    ke_add_file(path)
    want_scan()
    STATE['busy'] = ''
    return path


def _set_aside(artist, title):
    """Move the library's current copy of a song to holding/replaced. Returns [(old path, held path)]."""
    key, moved = song_key(artist, title), []
    folder = os.path.dirname(lib_dest(artist, title, 'Karaoke'))
    try:
        files = sorted(os.listdir(folder))
    except OSError:
        return moved
    for f in files:
        parsed = names.parse_stem(os.path.splitext(f)[0])
        if parsed and song_key(parsed[0], parsed[1]) == key:
            src = os.path.join(folder, f)
            moved.append((src, org._mv(src, os.path.join(org.HOLD, 'replaced', f))))
            log('hold', src, moved[-1][1], 'replaced by a different version')
    return moved


def upd_req(rid, **kw):
    kw['updated'] = time.time()
    with db() as c:
        c.execute(f"UPDATE requests SET {','.join(k + '=?' for k in kw)} WHERE id=?", (*kw.values(), rid))


def _deezer_order(artist, title):
    """'as given', 'swapped' or None, from Deezer's top results for the two together."""
    data = json.loads(ai._get('https://api.deezer.com/search?' + urllib.parse.urlencode({'q': f'{artist} {title}', 'limit': 5})))
    la, lt = names.loose(artist), names.loose(title)
    for x in (data.get('data') or [])[:5]:
        xa, xt = names.loose((x.get('artist') or {}).get('name') or ''), names.loose(x.get('title') or '')
        if xa == la and xt.startswith(lt):
            return 'as given'
        if xa == lt and xt.startswith(la):
            return 'swapped'
    return None


def _known_artist(name):
    with db() as c:
        r = c.execute('SELECT songs FROM artist_map WHERE key=?', (names.loose(name),)).fetchone()
    return bool(r and r['songs'])


def _rotation_order_ok(artist, title, entry):
    """Searching '<artist> karaoke' also finds songs *named* like the artist ('Haim - The Wire' for the band
    Wire, 'Bon Jovi - Wanted Dead or Alive' for Dead or Alive), which then got saved with artist and title
    swapped. Keep a find only when the video's own order agrees, or Deezer confirms it's this artist's song."""
    p = yt.parse_video_title(entry['title'], entry.get('channel') or '')
    if p and names.loose(p[0]) == names.loose(artist) and names.loose(p[1]) == names.loose(title):
        return True
    try:
        return _deezer_order(artist, title) == 'as given'
    except Exception:
        return False  # can't tell: skip it, the rotation comes back to this artist later


def fix_order(artist, title):
    """Requests often come in with the song and artist the wrong way round ('More Human Than Human' by
    'White Zombie'). Swap them when only the swapped order is a real song (Deezer), or when only the
    title is an artist we already have."""
    if not artist or not title:
        return artist, title
    try:
        order = _deezer_order(artist, title)
        if order == 'as given':
            return artist, title
        if order == 'swapped':
            return title, artist
    except Exception:
        pass
    if _known_artist(title) and not _known_artist(artist):
        return title, artist
    return artist, title


def process_request(r):
    rid, a, t = r['id'], r['artist'], r['title']
    if not r['other']:
        fa, ft = fix_order(a, t)
        if (fa, ft) != (a, t):
            log('request', f'{a} - {t}', None, f'artist and title swapped: {fa} - {ft}')
            a, t = fa, ft
            upd_req(rid, artist=a, title=t)
    if r['other']:  # a different version of a song we have: always offer the choice
        upd_req(rid, status='searching', detail='Searching YouTube for other versions')
        STATE['busy'] = f'Searching for {a} - {t}'
        try:
            _, cands = yt.find_song(a, t, setting('trusted'), setting('other_channels'))
            with db() as c:
                had = {x['video'] for x in c.execute('SELECT video FROM downloads')}
            cands = [x for x in cands if x['id'] not in had]
            if cands:
                upd_req(rid, status='review', candidates=json.dumps(cands),
                        detail='A different version was asked for — pick one to replace the current one')
            else:
                upd_req(rid, status='notfound', detail='No other karaoke versions found on YouTube')
        finally:
            STATE['busy'] = ''
        return
    h = have(a, t)
    if h:
        return upd_req(rid, status='exists', detail=f'Already in the library as “{h}”')
    upd_req(rid, status='searching', detail='Searching YouTube')
    STATE['busy'] = f'Searching for {a} - {t}'
    best, cands = yt.find_song(a, t, setting('trusted'), setting('other_channels'))
    if best:
        upd_req(rid, status='downloading', detail=f'{best["channel"]}: {best["title"]}', video=best['id'])
        path = fetch(best, a, t, 'request')
        upd_req(rid, status='done', file=os.path.relpath(path, org.LIB), detail=f'Added from {best["channel"]}')
    elif cands:
        upd_req(rid, status='review', candidates=json.dumps(cands),
                detail='No confident match — waiting for Stephen to pick a version')
    else:
        upd_req(rid, status='notfound', detail='No karaoke version found on YouTube')
    STATE['busy'] = ''


def pick_wanted():
    """Next wanted entry. Sound Choice replacements take every other turn, so new songs keep coming too."""
    sc_on = bool(setting('replace_sc'))
    order = [True, False] if (sc_on and STATE.get('sc_turn')) else [False, True] if sc_on else [False]
    with db() as c:
        for want_sc in order:
            rows = c.execute("SELECT * FROM wanted WHERE status IN ('wanted','notfound') AND (kind='song' OR ?) "
                             "AND (source=?) = ? "
                             "ORDER BY (last_searched IS NOT NULL), last_searched, "
                             "CASE source WHEN 'no-lyrics' THEN 1 WHEN 'manual' THEN 2 ELSE 3 END, added DESC LIMIT 1",
                             (1 if setting('lidarr_enabled') else 0, SC, want_sc)).fetchall()
            if rows:
                return rows[0]
    return None


def _peek_wanted():
    w = pick_wanted()
    if not w:
        return None
    return f"{w['artist']} - {w['title']}" if w['kind'] == 'song' else f"{w['artist']} (any songs)"


def fill_tick(wid=None):
    w = None
    if wid:
        with db() as c:
            w = c.execute('SELECT * FROM wanted WHERE id=?', (wid,)).fetchone()
    w = w or pick_wanted()
    if not w:
        return False
    STATE['sc_turn'] = w['source'] != SC  # the other kind goes next
    with db() as c:
        c.execute('UPDATE wanted SET last_searched=?, attempts=attempts+1 WHERE id=?', (time.time(), w['id']))
    trusted = setting('trusted')
    try:
        return _fill_tick(w, trusted)
    except yt.BotCheck as e:
        with db() as c:  # YouTube's refusal, not the song's: put it back where it was in line
            c.execute('UPDATE wanted SET last_searched=?, attempts=MAX(attempts-1,0) WHERE id=?',
                      (w['last_searched'], w['id']))
        on_botcheck(e)
        return True


def _fill_tick(w, trusted):
    STATE['progress'] = {'phase': 'searching', 'title': f"{w['artist']} - {w['title']}" if w['kind'] == 'song'
                         else f"{w['artist']} (any songs)", 'pct': None, 'started': time.time()}
    try:
        return _fill(w, trusted)
    finally:
        if STATE.get('progress') and STATE['progress'].get('phase') == 'searching':
            STATE['progress'] = None


def _fill(w, trusted):
    """Work on one wanted entry. Returns True if it went to YouTube (so the next one waits its turn)."""
    if w['source'] == SC:
        return _replace_sc(w, trusted)
    if w['kind'] == 'song':
        if have(w['artist'], w['title']):
            for p in json.loads(w['ref'] or '[]'):  # a playable copy exists, the lyric-less file can go
                try:
                    os.remove(p)
                except OSError:
                    pass
            with db() as c:
                c.execute("UPDATE wanted SET status='done', detail='Already in library' WHERE id=?", (w['id'],))
            return False
        STATE['busy'] = f'Searching for {w["artist"]} - {w["title"]}'
        best, cands = yt.find_song(w['artist'], w['title'], trusted, setting('other_channels'), skipped_videos())
        if best:
            try:
                path = fetch(best, w['artist'], w['title'], w['source'])
            except yt.AgeRestricted:
                skip_video(best['id'], f"{w['artist']} - {w['title']}")
                with db() as c:  # stays wanted; next time the next-best video is tried
                    c.execute("UPDATE wanted SET detail=? WHERE id=?", ('Best match was age-restricted; another will be tried', w['id']))
                STATE['busy'] = ''
                return True
            for p in json.loads(w['ref'] or '[]'):  # replaced: the lyric-less originals can go
                try:
                    os.remove(p)
                    log('delete', p, None, 'replaced by karaoke video')
                except OSError:
                    pass
            with db() as c:
                c.execute("UPDATE wanted SET status='done', found=1, detail=? WHERE id=?",
                          (os.path.relpath(path, org.LIB), w['id']))
        else:
            with db() as c:
                c.execute("UPDATE wanted SET status='notfound', detail=? WHERE id=?",
                          ('No confident match' + (f' ({len(cands)} possible)' if cands else ''), w['id']))
    else:  # artist rotation (Lidarr)
        STATE['busy'] = f'Looking for {w["artist"]} karaoke'
        got = 0
        found = yt.find_artist_songs(w['artist'], trusted, allow_other=setting('other_channels'), skip=skipped_videos())
        for a, t, e in found:
            if got or downloads_today() >= fill_allowance():
                break  # one download per turn; the artist stays in the rotation for the rest
            if have(a, t):
                continue
            if not _rotation_order_ok(a, t, e):
                log('skip', f'{a} - {t}', None, f'“{e["title"]}” is a different artist’s song with “{w["artist"]}” in its title')
                continue
            try:
                fetch(e, a, t, 'lidarr')
            except yt.AgeRestricted:
                skip_video(e['id'], f'{a} - {t}')
                continue
            got += 1
        missing = sum(1 for a, t, e in found if not have(a, t))
        with db() as c:
            c.execute("UPDATE wanted SET found=found+?, status=?, detail=? WHERE id=?",
                      (got, 'wanted' if missing else 'done' if found else 'notfound',
                       f'{len(found)} on YouTube, {missing} still missing', w['id']))
    STATE['busy'] = ''
    return True


# ---------------------------------------------------------------- Sound Choice replacements
def sc_files(artist, title):
    """The library's Sound Choice copy of a song: [.cdg, .mp3, …] (empty if there's none)."""
    key = song_key(artist, title)
    folder = os.path.dirname(lib_dest(artist, title, 'Karaoke'))
    try:
        files = sorted(os.listdir(folder))
    except OSError:
        return []
    out = []
    for f in files:
        stem, ext = os.path.splitext(f)
        if ext.lower() != '.cdg':
            continue
        parsed = names.parse_stem(stem)
        if not parsed or song_key(parsed[0], parsed[1]) != key:
            continue
        p = os.path.join(folder, f)
        try:
            if not soundchoice.is_sound_choice(p):
                continue
        except OSError:
            continue
        out += [os.path.join(folder, g) for g in files if os.path.splitext(g)[0] == stem]
    return out


def _replace_sc(w, trusted):
    """Download a trusted-channel video of a Sound Choice song, then set the Sound Choice copy aside."""
    old = sc_files(w['artist'], w['title'])
    if not old:
        with db() as c:
            c.execute("UPDATE wanted SET status='done', detail='No Sound Choice copy left in the library' WHERE id=?",
                      (w['id'],))
        return False
    STATE['busy'] = f'Looking for a replacement for {w["artist"]} - {w["title"]}'
    # trusted channels only: other channels are often re-uploads of the same discs
    best, cands = yt.find_song(w['artist'], w['title'], trusted, False, skipped_videos())
    if not best:
        with db() as c:
            c.execute("UPDATE wanted SET status='notfound', detail=? WHERE id=?",
                      ('No trusted-channel version yet — the Sound Choice copy stays', w['id']))
        STATE['busy'] = ''
        return True
    try:
        path = fetch(best, w['artist'], w['title'], SC)
    except yt.AgeRestricted:
        skip_video(best['id'], f"{w['artist']} - {w['title']}")
        with db() as c:
            c.execute("UPDATE wanted SET detail=? WHERE id=?", ('Best match was age-restricted; another will be tried', w['id']))
        STATE['busy'] = ''
        return True
    for p in old:
        if os.path.normcase(p) == os.path.normcase(path):
            continue
        try:
            held = org._mv(p, os.path.join(org.HOLD, 'replaced', os.path.basename(p)))
            log('hold', p, held, 'Sound Choice copy replaced')
        except OSError as e:
            log('error', p, None, f'could not set the Sound Choice copy aside: {e}')
    want_scan()
    with db() as c:
        c.execute("UPDATE wanted SET status='done', found=1, detail=? WHERE id=?",
                  (os.path.relpath(path, org.LIB), w['id']))
    STATE['busy'] = ''
    return True


def sc_find():
    """Check every CD+G in the library and put the Sound Choice ones on the wanted list.
    Results are remembered per file, so later runs only read new or changed files."""
    st = STATE['sc'] = {'running': True, 'checked': 0, 'found': 0, 'added': 0, 'started': time.time()}
    with db() as c:
        known = {r['path']: (r['size'], r['mtime'], r['sc']) for r in c.execute('SELECT * FROM sc_check')}
    seen, fresh, found = set(), [], []
    for root, dirs, files in os.walk(org.LIB):
        dirs[:] = [d for d in dirs if not d.startswith('.')]
        for f in files:
            if not f.lower().endswith('.cdg'):
                continue
            p = os.path.join(root, f)
            try:
                fs = os.stat(p)
            except OSError:
                continue
            seen.add(p)
            k = known.get(p)
            if k and k[0] == fs.st_size and k[1] == fs.st_mtime:
                sc = k[2]
            else:
                try:
                    sc = int(soundchoice.is_sound_choice(p))
                except OSError:
                    continue
                fresh.append((p, fs.st_size, fs.st_mtime, sc))
                if len(fresh) >= 200:
                    with db() as c:
                        c.executemany('INSERT OR REPLACE INTO sc_check VALUES(?,?,?,?)', fresh)
                    fresh = []
            st['checked'] += 1
            if sc:
                found.append(p)
    with db() as c:
        c.executemany('INSERT OR REPLACE INTO sc_check VALUES(?,?,?,?)', fresh)
        for p in set(known) - seen:  # renamed or removed since
            c.execute('DELETE FROM sc_check WHERE path=?', (p,))
        for p in found:
            parsed = names.parse_stem(os.path.splitext(os.path.basename(p))[0])
            if not parsed:
                continue
            cur = c.execute('INSERT OR IGNORE INTO wanted(kind,artist,title,source,added,ref) VALUES(?,?,?,?,?,?)',
                            ('song', parsed[0], parsed[1], SC, time.time(), json.dumps([p])))
            st['added'] += cur.rowcount
    st.update(running=False, found=len(found), finished=time.time())
    set_setting('sc_last_find', time.time())
    log('sound-choice', 'library', None, f"{len(found)} Sound Choice songs found, {st['added']} new on the wanted list")
    return st


def sc_worker():
    """Look for Sound Choice tracks a few minutes after start, then weekly (new imports)."""
    time.sleep(300)
    while True:
        try:
            if setting('replace_sc') and time.time() - (setting('sc_last_find') or 0) > 7 * 86400 \
                    and not STATE['organizing']:
                sc_find()
        except Exception:
            STATE['sc'] = {'running': False, 'error': traceback.format_exc()[-300:]}
            log('error', 'Sound Choice check', None, traceback.format_exc()[-600:])
        time.sleep(3600)


def lidarr_artists():
    key = ET.parse(LIDARR_CONFIG).getroot().findtext('ApiKey')
    req = urllib.request.Request(f'{LIDARR_URL}/api/v1/artist', headers={'X-Api-Key': key})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())


def lidarr_sync():
    try:
        arts = lidarr_artists()
    except Exception as e:
        log('error', 'Lidarr sync', None, str(e))
        return
    try:
        fixed = MAPPER.apply_lidarr([(a['artistName'], a.get('foreignArtistId')) for a in arts])
        if fixed:
            log('artist', 'Lidarr', None, f'{fixed} artist names standardized from Lidarr')
    except Exception as e:
        log('error', 'Lidarr artist names', None, str(e))
    n = 0
    with db() as c:
        for a in arts:
            added = a.get('added') or ''
            try:
                ts = time.mktime(time.strptime(added[:19], '%Y-%m-%dT%H:%M:%S'))
            except Exception:
                ts = 0
            cur = c.execute('INSERT OR IGNORE INTO wanted(kind,artist,title,source,added,ext_id) VALUES(?,?,?,?,?,?)',
                            ('artist', a['artistName'], '', 'lidarr', ts, str(a.get('id'))))
            n += cur.rowcount
    STATE['last_lidarr'] = time.time()
    if n:
        log('lidarr', 'Lidarr', None, f'{n} new artists added to the fill rotation')


def ytdlp_update():
    import subprocess
    r = subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', '-U', 'yt-dlp[default]', 'bgutil-ytdlp-pot-provider'],
                       capture_output=True, text=True)
    return r.returncode == 0


def picture_worker():
    """Fetch every artist's picture ahead of time, then check for new artists every few hours."""
    time.sleep(30)
    while True:
        try:
            ai.prefill(IMAGES, KE_DB, log)
        except Exception as e:
            log('error', 'artist pictures', None, str(e)[:300])
        time.sleep(4 * 3600)


AMBIENT = {'building': False, 'done': 0, 'total': 0, 'built': None}
QUIET_HOUR = 5  # the daily look-ups and the weekly refresh run at 5 AM, well clear of karaoke nights


def next_quiet_time():
    now = datetime.datetime.now()
    nxt = now.replace(hour=QUIET_HOUR, minute=0, second=0, microsecond=0)
    if nxt <= now:
        nxt += datetime.timedelta(days=1)
    return nxt.timestamp()


def next_full_refresh():
    """When the weekly refresh runs next (None when it's off)."""
    day = setting('ambient_refresh_day')
    if day is None or not 0 <= int(day) <= 6:
        return None
    t = next_quiet_time()
    while datetime.datetime.fromtimestamp(t).weekday() != int(day):
        t = (datetime.datetime.fromtimestamp(t) + datetime.timedelta(days=1)).timestamp()
    return t


def ambient_worker():
    """Background-music lookups: new artists and new albums every morning, every artist again weekly
    (or when asked from the Background music page), then the Plex party mixes are rewritten if anything changed."""
    time.sleep(60)
    while True:
        if STATE.pop('ambient_full', False):  # look every artist up again, not just new or changed ones
            with db() as c:
                c.execute('UPDATE ambient_artists SET checked=0')
            set_setting('ambient_last_full', time.time())
            log('ambient', 'background music', None, 'full refresh: looking up every artist again')
        try:
            if ambient.build(db, log, AMBIENT):  # new songs or tempos: rewrite the Plex mixes
                STATE['plex_sync'] = True
            if ambient.sync_features(db, setting('jobrunner_url'), log):  # newly analysed songs
                STATE['plex_sync'] = True
        except Exception as e:
            AMBIENT['building'] = False
            log('error', 'background music', None, str(e)[:300])
        STATE['ambient_rebuild'] = False
        try:
            mixes = plex_mixes()
            if setting('plex_token') and (STATE.pop('plex_sync', False) or set(MIX_TITLES) - set(mixes)
                                          or min(m['synced'] for m in mixes.values()) < time.time() - 7 * 86400):
                plex_sync()
        except Exception as e:
            log('error', 'Plex playlists', None, str(e)[:300])
        wake, full = next_quiet_time(), next_full_refresh()
        while time.time() < wake:
            if STATE.get('ambient_rebuild') or STATE.get('plex_sync') or STATE.get('ambient_full'):
                break
            time.sleep(10)
        else:
            if full and full <= wake:  # this morning is the weekly refresh
                STATE['ambient_full'] = True


MIX_TITLES = {'popular': 'Party Mix: Popular', **{i: f'Party Mix: {label}' for i, label, _, _ in ambient.DECADES}}


def plex_mixes():
    with db() as c:
        c.execute('CREATE TABLE IF NOT EXISTS plex_mixes(source TEXT PRIMARY KEY, plex_key TEXT, title TEXT, synced REAL)')
        c.execute('CREATE TABLE IF NOT EXISTS plex_keys(path TEXT PRIMARY KEY, rating_key TEXT, checked REAL)')
        return {r['source']: dict(r) for r in c.execute('SELECT * FROM plex_mixes')}


def plex_sync():
    """Write the party mixes to Plex as playlists (they can be played in Plexamp too)."""
    base, token = setting('plex_url'), setting('plex_token')
    if not token:
        return 0
    plex_mixes()
    section = plexlists.music_section(base, token)
    if not section:
        log('error', 'Plex playlists', None, 'no Plex music library holds the music folder')
        return 0
    made = 0
    for source, title in MIX_TITLES.items():
        rows = ambient_local(source, clean=False)
        keys = [k for k in (plexlists.rating_key(db, base, token, section, r['path'], r['artist'], r['title'])
                            for r in rows) if k]
        if not keys:
            continue
        label = 'The best-known songs in the music library' if source == 'popular' else title.split(': ', 1)[1]
        pid = plexlists.write_playlist(base, token, title, keys,
                                       f'{label}, by popularity, mixed so artists and decades alternate. Made by Singarr.')
        if pid:
            made += 1
            with db() as c:
                c.execute('INSERT OR REPLACE INTO plex_mixes VALUES (?,?,?,?)', (source, pid, title, time.time()))
    log('ambient', 'Plex playlists', None, f'wrote {made} party mixes to Plex')
    return made


def ambient_local(source='popular', clean=False):
    years = next(((a, b) for i, _, a, b in ambient.DECADES if i == source), None)
    if years:
        return ambient.playlist(db, size=150, per_artist=3, min_rank=setting('ambient_min_rank') - 100000,
                                clean=clean, years=years, min_upbeat=setting('ambient_min_upbeat'))
    return ambient.playlist(db, size=setting('ambient_size'), per_artist=setting('ambient_per_artist'),
                            min_rank=setting('ambient_min_rank'), clean=clean, min_upbeat=setting('ambient_min_upbeat'))


def _daily_features():
    while True:
        time.sleep(6 * 3600)
        try:
            if ambient.sync_features(db, setting('jobrunner_url'), log) > 50:
                STATE['plex_sync'] = True
        except Exception as e:
            log('error', 'music analysis', None, str(e)[:200])


def _explicit_paths():
    with db() as c:
        return {r[0] for r in c.execute('SELECT path FROM ambient_tracks WHERE explicit=1')}


def ambient_list(source='popular', clean=None, shuffle=True):
    clean = setting('ambient_clean') if clean is None else clean
    mix = plex_mixes().get(source) if setting('plex_token') else None
    if mix:  # the mix lives in Plex now, so edits made there count
        source = 'plex:' + mix['plex_key']
    if source.startswith('plex:'):
        try:
            rows = plexlists.items(setting('plex_url'), setting('plex_token'), source[5:])
        except Exception as e:
            log('error', 'Plex playlist', None, str(e)[:200])
            return []
        if clean:
            bad = _explicit_paths()
            rows = [r for r in rows if r['path'] not in bad]
        return ambient.mix(rows) if shuffle else rows
    return ambient_local(source, clean)


def ambient_sources():
    """Plex playlists (the party mixes first) once Plex is set up; the built-in mixes until then."""
    mixes = plex_mixes() if setting('plex_token') else {}
    if not mixes:
        out = [{'id': 'popular', 'label': 'Popular mix', 'group': 'mix', 'count': len(ambient_list('popular'))}]
        out += [{'id': i, 'label': label, 'group': 'mix', 'count': len(ambient_list(i))} for i, label, _, _ in ambient.DECADES]
        return out
    try:
        lists = plexlists.playlists(setting('plex_url'), setting('plex_token'))
    except Exception as e:
        log('error', 'Plex playlists', None, str(e)[:200])
        return []
    counts = {p['key']: p['count'] for p in lists}
    order = list(MIX_TITLES)
    out = [{'id': src, 'label': m['title'], 'group': 'party', 'count': counts.get(m['plex_key'], 0)}
           for src, m in sorted(mixes.items(), key=lambda kv: order.index(kv[0]) if kv[0] in order else 99)
           if m['plex_key'] in counts]
    ours = {m['plex_key'] for m in mixes.values()}
    out += [{'id': 'plex:' + p['key'], 'label': p['title'], 'group': 'plex', 'count': p['count']}
            for p in lists if p['key'] not in ours and p['count'] and p['title'] != 'Recently Played']
    return out


def artist_worker():
    """MusicBrainz lookups, one per second at most, in the background."""
    try:
        units, _ = org.scan()
        register_artists(units)
        if setting('lidarr_enabled'):
            lidarr_sync()
    except Exception as e:
        log('error', 'artist names', None, str(e))
    while True:
        try:
            if setting('artist_fix') and MAPPER.tick():
                continue
        except Exception as e:
            log('error', 'MusicBrainz', None, str(e)[:300])
            time.sleep(60)
        time.sleep(20)


def worker():
    last_fill = last_org = 0
    last_upd = time.time()
    try:
        refresh_index()
    except Exception as e:
        log('error', 'startup scan', None, str(e))
    while True:
        try:
            with db() as c:
                r = None if yt_blocked() else \
                    c.execute("SELECT * FROM requests WHERE status='pending' ORDER BY created LIMIT 1").fetchone()
            if r:
                try:
                    process_request(r)
                except yt.BotCheck as e:
                    upd_req(r['id'], status='pending', detail='Waiting for YouTube — it will be tried again automatically')
                    on_botcheck(e)
                except Exception as e:
                    upd_req(r['id'], status='failed', detail=str(e)[:300])
                    log('error', f'request {r["artist"]} - {r["title"]}', None, str(e))
                continue
            now = time.time()
            if STATE['scan_due'] and now >= STATE['scan_due']:
                STATE['scan_due'] = 0
                ke_scan()
            if setting('auto_organize') and now - last_org > setting('organize_minutes') * 60:
                last_org = now
                organize()
                continue
            if setting('lidarr_enabled') and now - STATE['last_lidarr'] > 86400:
                lidarr_sync()
            if STATE.get('search_now') and not STATE['organizing']:  # 'Search next' / 'Search now' buttons
                wid, STATE['search_now'] = STATE['search_now'], None
                fill_tick(wid if wid is not True else None)
                last_fill = time.time()
                continue
            STATE['next_fill'] = last_fill + setting('fill_minutes') * 60 if setting('fill_enabled') else None
            if setting('fill_enabled') and now - last_fill > setting('fill_minutes') * 60 and not yt_blocked() \
                    and downloads_today() < fill_allowance() and not STATE['organizing']:
                last_fill = now
                if not fill_tick():
                    last_fill = 0  # nothing went to YouTube (already in the library): straight on to the next one
                continue
            if now - last_upd > 86400:
                last_upd = now
                if ytdlp_update():
                    log('update', 'yt-dlp', None, 'updated; restarting')
                    os.execv(sys.executable, [sys.executable] + sys.argv)
        except Exception as e:
            STATE['busy'] = ''
            STATE['last_error'] = str(e)
            log('error', 'worker', None, traceback.format_exc()[-600:])
            time.sleep(30)
        time.sleep(3)


# ---------------------------------------------------------------- web
app = FastAPI(docs_url=None, redoc_url=None)
app.mount('/static', StaticFiles(directory=STATIC), name='static')
_rate = {}


def client_ip(req: Request):
    return req.headers.get('x-real-ip') or (req.headers.get('x-forwarded-for') or '').split(',')[0].strip() \
        or (req.client.host if req.client else '')


def rows(sql, args=()):
    with db() as c:
        return [dict(r) for r in c.execute(sql, args).fetchall()]


@app.post('/public/request')
async def public_request(req: Request):
    if not setting('requests_enabled'):
        raise HTTPException(503, 'Requests are paused right now')
    b = await req.json()
    a, t = clean_part(str(b.get('artist', ''))[:120]), clean_part(str(b.get('title', ''))[:160])
    who = str(b.get('name', ''))[:60].strip()
    if not a or not t:
        raise HTTPException(400, 'Please enter both the artist and the song title')
    ip = client_ip(req)
    now = time.time()
    hits = [x for x in _rate.get(ip, []) if now - x < 3600]
    if len(hits) >= setting('request_rate_per_hour'):
        raise HTTPException(429, 'That’s a lot of requests — try again in a bit')
    _rate[ip] = hits + [now]
    other = 1 if b.get('version') else 0
    h = have(a, t)
    with db() as c:
        dup = c.execute("SELECT id FROM requests WHERE artist=? COLLATE NOCASE AND title=? COLLATE NOCASE "
                        "AND status IN ('pending','searching','downloading','review')", (a, t)).fetchone()
        if dup:
            return {'id': dup['id'], 'status': 'pending', 'message': 'Already requested — it’s on the way'}
        if other:
            st, det = 'pending', 'Different version wanted'
        else:
            st, det = ('exists', f'Already in the library as “{h}”') if h else ('pending', 'Queued')
        cur = c.execute('INSERT INTO requests(artist,title,requester,ip,created,updated,status,detail,other) '
                        'VALUES(?,?,?,?,?,?,?,?,?)', (a, t, who, ip, now, now, st, det, other))
    return {'id': cur.lastrowid, 'status': st, 'message': det}


@app.get('/public/request/{rid}')
def public_status(rid: int):
    r = rows('SELECT id,artist,title,status,detail,updated FROM requests WHERE id=?', (rid,))
    if not r:
        raise HTTPException(404)
    return r[0]


@app.get('/public/artist-image')
def artist_image(name: str, size: str = ''):
    """Square picture of an artist for the library (404 = none; the app shows initials). size=big: 500px."""
    p = IMAGES.get(name[:200], size == 'big') if IMAGES else None
    if not p:
        return Response(status_code=404, headers={'Cache-Control': 'public, max-age=86400'})
    return FileResponse(p, media_type='image/jpeg', headers={'Cache-Control': 'public, max-age=2592000'})


@app.post('/api/artist-image/forget')
async def artist_image_forget(req: Request):
    IMAGES.forget(str((await req.json()).get('name', '')))
    return {'ok': True}


@app.get('/public/ambient/sources')
def ambient_sources_api():
    return {'sources': ambient_sources(), 'plex': bool(setting('plex_token'))}


@app.get('/public/ambient/playlist')
def ambient_playlist(source: str = 'popular', clean: str = '', shuffle: str = '1'):
    return [{k: t.get(k) for k in ('id', 'artist', 'title', 'year')}
            for t in ambient_list(source, clean=True if clean == '1' else None, shuffle=shuffle != '0')]


@app.get('/public/ambient/{tid}.mp3')
def ambient_track(tid: str):
    if tid.startswith('p'):
        p = plexlists.find_track(tid, setting('plex_url'), setting('plex_token'))
    else:
        p = ambient.track_path(db, int(tid)) if tid.isdigit() else None
    if not p:
        raise HTTPException(404)
    return StreamingResponse(ambient.stream(p), media_type='audio/mpeg', headers={'Cache-Control': 'no-store'})


@app.get('/api/ambient')
def ambient_info():
    with db() as c:
        matched = c.execute('SELECT COUNT(*) FROM ambient_tracks').fetchone()[0]
        artists = c.execute('SELECT COUNT(*) FROM ambient_artists').fetchone()[0]
        try:
            analysed = c.execute('SELECT COUNT(*) FROM ambient_tracks t JOIN track_features f ON f.path = t.path').fetchone()[0]
        except sqlite3.OperationalError:
            analysed = 0
    pl = [{k: v for k, v in t.items() if k != 'path'} for t in ambient_local('popular', setting('ambient_clean'))]
    return {**AMBIENT, 'matched': matched, 'artists_checked': artists, 'analysed': analysed, 'playlist': pl,
            'last_full': setting('ambient_last_full'), 'next_full': next_full_refresh(), 'next_check': next_quiet_time(),
            'refresh_day': setting('ambient_refresh_day'), 'full_pending': bool(STATE.get('ambient_full')),
            'plex': bool(setting('plex_token')), 'plex_mixes': [{'title': m['title'], 'synced': m['synced']} for m in plex_mixes().values()]}


@app.get('/api/ambient/ranks')
def ambient_ranks():
    """How well-known each matched song is (for the Job Runner's Music Analysis and Playlist Builder)."""
    with db() as c:
        return [dict(r) for r in c.execute('SELECT path, rank, explicit, bpm FROM ambient_tracks')]


@app.post('/api/ambient/plex-sync')
def ambient_plex_sync():
    STATE['plex_sync'] = True
    return {'ok': True}


@app.post('/api/ambient/rebuild')
def ambient_rebuild():
    """Refresh now: every artist looked up again (new artists, albums, popularity, tempo), then the Plex mixes."""
    if AMBIENT.get('building'):
        raise HTTPException(409, 'A refresh is already running')
    STATE['ambient_full'] = True
    return {'ok': True}


@app.get('/public/logo.svg')
def logo():
    return FileResponse(os.path.join(STATIC, 'baylorlab-logo.svg'), media_type='image/svg+xml')


_qr = {}


@app.get('/public/qr.svg')
def qr(url: str = 'https://karaoke.baylorlab.com/'):
    if url not in _qr:
        import io
        import qrcode
        import qrcode.image.svg
        img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=1)
        b = io.BytesIO()
        img.save(b)
        _qr[url] = b.getvalue()
    from fastapi.responses import Response
    return Response(_qr[url], media_type='image/svg+xml', headers={'Cache-Control': 'max-age=86400'})


@app.get('/', response_class=HTMLResponse)
def admin_page():
    return FileResponse(os.path.join(STATIC, 'index.html'))


@app.get('/favicon.png')
def fav():
    return FileResponse(os.path.join(STATIC, 'favicon.png'))


@app.get('/api/overview')
def overview():
    with db() as c:
        rc = {r['status']: r['n'] for r in c.execute('SELECT status, COUNT(*) n FROM requests GROUP BY status')}
        wc = {f"{r['source']}:{r['status']}": r['n'] for r in
              c.execute('SELECT source, status, COUNT(*) n FROM wanted GROUP BY source, status')}
        dl = c.execute('SELECT COUNT(*) FROM downloads').fetchone()[0]
    return {'songs': STATE['songs'], 'artists': STATE['artists'], 'unparsed': STATE['unparsed'],
            'requests': rc, 'wanted': wc, 'downloads_total': dl, 'downloads_today': downloads_today(), 'fill_allowance': fill_allowance(),
            'busy': STATE['busy'], 'last_organize': STATE['last_organize'],
            'last_organize_result': STATE['last_organize_result'], 'preview': STATE['preview'],
            'last_error': STATE['last_error'], 'settings': {k: setting(k) for k in DEFAULTS},
            'progress': STATE.get('progress'), 'next_fill': STATE.get('next_fill'), 'now': time.time(),
            'up_next': _peek_wanted(), 'youtube': yt_status(), 'sc': STATE.get('sc') or {},
            'sc_last_find': setting('sc_last_find')}


@app.get('/api/homepage')
def homepage_widget():
    with db() as c:
        pend = c.execute("SELECT COUNT(*) FROM requests WHERE status IN ('pending','searching','downloading','review')").fetchone()[0]
        want = c.execute("SELECT COUNT(*) FROM wanted WHERE status IN ('wanted','notfound')").fetchone()[0]
    return {'songs': STATE['songs'], 'requests': pend, 'wanted': want, 'today': downloads_today()}


@app.get('/api/requests')
def list_requests(limit: int = 200):
    return rows('SELECT * FROM requests ORDER BY CASE status WHEN \'review\' THEN 0 WHEN \'pending\' THEN 1 '
                'ELSE 2 END, created DESC LIMIT ?', (limit,))


@app.post('/api/requests/{rid}/pick')
async def pick(rid: int, req: Request):
    b = await req.json()
    r = rows('SELECT * FROM requests WHERE id=?', (rid,))
    if not r:
        raise HTTPException(404)
    r = r[0]
    cands = json.loads(r['candidates'] or '[]')
    e = next((x for x in cands if x['id'] == b.get('video')), None)
    if not e:
        raise HTTPException(400, 'unknown candidate')
    upd_req(rid, status='downloading', video=e['id'], detail=f'{e["channel"]}: {e["title"]}')

    def go():
        # a different version replaces the current one: set it aside first (put back if the download fails)
        moved = _set_aside(r['artist'], r['title']) if r['other'] else []
        try:
            p = fetch(e, r['artist'], r['title'], 'request')
            upd_req(rid, status='done', file=os.path.relpath(p, org.LIB),
                    detail=f'{"Replaced with" if moved else "Added from"} {e["channel"]}')
        except Exception as ex:
            for src, dst in moved:
                try:
                    org._mv(dst, src)
                except OSError:
                    pass
            if isinstance(ex, yt.BotCheck):
                on_botcheck(ex)
                upd_req(rid, status='review', detail='YouTube asked Singarr to sign in — pick again once it is answering')
            else:
                upd_req(rid, status='failed', detail=str(ex)[:300])
    threading.Thread(target=go, daemon=True).start()
    return {'ok': True}


@app.post('/api/requests/{rid}/{action}')
def req_action(rid: int, action: str):
    if action == 'retry':
        upd_req(rid, status='pending', detail='Queued again', candidates=None)
    elif action == 'reject':
        upd_req(rid, status='rejected', detail='Dismissed')
    elif action == 'delete':
        with db() as c:
            c.execute('DELETE FROM requests WHERE id=?', (rid,))
    else:
        raise HTTPException(400)
    return {'ok': True}


@app.get('/api/wanted')
def list_wanted(source: str = '', status: str = '', q: str = '', limit: int = 300):
    sql, a = 'SELECT * FROM wanted WHERE 1', []
    if source:
        sql += ' AND source=?'
        a.append(source)
    if status:
        sql += ' AND status=?'
        a.append(status)
    if q:
        sql += ' AND (artist LIKE ? OR title LIKE ?)'
        a += [f'%{q}%', f'%{q}%']
    sql += ' ORDER BY (last_searched IS NOT NULL), last_searched DESC, added DESC LIMIT ?'
    a.append(limit)
    return rows(sql, a)


@app.post('/api/wanted')
async def add_wanted(req: Request):
    b = await req.json()
    n = 0
    with db() as c:
        for line in str(b.get('lines', '')).splitlines():
            line = line.strip()
            if not line:
                continue
            if ' - ' in line:
                a, t = [clean_part(x) for x in line.split(' - ', 1)]
                kind = 'song'
            else:
                a, t, kind = clean_part(line), '', 'artist'
            cur = c.execute('INSERT OR IGNORE INTO wanted(kind,artist,title,source,added) VALUES(?,?,?,?,?)',
                            (kind, a, t, 'manual', time.time()))
            n += cur.rowcount
    return {'added': n}


@app.post('/api/fill-now')
def fill_now():
    STATE['search_now'] = True
    return {'ok': True}


@app.get('/api/youtube')
def youtube_status():
    return yt_status()


def _to_netscape(text):
    """Accept a cookies.txt (Netscape) or a JSON export (Cookie-Editor, EditThisCookie). Keep YouTube/Google only."""
    text = text.strip().lstrip('\ufeff')
    keep = lambda d: d.lstrip('.').endswith(('youtube.com', 'google.com'))
    lines = ['# Netscape HTTP Cookie File']
    if text.startswith('['):
        try:
            items = json.loads(text)
        except ValueError:
            raise HTTPException(400, 'That looks like JSON but could not be read')
        for c in items:
            d = c.get('domain') or ''
            if not keep(d) or not c.get('name'):
                continue
            exp = int(c.get('expirationDate') or c.get('expires') or 0)
            lines.append('\t'.join([d, 'TRUE' if d.startswith('.') else 'FALSE', c.get('path') or '/',
                                    'TRUE' if c.get('secure') else 'FALSE', str(exp), c['name'], str(c.get('value', ''))]))
    else:
        for ln in text.splitlines():
            ln = ln.rstrip('\r')
            if ln.startswith('#HttpOnly_'):
                parts = ln[len('#HttpOnly_'):].split('\t')
            elif ln.startswith('#') or not ln.strip():
                continue
            else:
                parts = ln.split('\t')
            if len(parts) == 7 and keep(parts[0]):
                lines.append(ln)
    if len(lines) < 3:
        raise HTTPException(400, 'No YouTube cookies found — export them from youtube.com while signed in')
    return '\n'.join(lines) + '\n'


@app.put('/api/youtube/cookies')
async def youtube_cookies(req: Request):
    text = _to_netscape((await req.body()).decode('utf-8', 'ignore'))
    tmp = yt.COOKIES + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write(text)
    os.chmod(tmp, 0o600)
    os.replace(tmp, yt.COOKIES)
    log('youtube', 'YouTube', None, 'YouTube sign-in added' + ('' if yt.signed_in() else
        ' — but it has no signed-in cookies; export again while signed in to YouTube'))
    STATE['yt_block']['until'] = 0  # try again now
    return yt_status()


@app.delete('/api/youtube/cookies')
def youtube_cookies_delete():
    try:
        os.remove(yt.COOKIES)
        log('youtube', 'YouTube', None, 'YouTube sign-in removed')
    except OSError:
        pass
    return yt_status()


@app.post('/api/youtube/test')
def youtube_test():
    ok, msg = yt.check()
    if ok:
        yt_ok()
    return {'ok': ok, 'message': msg, **yt_status()}


@app.post('/api/wanted/{wid}/{action}')
def wanted_action(wid: int, action: str):
    with db() as c:
        if action == 'next':
            c.execute("UPDATE wanted SET last_searched=NULL, status='wanted', added=? WHERE id=?", (time.time(), wid))
            STATE['search_now'] = wid  # the worker picks it up within a couple of seconds
        elif action == 'delete':
            c.execute('DELETE FROM wanted WHERE id=?', (wid,))
        else:
            raise HTTPException(400)
    return {'ok': True}


@app.get('/api/events')
def events(limit: int = 150, op: str = ''):
    if op:
        return rows('SELECT * FROM events WHERE op=? ORDER BY id DESC LIMIT ?', (op, limit))
    return rows("SELECT * FROM events WHERE op NOT IN ('rename','delete') OR id > (SELECT MAX(id)-60 FROM events) "
                "ORDER BY id DESC LIMIT ?", (limit,))


@app.put('/api/settings')
async def put_settings(req: Request):
    b = await req.json()
    for k, v in b.items():
        if k in DEFAULTS:
            set_setting(k, v)
    return {k: setting(k) for k in DEFAULTS}


@app.post('/api/organize/{mode}')
def organize_now(mode: str):
    if STATE['organizing']:
        raise HTTPException(409, 'Already organizing')
    if mode == 'preview':
        return organize(dry=True)
    if mode == 'run':
        threading.Thread(target=organize, daemon=True).start()
        return {'started': True}
    raise HTTPException(400)


@app.post('/api/scan')
def scan_now():
    ke_scan()
    return {'ok': True}


@app.post('/api/sound-choice/find')
def sc_find_now():
    if (STATE.get('sc') or {}).get('running'):
        raise HTTPException(409, 'Already checking')
    STATE['sc'] = {'running': True, 'checked': 0}
    threading.Thread(target=sc_find, daemon=True).start()
    return {'started': True}


@app.post('/api/lidarr-sync')
def lidarr_now():
    threading.Thread(target=lidarr_sync, daemon=True).start()
    return {'ok': True}


@app.get('/api/artists')
def list_artists(status: str = 'review', q: str = '', limit: int = 200):
    sql, a = 'SELECT * FROM artist_map WHERE songs > 0', []  # only artists in the library now
    if status == 'changed':
        sql += " AND status IN ('auto','manual') AND canonical IS NOT NULL AND canonical != raw"
    elif status:
        sql += ' AND status=?'
        a.append(status)
    if q:
        sql += ' AND (raw LIKE ? OR canonical LIKE ?)'
        a += [f'%{q}%', f'%{q}%']
    sql += ' ORDER BY songs DESC, raw LIMIT ?'
    a.append(limit)
    return {'stats': MAPPER.stats(), 'rows': rows(sql, a)}


@app.post('/api/artists/{key}/remove')
def remove_artist(key: str):
    """Take an artist's songs out of the library (kept in holding/removed for the retention period)."""
    with db() as c:
        r = c.execute('SELECT * FROM artist_map WHERE key=?', (key,)).fetchone()
    if not r:
        raise HTTPException(404, 'Unknown artist')
    names = [n for n in (r['raw'], r['canonical']) if n]
    dest_root = os.path.join(org.HOLD, 'removed', time.strftime('%Y-%m-%d'))
    moved = 0

    def move(src):
        nonlocal moved
        dst = os.path.join(dest_root, os.path.relpath(src, org.LIB))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if os.path.exists(dst):
            base, ext = os.path.splitext(dst)
            dst = f'{base} ({int(time.time())}){ext}'
        dst = org._mv(src, dst)
        # the retention clock starts now (purge goes by each file's own times)
        files = [dst] if os.path.isfile(dst) else [os.path.join(rt, f) for rt, _, fs in os.walk(dst) for f in fs]
        for f in files:
            try:
                os.utime(f)
            except OSError:
                pass
        moved += len(files)

    folders = {folder_name(n) for n in names} | {folder_name(re.split(r'\s+(?:&|and|x|\+)\s+|\s*,\s*', n)[0]) for n in names}
    for folder in folders:
        d = os.path.join(org.LIB, folder)
        if not os.path.isdir(d):
            continue
        if org.loose(folder) == key or any(org.loose(n) == org.loose(folder) for n in names):
            move(d)  # the whole artist folder
            continue
        for f in sorted(os.listdir(d)):  # a duet filed under its main artist: just its own files
            parsed = names_parse(os.path.splitext(f)[0])
            if parsed and org.loose(parsed[0]) == key:
                move(os.path.join(d, f))
    with db() as c:
        c.execute("UPDATE artist_map SET status='removed', checked=? WHERE key=?", (time.time(), key))
        for w in c.execute("SELECT id, artist FROM wanted WHERE status IN ('wanted','notfound')").fetchall():
            if org.loose(w['artist'] or '') == key:
                c.execute("UPDATE wanted SET status='ignored', detail='Artist removed' WHERE id=?", (w['id'],))
    MAPPER.reload()
    log('remove', r['raw'], dest_root, f'{moved} files moved out of the library')
    STATE['scan_due'] = time.time() + 5
    return {'ok': True, 'files': moved}


def names_parse(stem):
    return names.parse_stem(stem)


@app.post('/api/artists/{key}')
async def set_artist(key: str, req: Request):
    b = await req.json()
    MAPPER.set_manual(key, None if b.get('ignore') else str(b.get('canonical', '')).strip() or None)
    return {'ok': True}


@app.get('/api/search')
def search_test(artist: str, title: str):
    best, cands = yt.find_song(artist, title, setting('trusted'))
    return {'best': best, 'candidates': cands, 'have': have(artist, title)}


MAPPER = am.ArtistMapper(db, log)
IMAGES = ai.ArtistImages(db, DATA, MAPPER.canonical)
threading.Thread(target=worker, daemon=True).start()
threading.Thread(target=artist_worker, daemon=True).start()
threading.Thread(target=picture_worker, daemon=True).start()
threading.Thread(target=ambient_worker, daemon=True).start()
threading.Thread(target=_daily_features, daemon=True).start()
threading.Thread(target=sc_worker, daemon=True).start()

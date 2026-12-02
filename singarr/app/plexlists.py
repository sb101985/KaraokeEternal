"""Plex music playlists as background-music sources. Only the playlists' track lists are read;
the songs stream from the files (converted as they play), so nothing is copied."""
import json
import os
import time
import urllib.parse
import urllib.request

# where Plex sees the music -> where Singarr sees it
DEFAULT_MAP = {
    '/lossless_audio/Library': '/media/Music',
    '/lossy_audio': '/media/Legacy Libraries/Lossy',
}
_cache = {'lists': (0, []), 'items': {}}


def _get(base, token, path, params=None):
    q = dict(params or {})
    url = base.rstrip('/') + path + ('?' + urllib.parse.urlencode(q) if q else '')
    req = urllib.request.Request(url, headers={'Accept': 'application/json', 'X-Plex-Token': token,
                                               'X-Plex-Product': 'Singarr', 'X-Plex-Client-Identifier': 'singarr'})
    return json.loads(urllib.request.urlopen(req, timeout=15).read())


def map_path(p, mapping):
    for src, dst in sorted((mapping or DEFAULT_MAP).items(), key=lambda kv: -len(kv[0])):
        if p == src or p.startswith(src.rstrip('/') + '/'):
            return dst.rstrip('/') + p[len(src.rstrip('/')):]
    return None


def playlists(base, token):
    """[{key, title, count}] of the server's music playlists (cached for 5 minutes)."""
    if not token:
        return []
    at, lists = _cache['lists']
    if time.time() - at < 300:
        return lists
    data = _get(base, token, '/playlists', {'playlistType': 'audio'})
    lists = [{'key': str(m['ratingKey']), 'title': m.get('title', ''), 'count': m.get('leafCount', 0)}
             for m in data.get('MediaContainer', {}).get('Metadata', [])]
    _cache['lists'] = (time.time(), lists)
    return lists


def items(base, token, key, mapping=None):
    """[{id, artist, title, year, path}] for one playlist, in its own order (cached for 10 minutes)."""
    at, rows = _cache['items'].get(key, (0, None))
    if rows is not None and time.time() - at < 600:
        return rows
    data = _get(base, token, f'/playlists/{key}/items')
    rows = []
    for m in data.get('MediaContainer', {}).get('Metadata', []):
        try:
            part = m['Media'][0]['Part'][0]['file']
        except (KeyError, IndexError):
            continue
        path = map_path(part, mapping)
        if not path or not os.path.isfile(path):
            continue
        rows.append({'id': f"p{m['ratingKey']}", 'artist': m.get('originalTitle') or m.get('grandparentTitle', ''),
                     'title': m.get('title', ''), 'year': m.get('parentYear') or m.get('year'), 'path': path,
                     'explicit': 0})
    _cache['items'][key] = (time.time(), rows)
    return rows


def find_track(tid, base=None, token=None, mapping=None):
    """The file for a Plex track id (from a playlist we handed out, or looked up in Plex after a
    restart). Only files inside the mapped music folders can be played."""
    for _, rows in _cache['items'].values():
        for r in rows or []:
            if r['id'] == tid:
                return r['path']
    if not (base and token and tid[1:].isdigit()):
        return None
    try:
        m = _get(base, token, f'/library/metadata/{tid[1:]}').get('MediaContainer', {}).get('Metadata', [{}])[0]
        if m.get('type') != 'track':
            return None
        path = map_path(m['Media'][0]['Part'][0]['file'], mapping)
    except Exception:
        return None
    return path if path and os.path.isfile(path) else None


# ---------------------------------------------------------------- writing playlists to Plex
def reverse_map(p, mapping=None):
    """Singarr's path -> the path Plex sees."""
    return map_path(p, {v: k for k, v in (mapping or DEFAULT_MAP).items()})


def _send(base, token, method, path, params=None):
    url = base.rstrip('/') + path + ('?' + urllib.parse.urlencode(params) if params else '')
    req = urllib.request.Request(url, method=method, headers={'Accept': 'application/json', 'X-Plex-Token': token,
                                                              'X-Plex-Product': 'Singarr', 'X-Plex-Client-Identifier': 'singarr'})
    body = urllib.request.urlopen(req, timeout=30).read()
    return json.loads(body) if body.strip().startswith(b'{') else {}


def music_section(base, token, mapping=None):
    """The Plex music library that holds the files Singarr knows (by folder)."""
    roots = set((mapping or DEFAULT_MAP).keys())
    for d in _get(base, token, '/library/sections').get('MediaContainer', {}).get('Directory', []):
        if d.get('type') != 'artist':
            continue
        if any(loc.get('path', '').rstrip('/') in roots for loc in d.get('Location', [])):
            return d['key']
    return None


def rating_key(db, base, token, section, path, artist, title, mapping=None):
    """Plex's id for one of our files (cached in the database)."""
    with db() as c:
        r = c.execute('SELECT rating_key FROM plex_keys WHERE path=?', (path,)).fetchone()
    if r:
        return r[0]
    want = reverse_map(path, mapping)
    found = None
    for q in (title, title.split(' (')[0]):
        data = _get(base, token, f'/library/sections/{section}/all', {'type': 10, 'title': q})
        for m in data.get('MediaContainer', {}).get('Metadata', []):
            for media in m.get('Media', []):
                for part in media.get('Part', []):
                    if part.get('file') == want:
                        found = str(m['ratingKey'])
        if found:
            break
    with db() as c:
        c.execute('INSERT OR REPLACE INTO plex_keys VALUES (?,?,?)', (path, found, time.time()))
    return found


def write_playlist(base, token, title, keys, summary=''):
    """Create or replace a Plex music playlist with these tracks, in this order."""
    machine = _get(base, token, '/').get('MediaContainer', {}).get('machineIdentifier')
    uri = f'server://{machine}/com.plexapp.plugins.library/library/metadata/' + ','.join(keys)
    existing = next((p for p in _get(base, token, '/playlists', {'playlistType': 'audio'}).get('MediaContainer', {})
                     .get('Metadata', []) if p.get('title') == title and not p.get('smart')), None)
    if existing:
        pid = existing['ratingKey']
        _send(base, token, 'DELETE', f'/playlists/{pid}/items')
        _send(base, token, 'PUT', f'/playlists/{pid}/items', {'uri': uri})
    else:
        made = _send(base, token, 'POST', '/playlists', {'type': 'audio', 'title': title, 'smart': 0, 'uri': uri})
        pid = made.get('MediaContainer', {}).get('Metadata', [{}])[0].get('ratingKey')
    if pid and summary:
        _send(base, token, 'PUT', f'/playlists/{pid}', {'summary': summary})
    _cache['lists'] = (0, [])
    _cache['items'].pop(str(pid), None)
    return str(pid) if pid else None

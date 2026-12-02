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


def find_track(tid):
    """The file for a Plex track id handed out in a playlist (only those can be played)."""
    for _, rows in _cache['items'].values():
        for r in rows or []:
            if r['id'] == tid:
                return r['path']
    return None

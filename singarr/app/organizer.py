"""Keeps the karaoke library tidy: Artist/Artist - Title [Brand].ext, one copy per song, no clutter."""
import os
import time
import shutil
import collections
from names import (AUDIO, VIDEO, SIDECAR, JUNK_EXT, KEEP_NAMES, parse_stem, folder_name,
                   build_name, song_key, brand_rank, loose, fs_safe,
                   MEMBER_SEP, member_key)

LIB = os.environ.get('LIBRARY', '/library')
HOLD = os.environ.get('HOLDING', '/holding')
UNSORTED = '_Unsorted'


class Unit:
    __slots__ = ('dir', 'stem', 'files', 'kind', 'parsed', 'key', 'size', 'mtime', 'score')

    def __init__(self, d, stem):
        self.dir, self.stem, self.files = d, stem, {}
        self.kind = self.parsed = self.key = None
        self.size = 0
        self.mtime = 0
        self.score = None

    @property
    def main(self):
        for e in ('.mp4', '.mp3', '.m4a', '.zip', '.cdg', '.mcg'):
            if e in self.files:
                return self.files[e]
        return next(iter(self.files.values()))


_BR = None
_BR_PATH = os.path.join(os.environ.get('DATA', '/data'), 'bitrate-cache.json')


def _bitrate(path):
    """MP3 bitrate, cached on disk by size+mtime (reading headers wakes spun-down array disks)."""
    global _BR
    import json
    if _BR is None:
        try:
            _BR = json.load(open(_BR_PATH))
        except Exception:
            _BR = {}
    try:
        st = os.stat(path)
        k = f"{st.st_size}:{int(st.st_mtime)}"
    except OSError:
        return 0
    if k not in _BR:
        try:
            from mutagen import File as MF
            _BR[k] = int(getattr(MF(path).info, 'bitrate', 0) or 0)
        except Exception:
            _BR[k] = 0
        if len(_BR) % 200 == 0:
            save_bitrates()
    return _BR[k]


def save_bitrates():
    import json
    if _BR is not None:
        try:
            json.dump(_BR, open(_BR_PATH, 'w'))
        except OSError:
            pass


def scan():
    units, junk = {}, []
    for root, dirs, files in os.walk(LIB):
        dirs[:] = [d for d in dirs if not d.startswith('.')]
        for f in files:
            p = os.path.join(root, f)
            if f in KEEP_NAMES:
                continue
            stem, ext = os.path.splitext(f)
            e = ext.lower()
            if f.startswith('._') or f in ('.DS_Store', 'Thumbs.db', 'desktop.ini') or e in JUNK_EXT \
                    or f.endswith('_spectrogram.png'):
                junk.append(p)
                continue
            if e not in AUDIO | VIDEO | SIDECAR | {'.zip'}:
                continue  # unknown types are left alone
            u = units.get((root, stem))
            if not u:
                u = units[(root, stem)] = Unit(root, stem)
            u.files[e] = p
    out = []
    for u in units.values():
        fs = u.files
        has_audio = bool(AUDIO & fs.keys())
        if '.mp4' in fs:
            u.kind = 'video'
        elif '.zip' in fs:
            u.kind = 'zip'
        elif '.cdg' in fs and has_audio:
            u.kind = 'cdg'
        elif has_audio:
            u.kind = 'nolyrics'
        else:
            u.kind = 'orphan'
        u.parsed = parse_stem(u.stem)
        if u.parsed:
            u.key = song_key(u.parsed[0], u.parsed[1])
        try:
            st = os.stat(u.main)
            u.size, u.mtime = sum(os.path.getsize(p) for p in fs.values()), st.st_mtime
        except OSError:
            pass
        out.append(u)
    return out, junk


def _rank(u):
    if u.score is None:
        br = _bitrate(u.files['.mp3']) if '.mp3' in u.files else 0
        kind = {'video': 0, 'cdg': 1, 'zip': 2}.get(u.kind, 9)
        u.score = (kind, brand_rank(u.parsed[2] if u.parsed else None), -br, -u.size)
    return u.score


def _best(counter):
    # most common spelling; ties go to the more stylized one (ABBA over Abba)
    return max(counter.items(), key=lambda kv: (kv[1], sum(ch.isupper() for ch in kv[0])))[0]


def _target_dir(artist, canon):
    fn = folder_name(artist)
    return os.path.join(LIB, canon.get(loose(fn), fn))


def plan(units, junk, artist_fix=None):
    """Return list of actions: (op, src_unit_or_path, dest, info).
    artist_fix(artist) -> standardized spelling or None (MusicBrainz/Lidarr/manual)."""
    acts = [('delete', p, None, 'clutter') for p in junk]
    playable = [u for u in units if u.kind in ('video', 'cdg', 'zip')]
    if artist_fix:
        for u in units:
            if u.parsed:
                fixed = artist_fix(u.parsed[0])
                if fixed:
                    fixed = fs_safe(fixed)
                    if fixed and fixed != u.parsed[0]:
                        u.parsed = (fixed,) + tuple(u.parsed[1:])
                        u.key = song_key(fixed, u.parsed[1])
    have_keys = {u.key for u in playable if u.parsed}
    for u in units:
        if u.kind in ('nolyrics', 'orphan'):
            if u.key and u.key in have_keys:  # a playable copy exists: this is just a stray extra
                acts.append(('hold', u, os.path.join(HOLD, 'duplicates'), 'duplicate (no lyrics)'))
            else:
                acts.append(('hold', u, os.path.join(HOLD, 'no-lyrics' if u.kind == 'nolyrics' else 'orphans'),
                             u.kind))
    # canonical artist-folder casing: most common spelling wins
    spell = collections.defaultdict(collections.Counter)
    for u in playable:
        if u.parsed:
            fn = folder_name(u.parsed[0])
            spell[loose(fn)][fn] += 1
    canon = {k: _best(c) for k, c in spell.items()}
    aspell = collections.defaultdict(collections.Counter)
    for u in playable:
        if u.parsed:
            aspell[loose(u.parsed[0])][u.parsed[0]] += 1
    acanon = {k: _best(c) for k, c in aspell.items()}
    for u in playable:  # 'Abba' and 'ABBA' become one spelling: the common one, or the folder's
        if u.parsed:
            a = acanon[loose(u.parsed[0])]
            fc = canon.get(loose(folder_name(a)))
            if fc and loose(a) == loose(fc):
                a = fc
            u.parsed = (a,) + tuple(u.parsed[1:])
    # people in collaborations take their own spelling: '3oh!3 & Neon Hitch' -> '3OH!3 & Neon Hitch'
    solo = {}
    for u in playable:
        if u.parsed and len(MEMBER_SEP.split(u.parsed[0])) == 1:
            solo.setdefault(member_key(u.parsed[0]), u.parsed[0])
    for u in playable:
        if u.parsed:
            bits = MEMBER_SEP.split(u.parsed[0])
            if len(bits) > 1:
                bits[::2] = [solo.get(member_key(b), b) for b in bits[::2]]
                u.parsed = (''.join(bits),) + tuple(u.parsed[1:])
    for u in playable:
        if u.parsed:
            u.key = song_key(u.parsed[0], u.parsed[1])
    groups = collections.defaultdict(list)
    for u in playable:
        if u.parsed:
            groups[u.key].append(u)
        else:
            dest = os.path.join(LIB, UNSORTED)
            if os.path.normpath(u.dir) != os.path.normpath(dest):
                acts.append(('move', u, dest, 'unparseable'))
    taken = set()
    for key, us in groups.items():
        if len(us) > 1:
            us.sort(key=_rank)
        keep = us[0]
        for d in us[1:]:
            acts.append(('hold', d, os.path.join(HOLD, 'duplicates'), 'duplicate of ' + keep.stem))
        a, t, b = keep.parsed
        name = build_name(a, t, b)
        d = _target_dir(a, canon)
        base, n = name, 2
        while os.path.join(d, name).casefold() in taken:
            name = f"{base} ({n})"
            n += 1
        taken.add(os.path.join(d, name).casefold())
        if os.path.normpath(keep.dir) != os.path.normpath(d) or keep.stem != name:
            acts.append(('rename', keep, (d, name), ''))
    return acts


def mkdirs(d):
    if not os.path.isdir(d):
        os.makedirs(d, exist_ok=True)
        try:
            os.chown(d, 99, 100)
            os.chmod(d, 0o777)
        except OSError:
            pass


def _mv(src, dst):
    mkdirs(os.path.dirname(dst))
    if os.path.exists(dst) and os.path.normcase(src) != os.path.normcase(dst):
        root, ext = os.path.splitext(dst)
        dst = f"{root}.{int(time.time())}{ext}"
    try:
        os.rename(src, dst)
    except OSError:
        shutil.move(src, dst)
    return dst


def execute(acts, log, on_hold=None, stop=None):
    """Apply actions. log(op, src, dst, info). on_hold(unit, kind, held_paths). Returns counters."""
    c = collections.Counter()
    for op, x, dest, info in acts:
        if stop and stop():
            break
        try:
            if op == 'delete':
                os.remove(x)
                log('delete', x, None, info)
            elif op in ('move', 'hold'):
                held = {}
                for e, p in x.files.items():
                    held[e] = _mv(p, os.path.join(dest, os.path.basename(p)))
                    if op == 'hold':
                        os.utime(held[e])  # retention clock starts when it's set aside
                    log(op, p, held[e], info)
                if op == 'hold' and on_hold:
                    on_hold(x, info, held)
            elif op == 'rename':
                d, name = dest
                for e, p in x.files.items():
                    np_ = os.path.join(d, name + e)
                    if os.path.normpath(p) != os.path.normpath(np_):
                        if os.path.normcase(p) == os.path.normcase(np_):  # case-only rename
                            tmp = p + '.kktmp'
                            os.rename(p, tmp)
                            p = tmp
                        _mv(p, np_)
                        log('rename', p, np_, info)
            c[op if op != 'hold' else 'hold:' + info.split(' ')[0]] += 1
        except Exception as ex:  # keep going; report
            c['error'] += 1
            log('error', getattr(x, 'main', x), None, f'{op}: {ex}')
    # tidy empty folders
    for root, dirs, files in os.walk(LIB, topdown=False):
        if root != LIB and not os.listdir(root):
            try:
                os.rmdir(root)
            except OSError:
                pass
    return c


def summarize(acts):
    save_bitrates()
    c = collections.Counter()
    for op, x, dest, info in acts:
        c[op if op != 'hold' else 'hold:' + info.split(' ')[0]] += 1
    return dict(c)


def library_index(units):
    """song_key -> display name, for 'do we already have it' checks."""
    idx = {}
    for u in units:
        if u.kind in ('video', 'cdg', 'zip') and u.parsed:
            idx[u.key] = f"{u.parsed[0]} - {u.parsed[1]}"
    return idx


def purge_holding(days, log):
    cutoff = time.time() - days * 86400
    n = 0
    for sub in ('duplicates', 'orphans', 'removed', 'replaced'):
        d = os.path.join(HOLD, sub)
        if not os.path.isdir(d):
            continue
        for root, dirs, files in os.walk(d, topdown=False):
            for f in files:
                p = os.path.join(root, f)
                try:
                    if os.stat(p).st_mtime < cutoff and os.stat(p).st_ctime < cutoff:
                        os.remove(p)
                        n += 1
                except OSError:
                    pass
            if root != d:
                try:
                    os.rmdir(root)  # only succeeds once empty
                except OSError:
                    pass
    if n:
        log('purge', HOLD, None, f'{n} held files older than {days} days')
    return n

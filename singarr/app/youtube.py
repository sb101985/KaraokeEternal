"""YouTube search/match/download for karaoke videos (yt-dlp)."""
import math
import os
import re
import json
import shutil
import subprocess
import threading
from names import tokens, clean_part, strip_junk

HOLD = os.environ.get('HOLDING', '/holding')
# YouTube sign-in: a cookies.txt (Netscape format) exported from a browser signed in to a spare account.
# yt-dlp reads it on every call and writes refreshed values back, which keeps the sign-in alive longer.
COOKIES = os.path.join(os.environ.get('DATA', '/data'), 'youtube-cookies.txt')
# Bot-check token helper (bgutil-ytdlp-pot-provider); answers YouTube's "PO token" check without an account
POT_URL = os.environ.get('POT_URL', '')
# Send YouTube traffic through a VPN's HTTP proxy (gluetun) so YouTube doesn't see Viper's home address
YT_PROXY = os.environ.get('YT_PROXY', '')
BOT_RE = re.compile(r"confirm you.?re not a bot|Sign in to confirm|HTTP Error 429|This content isn.?t available, try again later"
                    r"|HTTP Error 403|page needs to be reloaded", re.I)
# The sign-in is the fallback, not the default: through the VPN, YouTube serves full-quality downloads without it,
# while a signed-in session can get its video links refused (HTTP 403). Each call goes out signed out first and
# only retries with the cookies if YouTube asks for a sign-in.
_USE = threading.local()
# An age-restricted video also says "Sign in to confirm…", but that's about the one video, not a bot check
AGE_RE = re.compile(r"confirm your age|age.?restricted|inappropriate for some users", re.I)


class BotCheck(Exception):
    """YouTube refused: it wants a sign-in or thinks this is a bot. Not the song's fault."""


class AgeRestricted(Exception):
    """This one video is age-restricted and the sign-in can't play it. Skip the video, keep downloading."""


def signed_in():
    """True if the cookies file holds a YouTube/Google sign-in (not just consent cookies)."""
    try:
        with open(COOKIES, encoding='utf-8', errors='ignore') as f:
            names = {ln.split('\t')[5] for ln in f if ln.count('\t') >= 6 and not ln.startswith('# ')}
        return bool(names & {'LOGIN_INFO', 'SAPISID', '__Secure-3PSID', '__Secure-1PSID', 'SID'})
    except OSError:
        return False


def _auth(o):
    if YT_PROXY:
        o['proxy'] = YT_PROXY
    if getattr(_USE, 'cookies', False) and os.path.exists(COOKIES):
        o['cookiefile'] = COOKIES
    if POT_URL:
        o.setdefault('extractor_args', {})['youtubepot-bgutilhttp'] = {'base_url': [POT_URL]}
    return o


def _bot_guard(fn):
    def wrap(*a, **kw):
        try:
            try:
                return fn(*a, **kw)
            except Exception as e:
                if not (BOT_RE.search(str(e)) and signed_in() and not getattr(_USE, 'cookies', False)):
                    raise
                _USE.cookies = True  # signed out was refused: try once more with the sign-in
                try:
                    return fn(*a, **kw)
                finally:
                    _USE.cookies = False
        except Exception as e:
            if AGE_RE.search(str(e)):
                raise AgeRestricted('That YouTube video is age-restricted and can\'t be downloaded — pick another version') from None
            if BOT_RE.search(str(e)):
                raise BotCheck(str(e).split('\n')[0][:300]) from None
            raise
    wrap.__name__ = fn.__name__
    return wrap

DEFAULT_TRUSTED = [
    # channel name contains -> brand label used in the filename
    ['Sing King', 'Sing King'],
    ['KaraFun', 'KaraFun'],
    ['Zoom Karaoke', 'Zoom Karaoke'],
    ['Stingray Karaoke', 'Stingray'],
    ['Karaoke Version', 'Karaoke Version'],
    ['Sunfly', 'Sunfly'],
    ['Party Tyme', 'Party Tyme'],
    ['CC Karaoke', 'CC Karaoke'],
]

NEGATIVE = re.compile(
    r'\b(cover|live|reaction|lesson|tutorial|piano|guitar|drum|drums|bass|acapella|a cappella|'
    r'vocals? only|8d|slowed|sped up|nightcore|shorts|male key|female key|lower key|higher key|'
    r'key of|\+\d|-\d semitone|semitones?|minus one|backing track only|reverb|loop|hour|1 hour|'
    r'remix|mashup|medley|duet version|parody|cifra|letra|tradução|traduction|sub español)\b', re.I)
# Sound Choice tracks are being replaced (their discs' backdrop looks bad on the player), so their
# re-uploads on other channels are never picked either
SOUND_CHOICE = re.compile(r'sound\s*choice|\bSC\s?-?\d{3,5}\b|\bSCK?\s?\d{4}', re.I)
# Downloads are capped at 720p: plenty for lyrics on a TV, and about half the size of 1080p
MAX_HEIGHT = 720
JUNK_IN_TITLE = re.compile(
    r'\s*(\|.*$|\((?:[^)]*\b(?:karaoke|instrumental|lyrics?|version|hd|4k|official|with lyrics)\b[^)]*)\)|'
    r'\[(?:[^\]]*\b(?:karaoke|instrumental|lyrics?|version|hd|4k)\b[^\]]*)\]|'
    r'\s-\s*karaoke version.*$|\bkaraoke version\b.*$|\s\*$|\bfrom zoom karaoke\b.*$)', re.I)


def trusted_brand(channel, trusted):
    ch = (channel or '').lower()
    for i, (needle, brand) in enumerate(trusted):
        if needle.lower() in ch:
            return i, brand
    return None, None


def _cov(want, have):
    w = tokens(want)
    if not w:
        return 0.0
    h = set(tokens(have))
    return sum(1 for x in w if x in h) / len(w)


def _ydl(extra=None):
    import yt_dlp
    o = {'quiet': True, 'no_warnings': True, 'noprogress': True, 'skip_download': True,
         'extract_flat': 'in_playlist', 'socket_timeout': 30}
    if extra:
        o.update(extra)
    return yt_dlp.YoutubeDL(_auth(o))


@_bot_guard
def search(query, n=20):
    with _ydl() as y:
        info = y.extract_info(f"ytsearch{n}:{query}", download=False)
    out = []
    for e in info.get('entries') or []:
        if not e or not e.get('id'):
            continue
        out.append({'id': e['id'], 'title': e.get('title') or '', 'channel': e.get('channel') or e.get('uploader') or '',
                    'duration': e.get('duration') or 0, 'views': e.get('view_count') or 0,
                    'thumb': f"https://i.ytimg.com/vi/{e['id']}/mqdefault.jpg"})
    return out


def parse_video_title(vt, channel, want_artist=None):
    """Return (artist, title) from a karaoke video title."""
    s = vt
    s = re.sub(r'^\s*karaoke\s*[:\-|]?\s*', '', s, flags=re.I)
    for _ in range(3):
        s = JUNK_IN_TITLE.sub('', s).strip()
    s = re.sub(r'\s*[-–—]\s*$', '', s).strip()
    parts = re.split(r'\s+[-–—]\s+', s, maxsplit=1)
    if len(parts) < 2:
        return None
    a, b = parts[0], parts[1]
    title_first = 'karafun' in channel.lower() or 'karaoke version' in channel.lower()
    if want_artist:
        title_first = _cov(want_artist, b) > _cov(want_artist, a)
    artist, title = (b, a) if title_first else (a, b)
    artist = re.sub(r'\s+karaoke$', '', artist.strip(), flags=re.I) or artist  # channel-style 'Tommy Tutone karaoke'
    artist, title = clean_part(artist), clean_part(strip_junk(title))
    if not artist or not title:
        return None
    return artist, title


def score(e, artist, title, trusted):
    vt = e['title']
    pri, brand = trusted_brand(e['channel'], trusted)
    tc, ac = _cov(title, vt), _cov(artist, vt)
    neg = NEGATIVE.search(vt)
    if neg and re.search(re.escape(neg.group(0)), title, re.I):
        neg = None  # the song itself is called that (e.g. a Remix requested)
    karaoke = bool(re.search(r'karaoke|instrumental|sing along', vt + ' ' + e['channel'], re.I))
    s = 30 * tc + 20 * ac + (10 if karaoke else -25)
    if pri is not None:
        s += 40 - 2 * pri
    if neg:
        s -= 40
    sc = bool(SOUND_CHOICE.search(vt + ' ' + (e['channel'] or '')))
    if sc:
        s -= 60
    if not (60 <= (e['duration'] or 200) <= 900):
        s -= 40
    s += min(5, math.log10((e['views'] or 0) + 1))
    ok_len = 60 <= (e['duration'] or 200) <= 900
    auto = pri is not None and tc >= 0.8 and ac >= 0.5 and karaoke and not neg and ok_len and not sc
    # other channels: only real karaoke videos (lyrics on screen) that clearly match
    if not auto and pri is None and not neg and not sc and ok_len and tc >= 0.9 and ac >= 0.5 \
            and re.search(r'karaoke', vt, re.I) \
            and not re.search(r'instrumental|no lyrics|without lyrics|backing track|lyrics? video|cover', vt, re.I):
        auto = 'other'
    return round(s, 1), auto, brand


def find_song(artist, title, trusted, allow_other=True, skip=()):
    """Return (best_auto or None, ranked candidates). Videos in skip (age-restricted) are left out."""
    res = search(f"{artist} {title} karaoke", 20)
    ranked = []
    for e in res:
        if e['id'] in skip:
            continue
        s, auto, brand = score(e, artist, title, trusted)
        e.update(score=s, auto=auto, brand=brand)
        ranked.append(e)
    ranked.sort(key=lambda x: -x['score'])
    # a trusted channel first; otherwise the best clear match from any karaoke channel
    best = next((e for e in ranked if e['auto'] is True), None) \
        or (next((e for e in ranked if e['auto'] == 'other'), None) if allow_other else None)
    return best, [e for e in ranked if e['score'] > 20][:8]


def find_artist_songs(artist, trusted, n=40, allow_other=True, skip=()):
    """Karaoke videos by an artist: [(artist, title, entry)], trusted channels first. Videos in skip are left out."""
    res = [e for e in search(f"{artist} karaoke", n) if e['id'] not in skip]
    res.sort(key=lambda e: trusted_brand(e['channel'], trusted)[0] is None)  # trusted ones first
    out, seen = [], set()
    for e in res:
        pri, brand = trusted_brand(e['channel'], trusted)
        if NEGATIVE.search(e['title']) or SOUND_CHOICE.search(e['title'] + ' ' + (e['channel'] or '')) \
                or not (60 <= (e['duration'] or 200) <= 900):
            continue
        if pri is None and not (allow_other and re.search(r'karaoke', e['title'], re.I)
                                and not re.search(r'instrumental|no lyrics|without lyrics|backing track|lyrics? video|cover',
                                                  e['title'], re.I)):
            continue
        p = parse_video_title(e['title'], e['channel'], artist)
        if not p:
            continue
        a, t = p
        if _cov(artist, a) < 0.8 or _cov(a, artist) < 0.6:
            continue
        k = ' '.join(tokens(t))
        if k in seen:
            continue
        seen.add(k)
        e['brand'] = brand
        out.append((a, t, e))
    return out


def _probe(path):
    try:
        r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,height',
                            '-of', 'json', path], capture_output=True, text=True, timeout=60)
        st = json.loads(r.stdout).get('streams', [])
        out = {s['codec_type']: s['codec_name'] for s in st}
        out['height'] = max((s.get('height') or 0 for s in st if s['codec_type'] == 'video'), default=0)
        return out
    except Exception:
        return {}


@_bot_guard
def _check_once():
    with _ydl({'extract_flat': False}) as y:
        y.extract_info('https://www.youtube.com/watch?v=YsDNmRF-E1c', download=False)


def check():
    """Try one known karaoke video without downloading it. Returns (ok, message)."""
    try:
        _check_once()
        return True, 'YouTube answered normally'
    except Exception as e:
        msg = str(e).split('\n')[0]
        return False, ('YouTube is still asking to sign in' if BOT_RE.search(msg) else msg[:300])


@_bot_guard
def download(video_id, dest_path, log=None, progress=None):
    """Download a video as H.264/AAC MP4 to dest_path (without extension). Returns final path."""
    import yt_dlp
    inc = os.path.join(HOLD, 'incoming')
    os.makedirs(inc, exist_ok=True)
    opts = {
        'quiet': True, 'no_warnings': True, 'noprogress': True,
        'format': f'bv*[vcodec^=avc1][height<={MAX_HEIGHT}]+ba[acodec^=mp4a]/b[ext=mp4][vcodec^=avc1][height<={MAX_HEIGHT}]'
                  f'/bv*[height<={MAX_HEIGHT}]+ba/b[height<={MAX_HEIGHT}]/b',
        'merge_output_format': 'mp4', 'outtmpl': os.path.join(inc, '%(id)s.%(ext)s'),
        'retries': 5, 'fragment_retries': 5, 'concurrent_fragment_downloads': 4, 'socket_timeout': 30,
        'overwrites': True,
    }
    _auth(opts)
    if progress:  # progress(dict): status, downloaded_bytes, total_bytes, speed, eta
        opts['progress_hooks'] = [progress]
    with yt_dlp.YoutubeDL(opts) as y:
        info = y.extract_info(f"https://www.youtube.com/watch?v={video_id}", download=True)
        fn = y.prepare_filename(info)
    if not os.path.exists(fn):
        fn = os.path.splitext(fn)[0] + '.mp4'
    if progress:
        progress({'status': 'converting'})
    codecs = _probe(fn)
    final_tmp = os.path.join(inc, video_id + '.final.mp4')
    if codecs.get('video') == 'h264' and codecs.get('audio') in ('aac', None) and codecs.get('height', 0) <= MAX_HEIGHT:
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', fn, '-c', 'copy', '-movflags', '+faststart',
                        final_tmp], check=True, timeout=600)
        os.remove(fn)
    else:  # another codec, or only a bigger size was offered: re-encode at 720p at most
        if log:
            log('transcode', fn, None, json.dumps(codecs))
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', fn, '-vf', f"scale=-2:'min({MAX_HEIGHT},ih)'",
                        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p',
                        '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', final_tmp], check=True, timeout=3600)
        os.remove(fn)
    from organizer import mkdirs
    mkdirs(os.path.dirname(dest_path))
    out = dest_path + '.mp4'
    shutil.move(final_tmp, out)
    try:
        os.chown(out, 99, 100)
        os.chmod(out, 0o666)
    except OSError:
        pass
    return out

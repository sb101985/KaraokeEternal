"""Filename parsing / normalization for the karaoke library."""
import re
import unicodedata

AUDIO = {'.mp3', '.m4a'}
VIDEO = {'.mp4'}
SIDECAR = {'.cdg', '.mcg'}
MEDIA = AUDIO | VIDEO | SIDECAR | {'.zip'}
JUNK_EXT = {'.ogg', '.png', '.afpk', '.txt', '.xml', '.sqlite', '.torrent', '.docx', '.doc',
            '.jpg', '.jpeg', '.nfo', '.db', '.ini', '.url', '.sfv', '.md5', '.m3u', '.pls',
            '.log', '.pdf', '.rtf', '.htm', '.html', '.part', '.ytdl', '.tmp'}
KEEP_NAMES = {'_kes.v2.json', '_kes.v2.json5'}

BRAND_FIX = {
    'karaoke': 'Karaoke', 'karoke': 'Karaoke', '[karaoke': 'Karaoke', 'karaoke version': 'Karaoke',
    'z karaoke': 'Z Karaoke', 'zoom': 'Zoom Karaoke', 'zoom karaoke': 'Zoom Karaoke',
}
# brands ranked best-first when choosing which copy of a song to keep
BRAND_RANK = ['Sing King', 'KaraFun', 'Zoom Karaoke', 'Z Karaoke', 'Sunfly', 'Sound Choice',
              'Chartbuster', 'Stingray', 'Karaoke Version', 'Party Tyme', 'CC Karaoke', 'Karaoke']

EDIT_TAGS = re.compile(
    r'\((?:[^)]*\b(?:radio edit|radio version|album version|single version|explicit|clean|'
    r'edit|remaster(?:ed)?|karaoke version|instrumental version|with backing vocals|'
    r'without backing vocals|no backing vocals|backing vocals|bv|official)\b[^)]*)\)', re.I)

SMALL = {'a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'of', 'at', 'by', 'to', 'in',
         'on', 'up', 'as', 'is', 'vs', 'vs.', 'feat.', 'ft.', 'de', 'la', 'le', 'el', 'n'}


COMMON2 = {'me', 'my', 'on', 'in', 'up', 'we', 'us', 'it', 'is', 'be', 'do', 'go', 'so', 'no', 'oh', 'ok',
           'hi', 'to', 'of', 'an', 'at', 'by', 'or', 'as', 'if', 'he', 'la', 'da', 'yo', 'ya', 'am', 'ah', 'eh'}


def smart_title(s):
    words = s.split(' ')
    out = []
    for i, w in enumerate(words):
        lw = w.lower()
        if w.isupper() and (any(c.isdigit() for c in w) or (len(w) == 2 and lw not in COMMON2)):
            out.append(w)  # acronyms/numerals stay as written: 10 CC, UB40, U2
        elif i and lw in SMALL:
            out.append(lw)
        elif re.fullmatch(r"[ivxlc]+", lw) and len(lw) <= 4 and lw not in {'i', 'cc', 'civil', 'cliv'}:
            out.append(w.upper() if lw != 'i' else 'I')
        else:
            out.append(lw[:1].upper() + lw[1:])
    return ' '.join(out)


def fix_case(s):
    letters = [c for c in s if c.isalpha()]
    if len(letters) >= 4 and all(c.islower() for c in letters):
        return smart_title(s)
    if len(letters) >= 4 and all(c.isupper() for c in letters) and len(s.split()) >= 2:
        return smart_title(s)
    return s


def clean_part(s):
    s = s.replace('`', "'").replace('´', "'").replace('’', "'").replace('‘', "'")
    s = s.replace('“', '"').replace('”', '"')
    s = re.sub(r'\s{3,}', ' & ', s)          # "Brooks   Dunn" -> "Brooks & Dunn" (lost ampersand)
    s = re.sub(r'\s+', ' ', s).strip(' .-_')
    s = re.sub(r'\b(?:ft\.?|feat\.?|featuring)\s+', 'feat. ', s, flags=re.I)
    s = re.sub(r'\s+&\s+', ' & ', s)
    s = s.replace('/', '-')
    s = re.sub(r'[\\:*?"<>|]', '', s)       # filesystem/SMB-hostile characters
    return fix_case(s).strip()


def parse_stem(stem):
    """'001.ABBA - Chiquitita [Z Karaoke]' -> ('ABBA', 'Chiquitita', 'Z Karaoke'). None if unparseable."""
    s = unicodedata.normalize('NFC', stem).strip()
    s = s.replace('_', ' ') if ' ' not in s else s
    brand = None
    m = re.search(r'\s*\[+([^\]]*)\]?\s*$', s)
    if m and m.group(1).strip():
        brand = m.group(1).strip()
        s = s[:m.start()]
    else:
        m = re.search(r'\s*\(\s*(karaoke(?: version)?|instrumental|zoom karaoke|sunfly)\s*\)\s*$', s, re.I)
        if m:
            brand = 'Karaoke'
            s = s[:m.start()]
    s = re.sub(r'(\s*\[(?:karaoke|kar|instrumental|mp3|cdg|hd)[^\]]*\])+\s*$', '', s, flags=re.I)  # extra tags
    if brand:
        brand = BRAND_FIX.get(brand.lower(), brand)
        brand = clean_part(brand)
    m = re.match(r'^\d{2,4}\s*[.]\s*(.+)$', s) or re.match(r'^\d{2,4}\s*[-_]\s+(.+)$', s)
    if m and ' - ' in m.group(1):
        s = m.group(1)
    # disc/track codes in front: 'VSPH01-101 - 10CC - I'm Not in Love', 'SC8123-04 - ...', 'ZKL019-24 - ...'
    m = re.match(r'^([A-Z]{2,6}\s?\d{1,5}[A-Z]?(?:[-_.]\d{1,3})?)\s*-\s+(.+)$', s)
    if m and ' - ' in m.group(2) and not re.fullmatch(r'[A-Z]{2,4}\d{1,3}', m.group(1)):
        s = m.group(2)
    if ' - ' not in s:
        if s.count('-') == 1:
            a, t = s.split('-')
        else:
            return None
    else:
        a, t = s.split(' - ', 1)
    a = re.sub(r'^\s*[\[(]\s*([^\[\]()]+?)\s*[\])]\s*$', r'\1', a)  # '[traditional]' -> 'traditional'
    a, t = clean_part(a), clean_part(t)
    if not a or not t:
        return None
    return a, t, brand



# Baylor Lab: uploader clutter in karaoke video titles ("- Karaoke - With Backing Vocals", "KARAOKE",
# "with Lyrics On Screen", "(KY.88281)", "(1994)"), so new downloads get plain song names. The Baylor Lab
# Karaoke parser ignores the same things in older file names, which are left as they are.
_JUNK_SEG = re.compile(r'\bkaraoke\b|\blyrics?\b|^\s*hd\s*$|^\s*[A-Z]{2,5}[ .-]?\d{2,6}\s*$|^\s*instrumental\s*$|'
                       r'^\s*lead vocals? removed\s*$', re.I)

def strip_junk(title):
    t = title or ''
    t = re.sub(r'\s*(?:[-–—]\s*|[(\[{]\s*)?\b(?:without|no|w/o|w-o)\s+(?:some\s+)?backing vocals\b\s*[)\]}]?', '', t, flags=re.I)
    t2 = re.sub(r'\s*(?:[-–—]\s*|[(\[{]\s*)?(?:\+\s*|\b)(?:(?:with|w/|w-)\s*(?:some\s+)?backing vocals\b|'
                r'backing vocals(?=\s*[)\]}]))\s*[)\]}]?', '', t, flags=re.I)
    bv = t2 != t
    t = t2
    t = re.sub(r'\s*[(\[{][^()\[\]{}]*(?:karaoke|\blyrics?\b|\binstrumental\b|\bw[-/ ]+video background\b|\bhd\b|'
               r'\bhq(?: audio)?\b|\b4k\b|\bofficial (?:music )?(?:video|audio|lyric video)\b)[^()\[\]{}]*[)\]}]', '', t, flags=re.I)
    t = re.sub(r'\s*\((?=[^)]*\d)[A-Z]{2,5}[ .-]?\d{2,6}\)', '', t)
    t = re.sub(r'\s*\((?:19|20)\d{2}\)', '', t)
    segs = [re.sub(r'^(?:feat\.?|ft\.?|featuring)\s+(.+)$', r'(feat. \1)', s, flags=re.I)
            for s in re.split(r'\s+[-–—]\s+', t)]
    keep = [s for s in segs if not _JUNK_SEG.search(s)]
    if keep:
        t = ''.join((' ' + s) if i and s.startswith('(') else ((' - ' if i else '') + s) for i, s in enumerate(keep))

    def strip(s, pat, fl=re.I):
        r = re.sub(pat, '', s, flags=fl).strip()
        return r or s
    t = strip(t, r'\s+with lyrics\b.*$')
    t = strip(t, r'\s*(?:[•|:–—-]\s*)?\bkaraoke(?: version| official)?\s*$')
    t = strip(t, r'\s+HD$', 0)
    t = re.sub(r'\s*[-–—•|]\s*$', '', t)
    t = re.sub(r'\s{2,}', ' ', t).strip()
    if bv and 'backing vocals' not in t.lower():
        t += ' (With Backing Vocals)'
    return t or title

def main_artist(artist):
    a = re.split(r'\s+(?:feat\.|ft\.|featuring|vs\.?)\s+', artist, maxsplit=1, flags=re.I)[0]
    return a.strip() or artist


def folder_name(artist):
    a = main_artist(artist)
    a = re.sub(r'[\\/:*?"<>|]', '', a).strip(' .')
    return a or 'Unknown'


def build_name(artist, title, brand):
    return f"{artist} - {title}" + (f" [{brand}]" if brand else '')


def _n(s):
    s = unicodedata.normalize('NFKD', s.lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    s = s.replace('&', ' and ')
    s = re.sub(r"'", '', s)
    s = re.sub(r'[^a-z0-9]+', ' ', s)
    s = re.sub(r'^(the|a|an) ', '', s.strip())
    return re.sub(r'\s+', ' ', s).strip()


# the separators between people in a credit: 'A & B', 'A and B', 'A x B', 'A, B', 'A feat. B'
MEMBER_SEP = re.compile(r'(\s+(?:feat\.?|ft\.?|featuring|&|and|x|\+|with|vs\.?)\s+|\s*,\s*)', re.I)


def member_key(name):
    """loose() for one person/act in a credit; 'Ke$ha' and 'Kesha' compare equal."""
    return loose(name.replace('$', 's'))


def song_key(artist, title):
    """Same song, however the credit is written: 'A & B', 'B and A' and 'a & b' all match.
    Featured artists don't count ('A feat. B' is A's song)."""
    a = re.split(r'\s+(?:feat\.?|ft\.?|featuring)\s+', artist, maxsplit=1, flags=re.I)[0]
    members = sorted({member_key(m) for m in MEMBER_SEP.split(a)[::2] if member_key(m)})
    t = EDIT_TAGS.sub('', title)
    t = re.split(r'\s+(?:feat\.|ft\.|featuring)\s+', t, maxsplit=1, flags=re.I)[0]
    t = re.sub(r'\(\s*\)', '', t)
    t = re.sub(r'^(.+?),\s+(?:a|an|the)$', r'\1', t.strip(), flags=re.I)  # 'Letter, The' = 'The Letter'
    return '+'.join(members) + '|' + loose(t)


def loose(s):
    """'The 10 CC' and '10cc' compare equal."""
    return _n(s).replace(' ', '')


def tokens(s):
    return [w for w in _n(s).split() if w not in {'and', 'feat', 'ft'}]


def brand_rank(brand):
    if not brand:
        return len(BRAND_RANK) + 1
    b = brand.lower()
    for i, x in enumerate(BRAND_RANK):
        if x.lower() == b or x.lower() in b:
            return i
    return len(BRAND_RANK)


def fs_safe(name):
    """Make an outside spelling (e.g. MusicBrainz) safe and typeable in a filename."""
    s = unicodedata.normalize('NFC', name)
    s = re.sub('[\u2010\u2011\u2012\u2013\u2014\u2212]', '-', s)
    s = s.replace('\u2019', "'").replace('\u2018', "'").replace('\u201c', '"').replace('\u201d', '"').replace('\u2026', '...')
    s = s.replace('/', '-')
    s = re.sub(r'[\\:*?"<>|]', '', s)
    return re.sub(r'\s+', ' ', s).strip(' .')

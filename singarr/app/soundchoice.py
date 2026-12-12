"""Recognize Sound Choice CD+G tracks.

Their file names don't say who made them (bulk imports renamed everything "[Karaoke]"), but the discs
all start the same way: the "KEY OF … / TIME … / MEASURE INTRODUCTION" card drawn on a dark grey
screen. The first colour tables a Sound Choice disc loads give that away: colour 0 is #111 (the grey)
and colour 8 is #ccc (#a0f on some discs). Checked against rendered frames of the library in Dec 2026:
every match was a Sound Choice disc, and the few other #111 openers (another brand's title cards) have
a different colour 8.
"""
SECS = 10                      # the colour tables load in the first second; a little slack
_NBYTES = 300 * 24 * SECS      # 300 packets of 24 bytes per second


def _color(b0, b1):
    r = (b0 >> 2) & 0xF
    g = ((b0 & 3) << 2) | ((b1 >> 4) & 3)
    b = b1 & 0xF
    return (r << 8) | (g << 4) | b


def first_palettes(data):
    """(colour 0 of the first low table, colour 8 of the first high table); None where not loaded."""
    lo = hi = None
    for i in range(0, len(data) - 23, 24):
        if data[i] & 0x3F != 9:
            continue
        ins = data[i + 1] & 0x3F
        if ins == 30 and lo is None:
            lo = _color(data[i + 4] & 0x3F, data[i + 5] & 0x3F)
        elif ins == 31 and hi is None:
            hi = _color(data[i + 4] & 0x3F, data[i + 5] & 0x3F)
        if lo is not None and hi is not None:
            break
    return lo, hi


def is_sound_choice(path):
    with open(path, 'rb') as f:
        data = f.read(_NBYTES)
    lo, hi = first_palettes(data)
    return lo == 0x111 and hi in (0xCCC, 0xA0F)

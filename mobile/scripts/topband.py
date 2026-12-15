# b109: what the top rows of an emulator screenshot show (the status-bar area), for the phone-check log.
import sys, zlib, struct
from collections import Counter
d = open(sys.argv[1], 'rb').read(); assert d[:8] == b'\x89PNG\r\n\x1a\n'
w, h, bd, ct = struct.unpack('>IIBB', d[16:26]); i, idat = 8, b''
while i < len(d):
    n, t = struct.unpack('>I4s', d[i:i + 8]); idat += d[i + 8:i + 8 + n] if t == b'IDAT' else b''; i += 12 + n
raw = zlib.decompress(idat); bpp = 4 if ct == 6 else 3; stride = w * bpp; rows = []; prev = bytearray(stride)
for y in range(min(h, 64)):
    f = raw[y * (stride + 1)]; line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
    for x in range(stride):
        a = line[x - bpp] if x >= bpp else 0; b = prev[x]; c = prev[x - bpp] if x >= bpp else 0
        if f == 1: line[x] = (line[x] + a) & 255
        elif f == 2: line[x] = (line[x] + b) & 255
        elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
        elif f == 4:
            p = a + b - c; pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
    rows.append(line); prev = line
for y in range(0, len(rows), 4):
    rc = Counter(tuple(v // 16 * 16 for v in rows[y][x * bpp:x * bpp + 3]) for x in range(0, w, 2))
    print(f"  {sys.argv[2] if len(sys.argv) > 2 else ''} row {y}: " + ", ".join(f"#{c[0]:02X}{c[1]:02X}{c[2]:02X} {round(100 * n / sum(rc.values()))}%" for c, n in rc.most_common(3)))

#!/usr/bin/env python3
"""Losslessly cut the end off a WebM clip (no re-encode): python3 trim-webm.py in.webm out.webm seconds
Keeps every frame before `seconds`, rewrites the duration, and rebuilds the seek index."""
import struct, sys

def rd_id(b, p):
    n = 1; m = 0x80
    while not b[p] & m: n += 1; m >>= 1
    return b[p:p+n], p + n
def rd_size(b, p):
    n = 1; m = 0x80
    while not b[p] & m: n += 1; m >>= 1
    v = b[p] & (m - 1)
    for x in b[p+1:p+n]: v = v << 8 | x
    return (None if v == (1 << 7*n) - 1 else v), p + n
def kids(b, p, end):
    while p < end:
        i, q = rd_id(b, p); s, d = rd_size(b, q)
        e = end if s is None else d + s
        yield i.hex(), b[d:e]; p = e
def el(i, data): return bytes.fromhex(i) + (len(data) | 1 << 56).to_bytes(8, 'big') + data
def uint(v): return v.to_bytes(max(1, (v.bit_length() + 7) // 8), 'big')

src, dst, cut = sys.argv[1], sys.argv[2], float(sys.argv[3])
b = open(src, 'rb').read()
top = dict(kids(b, 0, len(b))); seg = list(kids(top['18538067'], 0, len(top['18538067'])))
info = next(d for i, d in seg if i == '1549a966'); tracks = next(d for i, d in seg if i == '1654ae6b')
scale = next((int.from_bytes(d, 'big') for i, d in kids(info, 0, len(info)) if i == '2ad7b1'), 1000000)
limit = cut * 1e9 / scale
clusters, last, frames = [], 0, 0
for i, d in seg:
    if i != '1f43b675': continue
    tc = 0; keep = []; key = False
    for j, x in kids(d, 0, len(d)):
        if j == 'e7': tc = int.from_bytes(x, 'big'); keep.append(el(j, x)); continue
        blk = x if j == 'a3' else next((y for k, y in kids(x, 0, len(x)) if k == 'a1'), None) if j == 'a0' else None
        if blk is None: continue
        _, q = rd_size(blk, 0); t = tc + struct.unpack('>h', blk[q:q+2])[0]
        if t >= limit: continue
        if len(keep) == 1: key = j == 'a3' and bool(blk[q+2] & 0x80)
        keep.append(el(j, x)); last = max(last, t); frames += 1
    if len(keep) > 1: clusters.append((tc, key, el('1f43b675', b''.join(keep))))
dur = last + 1e9 / scale / 30
info = b''.join(el(i, struct.pack('>d', dur) if i == '4489' else d) for i, d in kids(info, 0, len(info)) if i != 'ec')
head = el('1549a966', info) + el('1654ae6b', tracks)
def cues(base):
    out, pos = b'', base
    for tc, key, c in clusters:
        if key: out += el('bb', el('b3', uint(tc)) + el('b7', el('f7', b'\x01') + el('f1', pos.to_bytes(8, 'big'))))
        pos += len(c)
    return el('1c53bb6b', out)
base = len(head) + len(cues(0))
body = head + cues(base) + b''.join(c for *_, c in clusters)
open(dst, 'wb').write(el('1a45dfa3', top['1a45dfa3']) + el('18538067', body))
print(f'{dst}: {frames} frames, {dur*scale/1e9:.3f}s, {len(clusters)} clusters, keyframe clusters {sum(k for _, k, _ in clusters)}')

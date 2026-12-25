"""Rebuild the playable roofscape from the original compressed NYC survey.

Use Python 3.12+, Shapely 2.2 and NumPy. From the project root run
    git archive feedff14 src/terrain.json public/nyc | tar -x -C /path/to/input
    python tools/city_blocks.py /path/to/input
The input must be separate from the output. All distances here are in
survey decimetres. No GIS work or dependencies are needed at game time.
"""
import json
import struct
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely as g

source = Path(sys.argv[1]).resolve()
if source == Path.cwd() or not (source / 'src/terrain.json').is_file():
    raise SystemExit('Pass the directory containing the unmodified survey')


def zone(records, manhattan=False):
    if not records:
        return []
    # Keep towers, civic sites and main battle roofs in their surveyed positions.
    # Group neighbouring small homes before opening the side yards. Shrinking
    # every house independently produced narrow, unusable slots along each row.
    h = np.array([r[0] for r in records])
    counts = np.array([len(r[1]) // 2 for r in records])
    xy = np.concatenate([r[1] for r in records]).reshape(-1, 2)
    polys = g.polygons(g.linearrings(xy, indices=np.repeat(np.arange(len(h)), counts)))
    polys = g.buffer(polys, 0)
    areas = g.area(polys)
    bounds = g.bounds(polys)
    lo = bounds[:, :2].copy()
    hi = bounds[:, 2:].copy()
    groups = np.arange(len(h))
    # Nearest party walls first. A bounded run preserves cross streets and
    # courtyards, unlike taking a union of a whole neighbourhood.
    candidates = np.flatnonzero((h < 16) & (areas < 13500) & (areas > 0))
    pieces = polys[candidates]
    a, b = g.STRtree(pieces).query(pieces, predicate='dwithin', distance=15)
    left, right = candidates[a[a < b]], candidates[b[a < b]]
    separation = g.distance(polys[left], polys[right])
    order = np.lexsort((right, left, np.round(separation, 3)))
    owner = defaultdict(list)
    for i, j in zip(left[order].tolist(), right[order].tolist()):
        u, v = int(groups[i]), int(groups[j])
        if u == v:
            continue
        l, r = np.minimum(lo[u], lo[v]), np.maximum(hi[u], hi[v])
        if max(r - l) > 200:
            continue
        if not owner[u]:
            owner[u].append(u)
        merged = owner.pop(v, None) or [v]
        groups[merged] = u
        owner[u].extend(merged)
        lo[u], hi[u] = l, r
    if owner:
        # Close only sub-player gaps. Mitred corners keep the survey's angles.
        expanded = g.buffer(polys, 8, join_style='mitre', mitre_limit=1.5)
        for u, ids in owner.items():
            polys[u] = g.union_all(expanded[ids]).buffer(-8, join_style='mitre')
            h[u] = max(h[ids])
    ids = np.flatnonzero(groups == np.arange(len(h)))
    parts, parents = g.get_parts(polys[ids], return_index=True)
    origin = ids[parents]
    # A pair of opposing walls steps back by up to 2.4 metres in total.
    # Narrow detached homes retain their depth. Their street frontage stays
    # on the existing site, while larger blocks leave room for a turning camera.
    heights = h[origin]
    keep = heights >= 35
    radius = np.minimum(12, np.maximum(0, (g.minimum_bounding_radius(parts) - 16) * .26))
    yards = g.buffer(parts, -radius, join_style='mitre')
    use = ~keep & (g.get_type_id(yards) == 3) & (g.area(yards) >= np.maximum(380, g.area(parts)*.44))
    recessed = np.where(use, yards, parts)
    # Prevent a single back stair or porch becoming a 30 m freestanding
    # spire when its joined roof receives the new height curve.
    opened = g.buffer(g.buffer(recessed, -11, join_style='mitre'), 11, join_style='mitre')
    # Do not join disconnected pieces across a street or a courtyard.
    continuous = (g.get_type_id(opened) == 3) & (g.get_type_id(recessed) == 3)
    clean = np.where(continuous & g.covered_by(opened, recessed) & (g.area(opened) > g.area(recessed)*.82)
                     & (g.area(recessed) > 2000), opened, recessed)
    final = g.simplify(clean, 3.5, preserve_topology=True)
    # Snap only the exterior after offsets to avoid collapsing tiny interior rings.
    borders = g.get_exterior_ring(final)
    final = g.buffer(g.transform(g.polygons(borders), np.rint), 0)
    if not np.all(g.is_valid(final)):
        raise ValueError('Invalid geometry after snapping')
    final, indices = g.get_parts(final, return_index=True)
    valid = (g.area(final) >= 195) & (g.get_type_id(final) == 3)
    final, indices = final[valid], indices[valid]
    interiors = g.get_exterior_ring(final)
    centres = g.point_on_surface(final)
    cx, cz = g.get_x(centres), g.get_y(centres)
    area = g.area(final)
    rings, owners = g.get_coordinates(interiors, return_index=True)
    rings = np.rint(rings).astype(int)
    result = []
    retained = set()
    start = 0
    for f, end in enumerate(np.cumsum(np.bincount(owners))):
        idx = indices[f]
        n = int(origin[idx])
        low = records[n][0]
        coords = rings[start:end-1].flatten().tolist()
        start = end
        if keep[idx] or (manhattan and records[n][2:] == (614, -268)):
            if n not in retained:
                result.append(records[n])
                retained.add(n)
            continue
        x, z = int(round(cx[f])), int(round(cz[f]))
        # Shorter buildings stay relatively short. Broad corners and larger
        # roofs punctuate each row, giving a second anchor over the next block.
        phase = ((x * 73856093) ^ (z * 19349663)) % 11
        # Keep apartments below high-rises but create useful changes of
        # elevation even in areas where all the survey heights were 4 m.
        if area[f] < 850:
            height = 16 + (phase % 3) * 2
        elif area[f] < 2000:
            height = 20 + (phase % 4) * 2 + min(6, low // 5 * 2)
        else:
            height = 20 + min(12, low // 3 * 2) + (phase % 4) * 2
            if phase < 4:
                height += 10
        height = max(low, min(42, height))
        result.append((height, coords, *([x, z] if manhattan else [])))
    for idx in np.flatnonzero(h >= 35):
        if idx not in retained:
            result.append(records[idx])
    return result


def bake(path):
    data = path.read_bytes()
    offset = 0
    packets, lots = [], []
    while offset < len(data):
        h, n = struct.unpack_from('<hh', data, offset)
        end = offset + 4 + n * 4
        if h > 0:
            lots.append((h, struct.unpack_from('<%dh' % (2*n), data, offset + 4)))
        else:
            packets.append(data[offset:end])
        offset = end
    for height, coords in zone(lots):
        packets.append(struct.pack('<hh%dh' % len(coords), height, len(coords)//2, *coords))
    (Path('public/nyc') / path.name).write_bytes(b''.join(packets))


if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    city = json.loads((source / 'src/terrain.json').read_text())
    lots = [(h, p, x, z) for x, z, h, *p in city['buildings']]
    city['buildings'] = [[x, z, h, *p] for h, p, x, z in zone(lots, True)]
    Path('src/terrain.json').write_text(json.dumps(city, separators=(',', ':'), ensure_ascii=False))
    print('Manhattan', len(city['buildings']), flush=True)
    with ProcessPoolExecutor(4) as pool:
        for i, _ in enumerate(pool.map(bake, sorted((source / 'public/nyc').glob('*.bin')))):
            if i % 20 == 0:
                print('District', i, flush=True)

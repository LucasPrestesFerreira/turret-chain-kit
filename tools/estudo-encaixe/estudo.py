"""Compares snap geometries for the printed-pin click with fea.py and prints a
Markdown table. Usage: python estudo.py [small|medium|large ...]

Materials: E = 2000 MPa (printed PETG). Strains do not depend on E (the pin
imposes a displacement); forces scale with E (printed PLA ~3500 MPa: ×1.75).
"""
import math, sys
from shapely.geometry import MultiPolygon
from shapely.ops import unary_union
import fea

# fraction of the pin radius by which the throat is narrower than the pin (the app's "Normal")
NORMAL = 0.22

def run(size, label, cut_fn, interf, asym=False):
    d = fea.DIMS[size]
    base, *_ = fea.plate_base(d)
    h = (2 * d['pinR'] - interf) / 2
    poly = base.difference(unary_union([fea.keyhole(d, h), cut_fn(d)]) if cut_fn else fea.keyhole(d, h))
    if poly.geom_type == 'MultiPolygon':  # keep pieces held by the walls
        keep = [g for g in poly.geoms if g.area > 10 or g.bounds[3] >= d['hw'] - d['tw'] or g.bounds[1] <= -(d['hw'] - d['tw'])]
        poly = MultiPolygon(keep) if len(keep) > 1 else keep[0]
    corner = math.sqrt(d['holeR'] ** 2 - h ** 2)
    neck = d['holeR'] + 0.8
    delta = (interf, 0.0) if asym else interf / 2
    r = fea.solve(d, poly, h, delta, [corner + 0.15, 0.5 * (corner + neck)], max_area=0.006)
    F = max(x['F_arm_N'] for x in r['results'])
    e1 = max(x['e1_max_%'] for x in r['results'])
    ey = max(x['eyy_tension_max_%'] for x in r['results'])
    return f"| {size} | {label} | {interf:.2f} | {F:.1f} | {e1:.2f} | {ey:.2f} |"

def designs(size):
    d = fea.DIMS[size]
    old_arm = min(1.8, max(1.1, 0.33 * (d['Rf'] - d['holeR'])))
    new_arm = min(1.5, max(0.9, 0.24 * (d['Rf'] - d['holeR'])))
    new_int = round(NORMAL * d['pinR'], 3)
    out = []
    if size == 'medium':
        out += [
            ('furo com fenda, sem alívio', None, 0.25, False),
            ('garfo reto (braços 1,6, raiz 2,8)', lambda d: fea.fork(d, 1.6, 2.8), 0.4, False),
            ('braço único (1,39)', lambda d: fea.one_arm(d, 1.39, 140, 235), 0.25, True),
        ]
    out += [
        (f'anel em C, braço {old_arm:.2f} (versão anterior)', lambda d, a=old_arm: fea.c_ring(d, a), 0.25, False),
        (f'anel em C, braço {new_arm:.2f} (versão nova, Normal)', lambda d, a=new_arm: fea.c_ring(d, a), new_int, False),
    ]
    return out

if __name__ == '__main__':
    sizes = sys.argv[1:] or ['medium', 'small', 'large']
    print('| tamanho | desenho | aperto (mm) | força por braço (N, PETG) | deformação máx. (%) | deformação entre camadas (%) |')
    print('|---|---|---|---|---|---|')
    for size in sizes:
        for label, fn, interf, asym in designs(size):
            print(run(size, label, fn, interf, asym), flush=True)

"""Compares snap geometries for the printed-pin click with fea.py and prints a
Markdown table. Usage: python estudo.py [small|medium|large ...]

Materials: E = 2000 MPa (printed PETG). Strains do not depend on E (the pin
imposes a displacement); forces scale with E (printed PLA ~3500 MPa: ×1.75).
"Entre camadas" is the strain across the printed layers with the link lying on its
right side (link y is the build direction).
"""
import math, sys
from shapely.geometry import MultiPolygon
from shapely.ops import unary_union
import fea

# fraction of the pin radius by which the throat is narrower than the pin ("Normal")
NORMAL = 0.19


def keep_held(poly, d):
    """Pieces cut off from the snap stay held by the walls: keep those and the body."""
    if poly.geom_type != 'MultiPolygon':
        return poly
    keep = [g for g in poly.geoms if g.area > 10 or g.bounds[3] >= d['hw'] - d['tw'] or g.bounds[1] <= -(d['hw'] - d['tw'])]
    return MultiPolygon(keep) if len(keep) > 1 else keep[0]


def flat_throat(cut_fn, interf, asym=False):
    """Round 1: throat along the chain (as first published)."""
    def build(d):
        base, *_ = fea.plate_base(d)
        h = (2 * d['pinR'] - interf) / 2
        poly = base.difference(unary_union([fea.keyhole(d, h), cut_fn(d)]) if cut_fn else fea.keyhole(d, h))
        corner = math.sqrt(d['holeR'] ** 2 - h ** 2)
        neck = d['holeR'] + 0.8
        return poly, h, 0.0, [corner + 0.15, 0.5 * (corner + neck)], (interf, 0.0) if asym else interf / 2
    return build


def tilted(maker, interf, *args, asym=False):
    """Round 2: shapes that print on their side without anything starting in mid-air."""
    def build(d):
        poly, h, beta, r_out = maker(d, interf, *args)
        corner = math.sqrt(d['holeR'] ** 2 - h ** 2)
        tip = math.sqrt(max(r_out, corner + 0.6) ** 2 - h ** 2)
        s = [corner + 0.15, 0.5 * (corner + tip), tip - 0.12]
        return poly, h, beta, s, (interf, 0.0) if asym else interf / 2
    return build


def run(size, label, build, interf):
    d = fea.DIMS[size]
    poly, h, beta, s_list, delta = build(d)
    r = fea.solve(d, keep_held(poly, d), h, delta, s_list, max_area=0.006, beta=beta)
    F = max(x.get('F_arm_N', 0) for x in r['results'])
    e1 = max(x.get('e1_max_%', 0) for x in r['results'])
    ey = max(x.get('eyy_tension_max_%', 0) for x in r['results'])
    return f"| {size} | {label} | {interf:.2f} | {F:.1f} | {e1:.2f} | {ey:.2f} |"


def cases(size):
    d = fea.DIMS[size]
    old_arm = min(1.8, max(1.1, 0.33 * (d['Rf'] - d['holeR'])))
    mid_arm = min(1.5, max(0.9, 0.24 * (d['Rf'] - d['holeR'])))
    new_arm = min(1.0, max(0.75, 0.19 * (d['Rf'] - d['holeR'])))
    normal = round(NORMAL * d['pinR'], 3)
    out = []
    if size == 'medium':
        out += [
            ('1. furo com fenda, sem alívio', flat_throat(None, 0.25), 0.25),
            ('1. garfo reto (braços 1,6, raiz 2,8)', flat_throat(lambda d: fea.fork(d, 1.6, 2.8), 0.4), 0.4),
            ('1. braço único (1,39)', flat_throat(lambda d: fea.one_arm(d, 1.39, 140, 235), 0.25, asym=True), 0.25),
        ]
    out += [
        (f'1. anel em C, braço {old_arm:.2f} (1ª versão)', flat_throat(lambda d, a=old_arm: fea.c_ring(d, a), 0.25), 0.25),
        (f'1. anel em C, braço {mid_arm:.2f} (2ª versão)', flat_throat(lambda d, a=mid_arm: fea.c_ring(d, a), 0.35), 0.35),
    ]
    if size == 'medium':
        out += [
            ('2. fenda inclinada, braço único 1,0', tilted(fea.design_v3, 0.35, 1.0, 245, asym=True), 0.35),
            ('2. fenda inclinada, braço reto 1,2', tilted(fea.design_v5, 0.35, 1.2, 3.0, asym=True), 0.35),
        ]
    out += [
        (f'2. fenda inclinada, dois braços {new_arm:.2f} (versão nova)', tilted(fea.design_v6, normal, new_arm, 40), normal),
    ]
    return out


if __name__ == '__main__':
    sizes = sys.argv[1:] or ['medium', 'small', 'large']
    print('| tamanho | desenho | aperto (mm) | força por braço (N, PETG) | deformação máx. (%) | entre camadas (%) |')
    print('|---|---|---|---|---|---|')
    for size in sizes:
        for label, build, interf in cases(size):
            print(run(size, label, build, interf), flush=True)

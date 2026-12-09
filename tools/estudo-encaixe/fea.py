"""2D plane-stress FEA (linear triangles) of the female plate of a link around the snap.

Used to compare snap geometries for the printed-pin click (see README.md here).

Frame: front pin at the origin, x along the chain (forward), y to the left.
The plate is 1.8 mm thick; walls (|y| >= hw - tw) and the joggle at the back are
treated as rigid. The pin pushing through the throat is modelled as a prescribed
outward displacement of the throat edge over a short patch at x = s.
"""
import math, sys, json
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as spla
import triangle as tr
from shapely.geometry import Polygon, Point, MultiPolygon, box
from shapely.ops import unary_union

DIMS = {
 'small': {"p":9,"hw":5,"tw":1.6,"t":1.8,"c":0.3,"Rf":5,"pinR":1.3,"holeR":1.5,"tongueR":2.8,"xJoggle":4.2657,"xMale":5.2657,"alphaL":0.6028,"alphaR":0.2678},
 'medium': {"p":10,"hw":6,"tw":1.6,"t":1.8,"c":0.3,"Rf":6,"pinR":1.596,"holeR":1.796,"tongueR":3.8,"xJoggle":4.7089,"xMale":5.7089,"alphaL":0.7028,"alphaR":0.285},
 'large': {"p":12,"hw":8,"tw":1.6,"t":1.8,"c":0.3,"Rf":8,"pinR":2.1168,"holeR":2.3168,"tongueR":5.04,"xJoggle":5.4849,"xMale":6.4849,"alphaL":0.9547,"alphaR":0.317},
}

def circ(r, cx=0.0, cy=0.0):
    return Point(cx, cy).buffer(r, quad_segs=48)

def plate_base(d):
    hw, p = d['hw'], d['p']
    eL, eR = math.tan(d['alphaL'] / 2), math.tan(d['alphaR'] / 2)
    xs = d['xJoggle'] - 1.5 - p
    wedge = Polygon([(0, 0), (-hw * eL, hw), (xs, hw), (xs, -hw), (-hw * eR, -hw)])
    return unary_union([wedge, circ(d['Rf'])]).difference(circ(d['Rf'] + 0.3, -p, 0)), xs, eL, eR

def keyhole(d, h):
    neck = d['holeR'] + 0.8
    out = d['Rf'] + 0.6
    ent = d['pinR'] + 0.4
    ch = Polygon([(0, -h), (neck, -h), (out, -ent), (out, ent), (neck, h), (0, h)])
    return unary_union([circ(d['holeR']), ch])

def c_ring(d, armW, reliefW=0.8, end_deg=140):
    r0 = d['holeR'] + armW
    r1 = r0 + reliefW
    end = math.radians(end_deg)
    fan = [(0, 0)] + [(2 * r1 * math.cos(a), 2 * r1 * math.sin(a)) for a in np.linspace(-end, end, 41)]
    rm = 0.5 * (r0 + r1)
    ring = circ(r1).difference(circ(r0)).intersection(Polygon(fan))
    return unary_union([ring, circ(reliefW / 2, rm * math.cos(end), rm * math.sin(end)), circ(reliefW / 2, rm * math.cos(end), -rm * math.sin(end))])

def fork(d, armW, root, slit=0.6, slot=0.7):
    """Central slit behind the hole + two straight slots along x: two straight arms."""
    a = d['holeR'] + armW
    xr = -root
    parts = [box(xr, -slit / 2, 0, slit / 2),
             box(xr, a, d['Rf'] + 1, a + slot), box(xr, -a - slot, d['Rf'] + 1, -a)]
    # round ends of the slots (less stress concentration)
    parts += [circ(slit / 2, xr, 0), circ(slot / 2, xr, a + slot / 2), circ(slot / 2, xr, -a - slot / 2)]
    return unary_union(parts)

def mesh(poly, max_area):
    polys = list(poly.geoms) if isinstance(poly, MultiPolygon) else [poly]
    V, S, H = [], [], []
    for pg in polys:
        for ring in [pg.exterior, *pg.interiors]:
            pts = list(ring.coords)[:-1]
            base = len(V)
            V += pts
            n = len(pts)
            S += [(base + i, base + (i + 1) % n) for i in range(n)]
        for ring in pg.interiors:
            H.append(Polygon(ring).representative_point().coords[0])
    A = {'vertices': np.array(V), 'segments': np.array(S)}
    if H:
        A['holes'] = np.array(H)
    m = tr.triangulate(A, f'pq30a{max_area}')
    return m['vertices'], m['triangles']

def solve(d, poly, h, delta_arm, s_list, E=2000.0, nu=0.38, max_area=0.004, label=''):
    t = d['t']
    xy, tri = mesh(poly, max_area)
    n = len(xy)
    Dm = E / (1 - nu ** 2) * np.array([[1, nu, 0], [nu, 1, 0], [0, 0, (1 - nu) / 2]])
    x, y = xy[tri, 0], xy[tri, 1]
    b = np.stack([y[:, 1] - y[:, 2], y[:, 2] - y[:, 0], y[:, 0] - y[:, 1]], 1)
    c = np.stack([x[:, 2] - x[:, 1], x[:, 0] - x[:, 2], x[:, 1] - x[:, 0]], 1)
    A2 = (x[:, 1] - x[:, 0]) * (y[:, 2] - y[:, 0]) - (x[:, 2] - x[:, 0]) * (y[:, 1] - y[:, 0])
    ne = len(tri)
    B = np.zeros((ne, 3, 6))
    B[:, 0, 0::2] = b; B[:, 1, 1::2] = c; B[:, 2, 0::2] = c; B[:, 2, 1::2] = b
    B /= A2[:, None, None]
    Ke = t * (np.abs(A2) / 2)[:, None, None] * np.einsum('eki,kl,elj->eij', B, Dm, B)
    dofs = np.zeros((ne, 6), int)
    dofs[:, 0::2] = 2 * tri; dofs[:, 1::2] = 2 * tri + 1
    I = np.repeat(dofs, 6, 1).ravel(); J = np.tile(dofs, (1, 6)).ravel()
    K = sp.csr_matrix((Ke.ravel(), (I, J)), shape=(2 * n, 2 * n))

    hw, tw = d['hw'], d['tw']
    eL, eR = math.tan(d['alphaL'] / 2), math.tan(d['alphaR'] / 2)
    xs = d['xJoggle'] - 1.5 - d['p']
    X, Y = xy[:, 0], xy[:, 1]
    wall = (np.abs(Y) >= hw - tw - 1e-9) & (X >= xs + 1.5) & (X <= np.where(Y > 0, -Y * eL, Y * eR) + 1e-9)
    back = X <= d['xMale'] - d['p']
    fixed = np.where(wall | back)[0]
    out = []
    for s in s_list:
        on_edge = (np.abs(np.abs(Y) - h) < 0.02) & (np.abs(X - s) <= 0.1)
        up = np.where(on_edge & (Y > 0))[0]; dn = np.where(on_edge & (Y < 0))[0]
        if len(up) == 0:
            out.append({'s': s, 'error': 'no contact nodes'}); continue
        presc = {}
        for i in fixed: presc[2 * i] = 0.0; presc[2 * i + 1] = 0.0
        du, dd = delta_arm if isinstance(delta_arm, tuple) else (delta_arm, delta_arm)
        for i in up: presc[2 * i + 1] = du
        for i in dn: presc[2 * i + 1] = -dd
        pd = np.array(sorted(presc)); pv = np.array([presc[k] for k in pd])
        free = np.setdiff1d(np.arange(2 * n), pd)
        u = np.zeros(2 * n); u[pd] = pv
        rhs = -K[free][:, pd] @ pv
        u[free] = spla.spsolve(K[free][:, free].tocsc(), rhs)
        R = K @ u
        F = max(R[2 * up + 1].sum(), -R[2 * dn + 1].sum())
        ue = u[dofs]
        eps = np.einsum('eij,ej->ei', B, ue)  # exx, eyy, gxy
        exx, eyy, gxy = eps[:, 0], eps[:, 1], eps[:, 2]
        e1 = (exx + eyy) / 2 + np.sqrt(((exx - eyy) / 2) ** 2 + (gxy / 2) ** 2)
        cen = xy[tri].mean(1)
        # ignore the contact patch itself (point-load singularity)
        far = np.hypot(cen[:, 0] - s, np.abs(cen[:, 1]) - h) > 0.3
        def peak(v):
            vv = np.where(far, v, -np.inf)
            # 99.8th percentile of the elements: robust against single sliver triangles
            k = np.argsort(vv)[-max(3, int(0.002 * far.sum()))]
            return float(vv[k]), cen[k].round(2).tolist()
        e1m, e1at = peak(e1); exm, exat = peak(np.abs(exx)); eym, eyat = peak(eyy)
        out.append({'s': round(s, 2), 'F_arm_N': round(F, 2), 'e1_max_%': round(100 * e1m, 2), 'at': e1at,
                    'exx_max_%': round(100 * exm, 2), 'eyy_tension_max_%': round(100 * eym, 2), 'eyy_at': eyat})
    return {'label': label, 'nodes': n, 'elements': ne, 'delta_arm': delta_arm, 'results': out}

def c_arc(d, armW, a0_deg, a1_deg, reliefW=0.8):
    """Relief arc from a0 to a1 (degrees, a0 < a1), passing through the front (0°)."""
    r0 = d['holeR'] + armW
    r1 = r0 + reliefW
    a0, a1 = math.radians(a0_deg), math.radians(a1_deg)
    fan = [(0, 0)] + [(2 * r1 * math.cos(a), 2 * r1 * math.sin(a)) for a in np.linspace(a0, a1, 61)]
    rm = 0.5 * (r0 + r1)
    ring = circ(r1).difference(circ(r0)).intersection(Polygon(fan).buffer(0))
    return unary_union([ring, circ(reliefW / 2, rm * math.cos(a0), rm * math.sin(a0)), circ(reliefW / 2, rm * math.cos(a1), rm * math.sin(a1))])

def one_arm(d, armW, a_slot0, a1, reliefW=0.8):
    """Single long arm on the left (+y) side: the plate outside the arm is removed
    from the front up to a_slot0 (deg), then an arc slot continues to a1 (deg);
    the arm is rooted below/behind the pin. The right side of the throat is rigid."""
    r0 = d['holeR'] + armW
    big = d['Rf'] + 2
    def fan(a, b, R):
        return Polygon([(0, 0)] + [(R * math.cos(t), R * math.sin(t)) for t in np.linspace(math.radians(a), math.radians(b), 61)]).buffer(0)
    ear = fan(-2, a_slot0, big).difference(circ(r0))
    slot = circ(r0 + reliefW).difference(circ(r0)).intersection(fan(a_slot0 - 5, a1, big))
    rm = r0 + reliefW / 2
    end = circ(reliefW / 2, rm * math.cos(math.radians(a1)), rm * math.sin(math.radians(a1)))
    return unary_union([ear, slot, end])

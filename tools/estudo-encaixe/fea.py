"""2D plane-stress FEA of the female plate of a link around the snap.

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
    # drop slivers and repeated points left by the booleans (Triangle chokes on them)
    poly = poly.buffer(-0.003, join_style=2).buffer(0.003, join_style=2).simplify(2e-3, preserve_topology=True)
    polys = [g for g in (poly.geoms if isinstance(poly, MultiPolygon) else [poly]) if g.area > 1e-3]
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

def solve(d, poly, h, delta_arm, s_list, E=2000.0, nu=0.38, max_area=0.004, label='', beta=0.0):
    """beta: angle of the throat axis in the link frame (rad). The model is solved in a
    frame turned by -beta (throat along x); walls are found and the strain across the
    printed layers (link y) is reported in the link frame."""
    from shapely import affinity
    t = d['t']
    if beta:
        poly = affinity.rotate(poly, -beta, origin=(0, 0), use_radians=True)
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
    cb, sb = math.cos(beta), math.sin(beta)
    X = cb * xy[:, 0] - sb * xy[:, 1]  # link frame
    Y = sb * xy[:, 0] + cb * xy[:, 1]
    wall = (np.abs(Y) >= hw - tw - 1e-9) & (X >= xs + 1.5) & (X <= np.where(Y > 0, -Y * eL, Y * eR) + 1e-9)
    back = X <= d['xMale'] - d['p']
    fixed = np.where(wall | back)[0]
    out = []
    Xs, Ys = xy[:, 0], xy[:, 1]  # solve frame (throat along x)
    for s in s_list:
        on_edge = (np.abs(np.abs(Ys) - h) < 0.02) & (np.abs(Xs - s) <= 0.1)
        up = np.where(on_edge & (Ys > 0))[0]; dn = np.where(on_edge & (Ys < 0))[0]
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
        ex_, ey_, g_ = eps[:, 0], eps[:, 1], eps[:, 2]
        # back to the link frame: y there is the build direction when printed on its side
        exx = ex_ * cb * cb + ey_ * sb * sb - g_ * sb * cb
        eyy = ex_ * sb * sb + ey_ * cb * cb + g_ * sb * cb
        gxy = 2 * (ex_ - ey_) * sb * cb + g_ * (cb * cb - sb * sb)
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


# ---------- print-friendly click (v3): tilted throat, one arm rooted at the bottom ----------

def rot_pt(x, y, a):
    return (x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a))

def plate_v3(d, beta, reliefR):
    """Female plate: the wedge behind the pin, the ring around the hole (the arm) and the
    lower lip under the throat, trimmed at 45° where it meets the bed."""
    hw, p, Rf = d['hw'], d['p'], d['Rf']
    eL, eR = math.tan(d['alphaL'] / 2), math.tan(d['alphaR'] / 2)
    xs = d['xJoggle'] - 1.5 - p
    wedge = Polygon([(0, 0), (-hw * eL, hw), (xs, hw), (xs, -hw), (-hw * eR, -hw)])
    big = 3 * Rf
    # lower side of the throat axis (half-plane), as a big polygon turned by beta
    lower = Polygon([rot_pt(*q, beta) for q in [(-big, 0), (big, 0), (big, -big), (-big, -big)]])
    bed = Polygon([(-big, -big - hw), (big, big - hw), (big, -3 * big), (-big, -3 * big)])  # below y = x - hw
    lip = circ(Rf).intersection(lower).difference(bed)
    plate = unary_union([wedge, circ(reliefR), lip]).difference(circ(Rf + 0.3, -p, 0))
    return plate

def keyhole_v3(d, h, beta):
    big = 3 * d['Rf']
    ch = Polygon([rot_pt(*q, beta) for q in [(0, -h), (big, -h), (big, h), (0, h)]])
    return unary_union([circ(d['holeR']), ch])

def slot_v3(d, reliefR, a0_deg, a1_deg, reliefW=0.8):
    r1 = reliefR + reliefW
    a0, a1 = math.radians(a0_deg), math.radians(a1_deg)
    fan = Polygon([(0, 0)] + [(3 * r1 * math.cos(a), 3 * r1 * math.sin(a)) for a in np.linspace(a0, a1, 61)]).buffer(0)
    rm = reliefR + reliefW / 2
    ends = [circ(reliefW / 2, rm * math.cos(a), rm * math.sin(a)) for a in (a0, a1)]
    return unary_union([circ(r1).difference(circ(reliefR)).intersection(fan), *ends])

def design_v3(d, interf, armW, a1_deg, beta_deg=None, a0_margin=3.0):
    """Returns (poly, h, beta) for the v3 click with the given parameters."""
    pin = d['pinR']
    h = (2 * pin - interf) / 2
    gamma = math.degrees(math.asin(min(1.0, h / d['holeR'])))
    beta = beta_deg if beta_deg is not None else min(math.degrees(d['alphaL']) - 2, 90 - gamma - 3)
    reliefR = d['holeR'] + armW
    a0 = 90 + math.degrees(d['alphaL']) / 2 - a0_margin  # slot starts just before the upper miter
    poly = plate_v3(d, math.radians(beta), reliefR).difference(
        unary_union([keyhole_v3(d, h, math.radians(beta)), slot_v3(d, reliefR, a0, a1_deg)]))
    return poly, h, math.radians(beta), reliefR


def slot_taper(d, r_tip, r_root, a0_deg, a1_deg, reliefW=0.8, n=61):
    """Arc slot whose inner radius grows from r_tip (at a0) to r_root (at a1): the arm
    gets wider toward its root (tapered snap arm)."""
    a0, a1 = math.radians(a0_deg), math.radians(a1_deg)
    ang = np.linspace(a0, a1, n)
    rin = r_tip + (r_root - r_tip) * (ang - a0) / (a1 - a0)
    inner = [(r * math.cos(a), r * math.sin(a)) for r, a in zip(rin, ang)]
    outer = [((r + reliefW) * math.cos(a), (r + reliefW) * math.sin(a)) for r, a in zip(rin[::-1], ang[::-1])]
    band = Polygon(inner + outer).buffer(0)
    ends = [circ(reliefW / 2, (r_tip + reliefW / 2) * math.cos(a0), (r_tip + reliefW / 2) * math.sin(a0)),
            circ(reliefW / 2, (r_root + reliefW / 2) * math.cos(a1), (r_root + reliefW / 2) * math.sin(a1))]
    return unary_union([band, *ends])

def design_v4(d, interf, w_tip, w_root, a1_deg, a0_margin=3.0):
    pin = d['pinR']
    h = (2 * pin - interf) / 2
    gamma = math.degrees(math.asin(min(1.0, h / d['holeR'])))
    beta = min(math.degrees(d['alphaL']) - 2, 90 - gamma - 3)
    r_tip = d['holeR'] + w_tip
    r_root = d['holeR'] + w_root
    a0 = 90 + math.degrees(d['alphaL']) / 2 - a0_margin
    poly = plate_v3(d, math.radians(beta), r_tip).difference(
        unary_union([keyhole_v3(d, h, math.radians(beta)), slot_taper(d, r_tip, r_root, a0, a1_deg)]))
    return poly, h, math.radians(beta), r_tip


def design_v5(d, interf, armW, L, slotW=0.8, lower_gap=0.4, beta_deg=None):
    """Straight arm along the chain above the hole: rooted L mm behind the pin, freed by
    a short slot above it and a short slot below it (that runs into the hole); the
    throat is tilted up by beta so nothing starts in mid-air when printed on its side.
    lower_gap: how far below the top of the hole the lower slot's ceiling sits."""
    hw, p, Rf = d['hw'], d['p'], d['Rf']
    eL, eR = math.tan(d['alphaL'] / 2), math.tan(d['alphaR'] / 2)
    pin = d['pinR']
    h = (2 * pin - interf) / 2
    gamma = math.degrees(math.asin(min(1.0, h / d['holeR'])))
    beta = beta_deg if beta_deg is not None else min(math.degrees(d['alphaL']) - 2, 90 - gamma - 3)
    b = math.radians(beta)
    xs = d['xJoggle'] - 1.5 - p
    big = 3 * Rf
    y_top = d['holeR'] + armW
    y_bot = d['holeR'] - lower_gap
    wedge = Polygon([(0, 0), (-hw * eL, hw), (xs, hw), (xs, -hw), (-hw * eR, -hw)])
    lower = Polygon([rot_pt(*q, b) for q in [(-big, 0), (big, 0), (big, -big), (-big, -big)]])
    bed = Polygon([(-big, -big - hw), (big, big - hw), (big, -3 * big), (-big, -3 * big)])
    lip = circ(Rf).intersection(lower).difference(bed)
    front = circ(Rf).intersection(box(-big, -big, big, y_top))  # arm + around the hole, up to the arm top
    plate = unary_union([wedge, front, lip]).difference(circ(Rf + 0.3, -p, 0))
    r = slotW / 2
    up_slot = unary_union([box(-L, y_top, big, y_top + slotW), circ(r, -L, y_top + r)])
    lo_slot = unary_union([box(-L, y_bot - slotW, 0, y_bot), circ(r, -L, y_bot - r)])
    poly = plate.difference(unary_union([keyhole_v3(d, h, b), up_slot, lo_slot]))
    return poly, h, b, y_top


def design_v6(d, interf, armW, root_half_deg=45.0, wide=1.2, slotW=0.8, beta_deg=None, a0_margin=3.0):
    """Two arms, throat tilted up by beta, ring root centred opposite the throat
    (180° + beta) so each arm's lowest point is at its root. No plate outside the upper
    arm in front of the upper miter; the slot under the lower arm is widened so the
    drooping first layers there cannot weld the arm to the plate."""
    hw, p, Rf = d['hw'], d['p'], d['Rf']
    eL, eR = math.tan(d['alphaL'] / 2), math.tan(d['alphaR'] / 2)
    pin = d['pinR']
    h = (2 * pin - interf) / 2
    gamma = math.degrees(math.asin(min(1.0, h / d['holeR'])))
    beta = beta_deg if beta_deg is not None else min(math.degrees(d['alphaL']) - 2, 105 - gamma)
    b = math.radians(beta)
    xs = d['xJoggle'] - 1.5 - p
    big = 3 * Rf
    r0 = d['holeR'] + armW
    wedge = Polygon([(0, 0), (-hw * eL, hw), (xs, hw), (xs, -hw), (-hw * eR, -hw)])
    lower = Polygon([rot_pt(*q, b) for q in [(-big, 0), (big, 0), (big, -big), (-big, -big)]])
    bed = Polygon([(-big, -big - hw), (big, big - hw), (big, -3 * big), (-big, -3 * big)])
    lip = circ(Rf).intersection(lower).difference(bed)
    plate = unary_union([wedge, circ(r0), lip]).difference(circ(Rf + 0.3, -p, 0))
    root_c = 180 + beta
    up_end = root_c - root_half_deg       # upper slot ends here (upper arm root)
    lo_end = root_c + root_half_deg       # lower slot ends here (lower arm root)
    a_up0 = 90 + math.degrees(d['alphaL']) / 2 - a0_margin
    up_slot = slot_v3(d, r0, a_up0, up_end, slotW)
    # lower slot: from inside the throat mouth round to the lower root, wide under the arm
    a_lo0 = beta - 40
    def fan(a, c, R):
        return Polygon([(0, 0)] + [(R * math.cos(t), R * math.sin(t)) for t in np.linspace(math.radians(a), math.radians(c), 61)]).buffer(0)
    lo_band = circ(r0 + wide).difference(circ(r0)).intersection(fan(lo_end, 360 + a_lo0, big))
    rm = r0 + slotW / 2
    lo_slot = unary_union([lo_band, circ(slotW / 2, rm * math.cos(math.radians(lo_end)), rm * math.sin(math.radians(lo_end)))])
    poly = plate.difference(unary_union([keyhole_v3(d, h, b), up_slot, lo_slot]))
    return poly, h, b, r0


def design_v7(d, interf, armW, beta_deg=None):
    """The published C ring with its round end kept whole, keyhole and arc slot turned
    up by beta about the pin, plus the small corner cut flush with the top of the slot
    in front of its mouth (so nothing starts in mid-air when printed on its side)."""
    from shapely import affinity
    pin = d['pinR']
    h = (2 * pin - interf) / 2
    gamma = math.degrees(math.asin(min(1.0, h / d['holeR'])))
    beta = beta_deg if beta_deg is not None else min(90 - gamma, math.degrees(d['alphaL']) - 2)
    b = math.radians(beta)
    base, *_ = plate_base(d)
    cut = affinity.rotate(unary_union([keyhole(d, h), c_ring(d, armW)]), beta, origin=(0, 0))
    # corner in front of the slot mouth, cut flush with the slot top (y = r1)
    r1 = d['holeR'] + armW + 0.8
    neck = d['holeR'] + 0.8
    ent = pin + 0.4
    slope = (ent - h) / (d['Rf'] + 0.6 - neck)
    up = [rot_pt(0, h, b), rot_pt(neck, h, b), rot_pt(d['Rf'] + 2, h + slope * (d['Rf'] + 2 - neck), b)]
    def cross_r(line, r):
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            dx, dy = bx - ax, by - ay
            A = dx * dx + dy * dy; B = 2 * (ax * dx + ay * dy); C = ax * ax + ay * ay - r * r
            disc = B * B - 4 * A * C
            if disc < 0: continue
            s = (-B + math.sqrt(disc)) / (2 * A)
            if 0 <= s <= 1: return (ax + s * dx, ay + s * dy)
    def at_y(line, y):
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            if (ay - y) * (by - y) <= 0 and ay != by: return (ax + (y - ay) / (by - ay) * (bx - ax), y)
    c, l = cross_r(up, r1), at_y(up, r1)
    if c and l and c[1] < r1:
        cut = unary_union([cut, Polygon([(0, r1), l, c])])
    poly = base.difference(cut)
    return poly, h, b, d['holeR'] + armW

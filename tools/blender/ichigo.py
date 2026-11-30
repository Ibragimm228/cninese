"""Ichigo Kurosaki — spiked orange hair, shihakusho, Zangetsu on his back."""
import math

import numpy as np

import anatomy as A
from lib import Model, ball, lin, loft, norm, oval, rigid, transform, tube
from outfit import fan, folds, Body, box, pipe, with_sway

SKIN, SKIN_SHADE = '#ffdcc4', '#eeab8e'
HAIR, HAIR_TIP, HAIR_DARK = '#ff8a1f', '#ffb84d', '#e2601a'
ROBE = '#26262e'


def build(lod=0):
    m = Model('ichigo', lod)
    b = dict(A.BUILD, hip_x=0.139)
    A.skeleton(m, b)
    m.bone('sway_hakama', (0, 1.3, 0), 'hips')
    m.material('skin', SKIN, shade=SKIN_SHADE, tint='#ffd3c8')
    m.material('skin_shade', SKIN_SHADE, tint='#ffd3c8')
    m.material('hair', '#ffffff', shade=HAIR_DARK, gloss=0.6)
    m.material('robe', '#ffffff')
    m.material('sleeve', ROBE)
    m.material('white', '#fbfaf5')
    m.material('straw', '#d2a95c')
    m.material('red', '#b3222c')
    m.material('steel', '#ffffff', tint='#d8d9ea')
    m.material('chain', '#514e5e', kind='metal', outline=False)
    to_world, tree = A.build_head(m, b, SKIN)
    face = A.Face(m, to_world, tree)
    eye = dict(x=0.125, y=-0.055, w=0.161, up=0.034, lo=0.030, pu=3.9, qu=1.9, pl=2.5, ql=1.8, skew=0.1, slant=0.21,
               lash='#3a2416', lash_w=0.017, wing=(0.02, 0.008), lower=0.4,
               iris=dict(rx=0.036, ry=0.039, dy=0.0, top='#6b3a16', mid='#b06a26', low='#f0b866', ring='#4a260d', glow='#ffd898', pupil=0.45, pupil_color='#2a1408'))
    A.draw_eyes(face, eye)
    # the permanent scowl
    A.draw_brows(face, eye, dict(len=0.131, gap=0.013, w=0.021, color='#9b441c', arch=-0.004, in_y=-0.031, out_y=0.016, taper=(0.85, 0.3)))
    for s in (-1, 1):
        face.line('brows', [(s * 0.023, -0.031), (s * 0.035, -0.006), (s * 0.038, 0.019)],
                  0.005, lin('#ae7356'), 2, n=12, taper=(0.05, 0.05), bone='brows')
    A.draw_mouth(face, dict(y=-0.245, w=0.06, bend=-0.004, color='#9a4a3c'))
    A.draw_nose(face, color='#bc7c5f', w=0.02)
    A.fringe_shadow(face, FRINGE, SKIN, drop=0.035)
    hair(m, to_world)
    outfit(m, b)
    sword(m)
    return A.fit_figure(m, b, world_prop=True)


FRINGE = [(-66, 1, 0.11), (-54, 8, 0.13), (-42, 0, 0.12), (-31, 12, 0.10), (-22, 2, 0.13),
          (-9, 18, 0.11), (1, 8, 0.13), (14, 20, 0.12), (24, 8, 0.10), (36, 16, 0.13),
          (47, 4, 0.13), (60, 7, 0.12), (69, -3, 0.1)]


def hair(m, to_world):
    rnd = np.random.RandomState(11)
    A.scalp(m, to_world, lambda a: 0.2 - 0.33 * A.smooth(0.5, 1.6, abs(math.remainder(a, math.tau))), color=lin(HAIR))
    cols = (HAIR, HAIR_TIP)
    for shelf, (pitch, count, reach) in enumerate([(62, 15, 1.36), (37, 18, 1.47), (12, 15, 1.34), (-16, 12, 1.20)]):
        for i in range(count):
            yaw = (i + shelf * 0.41) * 360 / count - 180 + rnd.uniform(-8, 8)
            if abs(yaw) < 70 and shelf > 0:
                continue
            slant = rnd.uniform(8, 22)
            tip = pitch + rnd.uniform(-4, 17)
            A.lock(m, 'hair', to_world, [(yaw - slant, pitch + 5, 0.89),
                                        (yaw - slant * 0.52, pitch + 3, 1.10),
                                        (yaw + slant, tip, reach + rnd.uniform(-0.035, 0.10))],
                   rnd.uniform(0.128, 0.188), 0.043, colors=cols, n=16, root=0.75, tip_p=1.4, split=0)
    # Jagged fringe, with separate tips meeting the brow line.
    for yaw, tip, wd in FRINGE:
        A.lock(m, 'hair', to_world, [(yaw * 0.58 - 8, 65, 1.06), (yaw * 0.85 - 6, 46, 1.16),
                                    (yaw - 2, 28, 1.18), (yaw + rnd.uniform(-6, 4), tip, 1.14)],
               wd, 0.036, colors=cols, tip_p=1.4, split=0)
    for s in (1, -1):
        A.lock(m, 'hair', to_world, [(s * 66, 48, 1.1), (s * 72, 22, 1.14), (s * 72, 0, 1.1), (s * 68, -18, 1.08)], 0.11, 0.035, colors=cols)


def outfit(m, b):
    j = A.joints(b)
    top = Body([(1.36, 0.225, 0.165, 0.0), (1.56, 0.205, 0.145, 0.0), (1.88, 0.24, 0.158, 0.006), (2.02, 0.262, 0.142, 0.0),
                (2.09, 0.272, 0.124, -0.004), (2.15, 0.2, 0.104, -0.008), (2.2, 0.124, 0.098, -0.01)])
    skin = A.torso_skin(b)

    def paint(p):
        c = np.tile(lin(ROBE), (len(p), 1))
        x, y, front = np.abs(p[:, 0]), p[:, 1], p[:, 2] > 0
        c[front & (y > 1.79) & (x < np.maximum(0, y - 1.79) * 0.31)] = lin('#fbfaf5')
        c[front & (y > 1.86) & (x < (y - 1.86) * 0.34)] = lin(SKIN)
        c[(~front) & (y > 2.15)] = lin('#fbfaf5')
        return c
    marks = []
    for s in (1, -1):
        for sg in (1, -1):
            marks += fan(top, (s * 0.17, 1.6), [(s * 0.06, 1.72), (s * 0.1, 1.84)], 0.016, sg) + fan(top, (s * 0.21, 1.96), [(s * 0.12, 1.8)], 0.018, sg)
    top.add(m, 'robe', skin, color=paint, n=128, rows=64, subdiv=1, post=folds(marks, (1.9, 1.85, 2.3)))
    # the two collars as raised edges: white under-robe inside, black robe outside
    for s in (1, -1):
        for start, slope, mat, r in ((1.82, 0.30, 'white', 0.007), (1.74, 0.29, 'sleeve', 0.008)):
            ys = np.linspace(start, 2.17, 24)
            x = (ys - start) * slope
            m.add('body', pipe(np.stack([s * x, ys, top.z(s * x, ys, 1, 0.009)], axis=1), r, 6, False), mat, skin)
    # sash and knot
    sash = Body([(1.4, 0.238, 0.181, 0.0), (1.5, 0.222, 0.163, 0.0), (1.6, 0.222, 0.159, 0.0)])
    sash.add(m, 'white', skin, n=48, rows=8, caps=(False, False), subdiv=1, thickness=0.007)
    m.add('body', ball((0.07, 1.48, 0.181), 1, 14, 8, (0.055, 0.04, 0.03)), 'white', skin)
    for dx, ln in ((0.05, 0.26), (0.1, 0.2)):
        m.add('body', tube([((dx, 1.47, 0.18), 0.022, 0.008), ((dx + 0.01, 1.47 - ln * 0.5, 0.2), 0.026, 0.008), ((dx + 0.025, 1.47 - ln, 0.21), 0.03, 0.006)], 10, 8), 'white',
              with_sway(skin, 'sway_hakama', 1.45, 1.25))
    # koshi-ita: the stiff board at the back of the hakama
    m.add('body', box((0, 1.5, -0.165), (0.2, 0.13, 0.035)), 'sleeve', skin, subdiv=0, smooth_shade=False)
    hips = Body([(1.08, 0.218, 0.146, 0), (1.23, 0.230, 0.174, 0), (1.46, 0.214, 0.154, 0)])
    hips.add(m, 'sleeve', skin, n=56, rows=14, subdiv=1)
    for s in (1, -1):
        n = 'L' if s > 0 else 'R'
        hakama_leg(m, b, s)
        A.arm(m, b, s, skin='sleeve', r=(0.1, 0.1, 0.112, 0.125))
        A.arm(m, b, s)
        A.hand(m, b, s, 'fist' if s < 0 else 'relaxed')
        # the white under-robe shows at the cuffs
        wr, dd = j['wrist'] * [s, 1, 1], j['dir'] * [s, 1, 1]
        a = np.linspace(0, math.tau, 28, endpoint=False)
        ux = np.cross(dd, [0, 0, 1.0])
        cuff = wr - dd * 0.01 + np.outer(np.cos(a), ux) * 0.112 + np.outer(np.sin(a), [0, 0, 1.0]) * 0.112
        m.add('body', pipe(cuff, 0.013, 6), 'white', rigid(f'forearm_{n}'))
        A.leg(m, b, s, mat='white', r=(0.118, 0.1, 0.073, 0.082, 0.056), top=b['ankle'] + 0.25, bottom=b['ankle'] - 0.02)
        at = np.array([s * j['ankle'][0], 0.0, j['ankle'][2]])
        yaw = (0, s * 0.14, 0)
        foot = rigid(f'foot_{n}')
        v, fc = A.shoe_shape(0.33, 0.095, 0.15, -0.11, y0=0.03, toe_h=0.42)
        m.add('body', (transform(v, at, yaw), fc), 'white', foot, subdiv=2)
        v, fc = A.shoe_shape(0.36, 0.1, 0.15, -0.125, inflate=0.012, top=0.16)
        m.add('body', (transform(v, at, yaw), fc), 'straw', foot, subdiv=1)
        for side in (1, -1):
            strap = np.array([[0.0, 0.085, 0.16], [side * 0.05, 0.1, 0.1], [side * 0.085, 0.075, 0.0], [side * 0.09, 0.03, -0.03]])
            m.add('body', pipe(transform(A.curve(strap, 10), at, yaw), 0.011, 6, False), 'sleeve', foot)
        split = np.array([[s * 0.023, 0.077, 0.16], [s * 0.025, 0.067, 0.188], [s * 0.027, 0.050, 0.206]])
        m.add('body', pipe(transform(split, at, yaw), 0.0035, 6, False), 'sleeve', foot, subdiv=0)


def hakama_leg(m, b, side):
    profile = A.spline([0.16, 0.34, 0.68, 1.03, 1.32, 1.42],
                       [(0.184, 0.184, 0.245), (0.183, 0.184, 0.242), (0.167, 0.175, 0.215),
                        (0.143, 0.148, 0.197), (0.104, 0.112, 0.165), (0.081, 0.108, 0.143)])
    a = np.linspace(0, math.tau, 64, endpoint=False)
    pleat = np.cos(8 * a + side * 0.38)
    rings, colors = [], []
    for y, inside in [(0.19, True), (0.16, True), *[(y, False) for y in np.linspace(0.16, 1.42, 36)]]:
        cx, rx, rz = profile(y)
        depth = (1.42 - y) / 1.26
        o = oval(rx - 0.013 * inside, rz - 0.014 * inside, len(a), p=2.15)
        o *= (1 + (0.025 + depth * 0.09) * pleat)[:, None]
        rings.append(np.stack([side * cx + o[:, 0], y + 0.007 * pleat * depth, o[:, 1]], axis=1))
        colors.append(A.mixc(lin('#171721'), lin('#383743'), A.smooth(-0.42, 0.66, pleat) * (0.4 if inside else 1)))
    mesh = loft(np.array(rings), caps=(False, False))
    m.add('body', mesh, 'robe', A.leg_skin(b, side, 0.18), color=np.concatenate(colors), subdiv=1)


def sword(m):
    """Guardless cleaver, forged bevel, cloth-wrapped tang and short hilt chain."""
    hilt = np.array([-0.61, 3.06, -0.265])
    tip = np.array([0.82, 0.39, -0.33])
    d = norm(tip - hilt)
    normal = np.array([0., 0., 1.])
    side = norm(np.cross(normal, d))
    length = np.linalg.norm(tip - hilt)
    m.bone('prop', hilt + d * length * 0.42, 'chest')
    skin = rigid('prop')
    t = np.concatenate([[0.16, 0.178, 0.21], np.linspace(0.24, 0.81, 11), np.linspace(0.84, 1.0, 12)])
    cutting_edge = A.spline([0.16, 0.178, 0.21, 0.31, 0.74, 0.86, 0.96, 1],
                            [0.063, 0.22, 0.52, 0.58, 0.56, 0.47, 0.21, 0.014])
    rings = []
    for q in t:
        width = float(cutting_edge(q))
        c = hilt + d * length * q - side * 0.025 * A.smooth(0.17, 0.24, q)
        section = [(0, 0.014), (width * 0.69, 0.025), (width * 0.7, 0.024), (width, 0),
                   (width * 0.7, -0.024), (width * 0.69, -0.025), (0, -0.014)]
        rings.append([c + side * w + normal * z for w, z in section])
    blade, faces = loft(np.asarray(rings))
    steel = ['#222431', '#363a49', '#9ca8bc', '#fcfcff', '#888fa4', '#252735', '#151722']
    col = np.concatenate([np.tile([lin(c) for c in steel], (len(t), 1)), [lin(steel[1]), lin(steel[2])]])
    m.add('prop', (blade, faces), 'steel', skin, color=col, subdiv=0, smooth_shade=False)
    m.add('prop', tube([(hilt + d * length * q, 0.038, 0.033) for q in (-0.006, 0.04, 0.11, 0.173)], 16, 14), 'white', skin)
    a = np.linspace(0, 18 * math.pi, 180)
    wrap = hilt + np.outer(np.linspace(0.013, length * 0.169, len(a)), d)
    wrap += 0.041 * np.outer(np.cos(a), side) + 0.036 * np.outer(np.sin(a), normal)
    m.add('prop', pipe(wrap, 0.008, 7, False), 'white', skin, subdiv=0)
    m.add('prop', tube([(hilt, 0.032, 0.008), (hilt + [-0.075, 0.015, -0.035], 0.031, 0.007),
                         (hilt + [-0.14, -0.052, -0.01], 0.025, 0.005)], 10, 10),
          'white', skin, subdiv=1)
    for i in range(6):
        c = hilt + [-0.055 - 0.012 * i, -0.012 - 0.039 * i, -0.022 + 0.006 * i]
        a = np.linspace(0, math.tau, 20, endpoint=False)
        plane = normal if i % 2 else side
        links = c + 0.016 * np.outer(np.cos(a), plane) + 0.026 * np.outer(np.sin(a), d)
        m.add('prop', pipe(links, 0.0048, 6), 'chain', skin, subdiv=0)
    # strap across the chest
    a = np.linspace(0, math.tau, 56, endpoint=False)
    u = norm(np.array([-0.42, 0.54, 0.0]))
    loop = np.array([0.0, 1.83, 0.0]) + np.outer(np.cos(a), u) * 0.36 + np.outer(np.sin(a), [0, 0, 1.0]) * 0.2
    loop[:, 2] = np.where(loop[:, 2] < 0, loop[:, 2] * 1.1, loop[:, 2])
    m.add('body', pipe(loop, 0.022), 'red', A_skin)


A_skin = rigid('chest')

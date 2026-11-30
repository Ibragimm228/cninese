"""Tetsuya Kuroko — Seirin #11."""
import math

import numpy as np

import anatomy as A
from outfit import folds, pipe
from lib import text_shape, Model, ball, chain, curve, lin, loft, merge, mixc, norm, oval, rigid, smooth, spline, sweep, transform, tube

SKIN, SKIN_SHADE = '#ffe3d2', '#f2b9a4'
HAIR, HAIR_TIP, HAIR_DARK = '#8fd0f2', '#bfe8fb', '#5fa9d6'


def build(lod=0):
    m = Model('kuroko', lod)
    b = dict(A.BUILD, hip_x=0.114, shoulder_x=0.281)
    A.skeleton(m, b)
    m.material('skin', SKIN, shade=SKIN_SHADE, tint='#ffd3c8')
    m.material('skin_shade', SKIN_SHADE, tint='#ffd3c8')
    m.material('hair', '#ffffff', shade=HAIR_DARK, gloss=0.6)
    to_world, tree = A.build_head(m, b, SKIN)
    face = A.Face(m, to_world, tree)
    eye = dict(x=0.129, y=-0.054, w=0.165, up=0.044, lo=0.039, pu=3.4, qu=2.0, pl=2.1, ql=1.8, skew=0.07, slant=-0.035,
               lash='#27425e', lash_w=0.016, wing=(0.017, -0.004), lower=0.42, crease_color='#deaa9c',
               iris=dict(rx=0.039, ry=0.045, dy=0.003, top='#326c9e', mid='#62b6e5', low='#c6ecff', ring='#255784', glow='#e2f7ff', pupil=0.45, pupil_color='#123653',
                         lights=[(-0.32, 0.45, 0.24, 0.82), (0.42, -0.46, 0.10, 1.0)]))
    A.draw_eyes(face, eye)
    A.draw_brows(face, eye, dict(len=0.11, gap=0.045, w=0.012, color='#6aa9cf', arch=0.004, in_y=-0.004, out_y=-0.006))
    A.draw_mouth(face, dict(y=-0.243, w=0.05, bend=0.001, color='#a8584f'))
    A.draw_nose(face, color='#bf8e80', w=0.017)
    A.fringe_shadow(face, FRINGE, SKIN)
    hair(m, to_world)
    m.material('jersey', '#ffffff', shade='#c9cfe6')
    m.material('black', '#23232b')
    m.material('red', '#e0303a')
    m.material('sole', '#2b6fd0')
    m.material('print', '#1d1d24', kind='unlit', outline=False)
    m.material('ball', '#f08a2c', shade='#b85a1c')
    j = A.joints(b)
    for s in (1, -1):
        n = 'L' if s > 0 else 'R'
        f = np.array([s, 1, 1])
        A.arm(m, b, s, r=(0.080, 0.061, 0.059, 0.044))
        A.hand(m, b, s, 'point' if s < 0 else 'relaxed')
        A.leg(m, b, s, top=0.95, bottom=b['ankle'] + 0.2)
        A.leg(m, b, s, mat='jersey', r=(0.118, 0.1, 0.073, 0.086, 0.058), top=b['ankle'] + 0.27, bottom=b['ankle'] - 0.02)
        shoe(m, b, s)
        a = np.linspace(0, math.tau, 28, endpoint=False)
        for y in np.linspace(b['ankle'] + 0.12, b['ankle'] + 0.265, 6):
            ring = np.stack([s * j['hip'][0] + 0.064 * np.sin(a), np.full(28, y), -0.012 + 0.066 * np.cos(a)], axis=1)
            m.add('body', pipe(ring, 0.006, 6), 'jersey', rigid(f'shin_{n}'))
        m.add('body', tube([((s * 0.02, 1.47, 0.142), 0.006, 0.006), ((s * 0.03, 1.4, 0.158), 0.006, 0.006), ((s * 0.034, 1.33, 0.16), 0.008, 0.008)], 8, 8), 'black', rigid('hips'), subdiv=0)
        wr, d = j['wrist'] * f, j['dir'] * f
        m.add('body', tube([(wr - d * 0.085, 0.05, 0.05), (wr - d * 0.075, 0.057, 0.057), (wr - d * 0.02, 0.055, 0.055), (wr - d * 0.01, 0.047, 0.047)], 24, 8), 'black', rigid(f'forearm_{n}'))
        # armhole piping
        sh = j['shoulder'] * f
        a = np.linspace(0, math.tau, 40, endpoint=False)
        ring = sh + np.stack([s * (-0.03 - 0.035 * np.cos(a)), -0.035 + 0.082 * np.cos(a), 0.088 * np.sin(a)], axis=1)
        shoulder_skin = A.arm_skin(b, s, blend=0.08)
        m.add('body', pipe(ring, 0.013), 'black', shoulder_skin)
        m.add('body', pipe(ring + [-s * 0.013, 0, 0], 0.006), 'red', shoulder_skin, subdiv=0)
    uniform(m, b)
    basketball(m, b)
    return A.fit_figure(m, b)


TY = [1.2, 1.33, 1.56, 1.88, 2.02, 2.09, 2.15, 2.2]
TORSO = spline(TY, np.array([[0.222, 0.158, 0.0], [0.215, 0.155, 0.0], [0.19, 0.13, 0.0], [0.228, 0.148, 0.006], [0.25, 0.136, 0.0],
                             [0.262, 0.118, -0.004], [0.2, 0.1, -0.008], [0.118, 0.094, -0.01]]))


def front(x, y, sign=1, off=0.006):
    rx, rz, cz = TORSO(y).T
    return cz + sign * (rz * np.sqrt(np.clip(1 - (x / rx) ** 2, 0, 1)) + off)


def decal(m, x0, x1, y0, y1, mat, sign=1, skin=None, off=0.006, nx=6, ny=10):
    xs, ys = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(y0, y1, ny))
    rows = np.stack([xs, ys, front(xs.ravel(), ys.ravel(), sign, off).reshape(xs.shape)], axis=-1)
    if sign < 0:
        rows = rows[:, ::-1]
    m.add('body', loft(rows[::-1], closed=False), mat, skin, subdiv=0)


def uniform(m, b):
    n = 56
    ys = np.concatenate([np.linspace(1.2, 2.0, 30), np.linspace(2.02, 2.2, 12)])
    rings = []
    for y in ys:
        rx, rz, cz = TORSO(y)
        o = oval(rx, rz, n)
        rings.append(np.column_stack([o[:, 0], np.full(n, y), cz + o[:, 1]]))
    skin = A.torso_skin(b)

    def paint(p):
        c = np.tile(lin('#ffffff'), (len(p), 1))
        rx = TORSO(np.clip(p[:, 1], 1.2, 2.2))[:, 0]
        side = (np.abs(p[:, 0]) > rx * 0.9) & (p[:, 1] < 1.93)
        c[side] = lin('#23232b')
        c[(np.abs(p[:, 0]) > rx * 0.83) & ~side & (p[:, 1] < 1.95)] = lin('#e0303a')
        c[p[:, 1] < 1.225] = lin('#23232b')
        return c
    pt = lambda x, y, sg=1: np.array([x, y, float(front(np.array([x]), np.array([y]), sg, 0.0)[0])])  # noqa: E731
    marks = []
    for s in (1, -1):
        for sg in (1, -1):
            marks += [(pt(s * 0.16, 1.52, sg), pt(s * 0.04, 1.6, sg), 0.02), (pt(s * 0.17, 1.6, sg), pt(s * 0.07, 1.74, sg), 0.016),
                      (pt(s * 0.19, 1.93, sg), pt(s * 0.1, 1.8, sg), 0.018), (pt(s * 0.12, 1.24, sg), pt(s * 0.1, 1.42, sg), 0.016),
                      (pt(s * 0.03, 1.24, sg), pt(s * 0.05, 1.36, sg), 0.012)]
    m.add('body', loft(np.array(rings), True, (True, False)), 'jersey', skin, color=paint, subdiv=2, post=folds(marks))

    def text(s, x, y, size, sg, bold=0.02):
        v, f = text_shape(s, size, bold)
        px, py = x + v[:, 0] * sg, y + v[:, 1]
        m.add('body', (np.stack([px, py, front(px, py, sg, 0.007)], axis=1), f), 'print', skin, subdiv=0, keep_normals=(0, 0, sg))
    text('SEIRIN', 0, 1.915, 0.082, 1, 0.026)
    text('11', 0, 1.72, 0.24, 1, 0.035)
    text('11', 0, 1.74, 0.32, -1, 0.035)
    text('KUROKO', 0, 1.99, 0.05, -1)
    # the number again on the left leg of the shorts
    v, f = text_shape('11', 0.075, 0.03)
    px, py = 0.15 + v[:, 0], 0.99 + v[:, 1]
    m.add('body', (np.stack([px, py, 0.005 + 0.166 * np.sqrt(np.clip(1 - ((px - 0.136) / 0.146) ** 2, 0, 1)) + 0.006], axis=1), f), 'print', A.leg_skin(b, 1, 0.14), subdiv=0, keep_normals=(0, 0, 1))
    # V collar
    a = np.linspace(0, math.tau, 48, endpoint=False)
    dip = 0.085 * np.clip(np.cos(a), 0, 1) ** 3
    col = np.stack([0.122 * np.sin(a), 2.195 - dip, -0.01 + 0.1 * np.cos(a) + dip * 0.42], axis=1)
    m.add('body', pipe(col, 0.016), 'black', skin)
    m.add('body', pipe(col + [0, -0.024, 0.006], 0.009), 'red', skin)
    for s in (-1, 1):
        ys = np.linspace(1.3, 1.84, 22)
        xs = TORSO(ys)[:, 0] * s * 0.78
        for sg in (-1, 1):
            m.add('body', pipe(np.stack([xs, ys, front(xs, ys, sg, 0.005)], axis=1), 0.005, 6, False), 'red', skin, subdiv=0)

    # shorts
    def trim(p):
        c = np.tile(lin('#ffffff'), (len(p), 1))
        c[(np.abs(p[:, 0]) > 0.215) & (np.abs(p[:, 2]) < 0.05)] = lin('#23232b')
        c[p[:, 1] < 0.865] = lin('#23232b')
        c[(p[:, 1] >= 0.865) & (p[:, 1] < 0.885)] = lin('#e0303a')
        return c
    rings = []
    for y in np.linspace(1.5, 1.14, 12):
        k = (1.5 - y) / 0.36
        o = oval(0.2 + 0.05 * k, 0.14 + 0.03 * k, n)
        rings.append(np.column_stack([o[:, 0], np.full(n, y), o[:, 1]]))
    m.add('body', loft(np.array(rings)), 'jersey', chain([('hips', (0, 1.0, 0)), ('spine', (0, b['waist'], 0))], 0.1), color=trim, subdiv=1)
    for s in (1, -1):
        rings = []
        for y in np.linspace(1.3, 0.84, 16):
            k = (1.3 - y) / 0.46
            o = oval(0.128 + 0.022 * k, 0.15 + 0.022 * k, 32)
            rings.append(np.column_stack([s * (0.118 + 0.022 * k) + o[:, 0], np.full(32, y), 0.004 * k + o[:, 1]]))
        v, f = loft(np.array(rings), True, (True, False))
        # the hem hangs open: add an inner wall so it is not see-through
        inner = np.array(rings[::-1][:3]) * [0.94, 1, 0.94] + [s * 0.008, 0.0, 0]
        m.add('body', (v, f), 'jersey', A.leg_skin(b, s, 0.14), color=trim, subdiv=1)
        m.add('body', loft(inner, True, (False, True)), 'black', A.leg_skin(b, s, 0.14), subdiv=0)


def shoe(m, b, s):
    j = A.joints(b)
    n = 'L' if s > 0 else 'R'
    at = np.array([s * j['ankle'][0], 0.0, j['ankle'][2]])
    skin = rigid(f'foot_{n}')
    yaw = (0, s * 0.14, 0)

    def paint(p):
        c = np.tile(lin('#ffffff'), (len(p), 1))
        q = p - at
        c[(q[:, 2] > 0.02) & (q[:, 2] < 0.1) & (q[:, 1] > 0.035) & (q[:, 1] < 0.1) & (np.abs(q[:, 0]) > 0.05)] = lin('#2b6fd0')
        c[(q[:, 2] < -0.075) & (q[:, 1] > 0.05)] = lin('#2b6fd0')
        return c
    v, f = A.shoe_shape(0.38, 0.100, 0.184, -0.13, y0=0.02, toe_h=0.42)
    m.add('body', (transform(v, at, yaw), f), 'jersey', skin, color=paint, subdiv=2)
    v, f = A.shoe_shape(0.388, 0.100, 0.184, -0.134, inflate=0.008, top=0.2)
    m.add('body', (transform(v, at, yaw), f), 'black', skin, subdiv=1)
    v, f = A.shoe_shape(0.390, 0.100, 0.184, -0.135, inflate=0.011, top=0.07)
    m.add('body', (transform(v, at, yaw), f), 'sole', skin, subdiv=1)
    # cuff and laces
    a = np.linspace(0, math.tau, 28, endpoint=False)
    cuff = np.stack([0.07 * np.sin(a), 0.2 + 0.012 * np.cos(a), -0.02 + 0.085 * np.cos(a)], axis=1)
    m.add('body', pipe(transform(cuff, at, yaw), 0.013), 'black', skin)
    for i in range(5):
        z, y = 0.037 + i * 0.025, 0.17 - i * 0.019
        bar = np.array([[-0.041, y - 0.012, z - 0.012], [0.0, y + 0.005, z], [0.041, y - 0.011, z + 0.012]])
        m.add('body', pipe(transform(curve(bar, 8), at, yaw), 0.005, 6, False), 'black', skin, subdiv=0)
    for sgn in (-1, 1):
        accent = np.array([[sgn * 0.078, 0.09, -0.07], [sgn * 0.094, 0.072, 0.005],
                           [sgn * 0.102, 0.052, 0.07], [sgn * 0.091, 0.043, 0.127]])
        m.add('body', pipe(transform(curve(accent, 16), at, yaw), 0.009, 6, False), 'sole', skin, subdiv=0)


def basketball(m, b):
    j = A.joints(b)
    r = 0.2
    tip = transform(np.array([[0.002, -0.24, 0.05]]), j['wrist'] * [-1, 1, 1], (0, 0, -b['arm_tilt']))[0]
    c = tip + j['dir'] * [-1, 1, 1] * r * 0.98
    m.bone('prop', c, 'hand_R')
    skin = rigid('prop')
    m.add('prop', ball(c, r, 48, 32), 'ball', skin, subdiv=1)
    a = np.linspace(0, math.tau, 72, endpoint=False)
    co, si = np.cos(a) * r * 1.004, np.sin(a) * r * 1.004
    z = np.zeros_like(a)
    seams = [np.stack([co, z, si], axis=1), np.stack([z, co, si], axis=1)]
    for sx in (1, -1):
        bend = 0.62 + 0.2 * np.cos(2 * a)
        p = np.stack([sx * bend, np.cos(a), np.sin(a)], axis=1)
        seams.append(norm(p) * r * 1.004)
    for p in seams:
        m.add('prop', pipe_on_ball(p, c), 'print', skin, subdiv=0)


def pipe_on_ball(p, c, w=0.007):
    t = norm(np.roll(p, -1, axis=0) - np.roll(p, 1, axis=0))
    out = norm(p)
    side = norm(np.cross(t, out))
    rows = np.stack([p - side * w + c, p + out * 0.003 + c, p + side * w + c])
    rows = np.concatenate([rows, rows[:, :1]], axis=1)
    return loft(rows, closed=False)


FRINGE = [(-67, 5, 0.12), (-54, 10, 0.15), (-40, 14, 0.13), (-26, 17, 0.13), (-13, 21, 0.10),
          (1, 13, 0.11), (12, -3, 0.15), (25, 1, 0.13), (38, 5, 0.15), (52, -4, 0.15), (64, 3, 0.13)]


def hair(m, to_world):
    rnd = np.random.RandomState(7)
    A.scalp(m, to_world, lambda a: 0.2 - 0.33 * smooth(0.5, 1.6, abs(math.remainder(a, math.tau))), color=lin(HAIR))
    cols = (HAIR, HAIR_TIP)
    # fringe: jagged spikes over the forehead, the longest between the eyes
    for yaw, tip, wd in FRINGE:
        root = yaw * 0.65 - 24
        A.lock(m, 'hair', to_world, [(root, 72, 1.06), (root * 0.48 + yaw * 0.52, 46, 1.12),
                                    (yaw - 6, 26, 1.14), (yaw + rnd.uniform(-2, 5), tip, 1.115)],
               wd, 0.039, colors=cols, tip_p=1.4, split=0)
    # crown: long clumps that fall in every direction and kick out at the tips
    for i, yaw in enumerate(np.linspace(-180, 180, 17)[:-1] + 11):
        front_k = max(0.0, math.cos(math.radians(yaw)))
        low = 40 - 44 * (1 - front_k) + rnd.uniform(-6, 6)
        kick = 1.22 + 0.15 * (i % 3 == 0) + rnd.uniform(0, 0.05)
        A.lock(m, 'hair', to_world, [(yaw * 0.9 - 22, 83, 1.04), (yaw - 15, 68, 1.15),
                                    (yaw - 7 + rnd.uniform(-6, 6), 47, 1.23),
                                    (yaw + rnd.uniform(-9, 9), low, kick)],
               0.19, 0.046, colors=cols, n=22, tip_p=1.12)
    # a shorter layer between them, so the crown reads as overlapping tiers
    for i, yaw in enumerate(np.linspace(-180, 180, 15)[:-1] - 4):
        front_k = max(0.0, math.cos(math.radians(yaw)))
        if front_k > 0.6:
            continue
        A.lock(m, 'hair', to_world, [(yaw, 80, 1.08), (yaw + rnd.uniform(-5, 5), 58, 1.24), (yaw + rnd.uniform(-8, 8), 30 - 20 * (1 - front_k), 1.27 + rnd.uniform(0, 0.06))],
               0.17, 0.045, colors=cols, n=18)
    # back and sides: a second, lower layer down to the nape
    for i, yaw in enumerate(np.linspace(62, 298, 14)):
        back = max(0.0, -math.cos(math.radians(yaw)))
        low = -30 - 26 * back + rnd.uniform(-5, 5)
        kick = 1.1 + (0.12 if i % 3 == 0 else 0.03)
        A.lock(m, 'hair', to_world, [(yaw, 52, 1.1), (yaw, 20, 1.15), (yaw + rnd.uniform(-5, 5), -10, 1.13), (yaw + rnd.uniform(-8, 8), low, kick)],
               0.2, 0.045, colors=(HAIR_DARK, HAIR), n=20)
    # sideburn tufts in front of the ears
    for s in (1, -1):
        A.lock(m, 'hair', to_world, [(s * 62, 50, 1.1), (s * 70, 20, 1.14), (s * 72, -8, 1.1), (s * 66, -30, 1.06)], 0.12, 0.035, colors=cols)
        A.lock(m, 'hair', to_world, [(s * 78, 55, 1.1), (s * 86, 20, 1.16), (s * 90, -6, 1.16), (s * 96, -24, 1.24)], 0.13, 0.04, colors=cols)
    # stray wisps
    for yaw, p0, p1, r1 in [(-20, 80, 62, 1.36), (35, 84, 66, 1.34), (120, 70, 50, 1.36), (-130, 66, 44, 1.38), (175, 60, 36, 1.36)]:
        A.lock(m, 'hair', to_world, [(yaw, p0, 1.1), (yaw + 4, (p0 + p1) / 2, 1.24), (yaw + 10, p1, r1)], 0.06, 0.02, colors=cols, n=12, k=8)


if __name__ == '__main__':
    pass

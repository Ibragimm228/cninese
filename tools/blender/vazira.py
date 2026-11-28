"""Photo-inspired anime companion with asymmetric hair, a draped dress and a phone."""
import math

import numpy as np

import anatomy as A
from lib import Model, ball, lin, loft, mixc, rigid, smooth, transform, tube
from outfit import Body, pipe, with_sway

SKIN = '#efc2af'
HAIR = ('#211821', '#46303e')
DRESS = ('#30224d', '#1b1532')
RIM = '#fa6dff'


def hair_skin(bone, high, low):
    def weights(p):
        sway = .77 * smooth(high, low, p[:, 1])
        return {'head': 1-sway, bone: sway}
    return weights


def head(m, b):
    scale = b['head_scale']
    center = np.array([0, b['head'], .02])

    def world(p):
        p = np.asarray(p, dtype=float).copy()
        p[..., 0] *= .96 - .13 * smooth(-.09, -.32, p[..., 1])
        return p * scale + center

    v, f = A.head_shape(n=72, rows=52, nose=.009)
    shape = world(v), f
    m.add('body', shape, 'skin', rigid('head'), subdiv=2)
    neck = tube([((0, 2.115, -.02), .082, .077), ((0, 2.20, -.012), .073, .072),
                 ((0, 2.27, -.011), .063, .064), ((0, 2.36, .003), .065, .072),
                 ((0, 2.45, .018), .073, .080), ((0, 2.52, .03), .080, .085)], 38, 30)
    m.add('body', neck, 'skin', A.torso_skin(b, .075), subdiv=2,
          color=lambda p: mixc(np.ones(4), lin('#ffd3cf'), smooth(2.29, 2.49, p[:, 1]) * .6))
    for side in (-1, 1):
        for material, pos, sizes in [('skin', (.285, -.078, -.014), (.033, .076, .045)),
                                     ('skin_shade', (.304, -.073, .007), (.015, .050, .028))]:
            v, f = ball((0, 0, 0), 1, 20, 13, sizes)
            v = transform(v, (side*pos[0], *pos[1:]), (.14, side*.48, -side*.14))
            m.add('body', (world(v), f), material, rigid('head'), subdiv=1)
    return world, m.bvh(shape, subdiv=2)


def face_details(face):
    eye = dict(x=.124, y=-.032, w=.173, up=.051, lo=.041, pu=2.6, qu=1.75, pl=2.2, ql=1.6, skew=.09, slant=.15,
               lash='#2a1729', lash_w=.012, wing=(.028, .018), lower=.38, white='#fff5f1', white_shade='#e3c0d2',
               crease_gap=.009, crease_color='#b47983',
               iris=dict(rx=.044, ry=.056, dy=.003, top='#25162c', mid='#613c50', low='#bd7c69', ring='#2a192c',
                         glow='#ffc1a7', pupil=.43, pupil_color='#170e20', lights=[(-.34,.43,.23,.74),(.35,-.40,.091,1)]))
    A.draw_eyes(face, eye)
    A.draw_brows(face, eye, dict(len=.12, gap=.022, w=.008, color='#4d303d', arch=.015, in_y=-.012, out_y=-.006))
    _, upper, _ = A.eye_curves(eye)
    for side in (-1, 1):
        for i, length, yaw in [(29,.019,.42),(32,.025,.62),(35,.025,.78)]:
            x,y=upper[i]
            d=np.array([math.sin(yaw),math.cos(yaw)])
            base=np.array([x,y])
            pts=np.array([base-[.002,.003],base+d*length*.53,base+d*length])
            face.line('eyes_open',pts*[side,1],.009,lin(eye['lash']),5.4,n=12,taper=(1,.05))
        x = side * (eye['x'] + .022)
        face.line('iris', np.array([[x-side*.009,-.065],[x,-.063],[x+side*.004,-.059]]),
                  .006, lin('#ffb9f2'), 4.5, n=12, taper=(.18,.05), bone='eyes')
    face.line('face', np.array([[-.008,-.142],[.001,-.147],[.008,-.144]]),
              .0034, lin('#bd8184'), 1.2, n=16, taper=(.05,.12))
    face.line('face', np.array([[-.007,-.124],[-.001,-.123],[.004,-.126]]),
              .0032, lin('#ffe1cc'), 1.3, n=12, taper=(.05,.12))
    A.draw_blush(face, .174, -.112, .070, .036, color='#db687b', strength=.34)
    x = np.linspace(-.050,.050,41)
    u = x / .050
    shape = np.maximum(0,1-u**2)**1.2
    center = -.218 + .004 * u**2
    cupid = shape * (.012 - .005*np.exp(-(u/.17)**2) + .003*np.exp(-((abs(u)-.32)/.15)**2))
    t = np.linspace(0,1,11)[:,None]
    y = (center+cupid)*(1-t)+(center-shape*.020)*t
    grid = np.stack([np.broadcast_to(x,y.shape),y,np.zeros_like(y)],axis=2)
    v,f = loft(grid, closed=False, caps=(False,False))
    tint = mixc(lin('#c9838a'), lin('#ad606e'), (1 - abs(t-.43)*1.56)*shape)
    tint = mixc(tint, lin(SKIN), (abs(u)**4)[None]*.73)
    face.put('mouth_rest', (v,f), tint.reshape(-1,4), 1.4)
    A.draw_mouth(face, dict(y=-.218, w=.086, bend=.001, line=.0033, color='#864650', lip='#dc988e', open_h=.042))
    face.line('mouth_rest', np.array([[-.019,-.228],[-.008,-.231],[.007,-.229]]), .0035,
              lin('#f8b9b5'), 3, n=14, taper=(.08,.03))


def build(lod=0):
    m = Model('vazira', lod)
    b = dict(A.BUILD, ankle=.135, knee=.76, hip=1.39, waist=1.61, chest=1.91, shoulder=2.11, neck=2.22, head=2.70,
             hip_x=.104, shoulder_x=.263, upper=.425, fore=.385, head_scale=.92)
    A.skeleton(m, b)
    m.bone('sway_hair_back', (0, 2.37, -.18), 'head')
    m.bone('sway_hair_front', (-.26, 2.42, .10), 'head')
    m.bone('sway_hem', (0, 1.39, 0), 'hips')
    for name, color, tint, ink in (
        ('skin', SKIN, '#e3acae', True), ('skin_shade', '#d99798', '#ca8fa1', False),
        ('hair', '#ffffff', '#bca1cc', True), ('strands', '#ffffff', '#bca1cc', False),
        ('dress', '#ffffff', '#ad9bc6', True), ('cuff', '#281d40', '#a49abc', False),
        ('binding', '#645381', '#b79cc8', False), ('stitch', '#52416e', '#b79cc8', False),
        ('shoe', '#211c31', '#c4a9c6', True), ('sole', '#15131f', '#a998bf', False),
        ('case', '#f5edf8', '#d4b2de', True), ('glass', '#252137', '#a7a4d4', False),
        ('ring', '#c7accf', '#cbb1de', False), ('lens', '#372746', '#bca5d0', False),
        ('lens_glint', '#ded0f9', '#ded0f9', False),
    ):
        m.material(name, color, tint=tint, outline=ink)
        if name not in ('glass', 'sole', 'stitch'):
            m.materials[name]['rim'] = RIM
    m.material('flash', '#fff1ff', kind='unlit', outline=False)
    m.materials['dress']['sheen'] = .16
    m.materials['shoe']['sheen'] = .27
    m.materials['hair']['sheen'] = .09
    to_world, tree = head(m, b)
    face = A.Face(m, to_world, tree)
    nodes = m.materials['ink_soft'].node_tree
    paint = nodes.nodes.new('ShaderNodeVertexColor')
    paint.layer_name = 'Color'
    nodes.links.new(paint.outputs['Color'], nodes.nodes['Principled BSDF'].inputs['Base Color'])
    nodes.links.new(paint.outputs['Alpha'], nodes.nodes['Principled BSDF'].inputs['Alpha'])
    face_details(face)
    hair(m, to_world)
    outfit(m, b)
    phone(m, b)
    return m


def hair(m, w):
    first_lock = len(m.parts)
    A.scalp(m, w, lambda a: .153 - .43 * A.smooth(.28, 1.48, abs(math.remainder(a, math.tau))),
            inflate=.037, color=lin(HAIR[0]))
    for side in (-1, 1):
        for lane in range(5):
            A.lock(m, 'hair', w, [(side*(6+lane*4), 75+lane*2, 1.10), (side*(22+lane*12), 61, 1.17+lane*.008),
                                 (side*(56+lane*12), 29-lane*2, 1.21), (side*(83+lane*13), -16+lane, 1.17)],
                   .12+lane*.01, .025, n=29, k=12, colors=HAIR, twist=side*.25, split=1 if not m.lod else 0)
        for lane in range(6 if not m.lod else 4):
            u = lane / (5 if not m.lod else 3)
            path = w([(side*(.011+.012*u),.205+.105*u,.255-.105*u),
                      (side*(.073+.041*u),.165+.111*u,.291-.058*u),
                      (side*(.151+.043*u),.105+.116*u,.282-.067*u),
                      (side*(.227+.024*u),.021+.109*u,.221-.079*u),
                      (side*(.260+.023*u),-.115+.050*u,.154-.083*u),
                      (side*(.249+.029*u),-.235-.095*u,.112-.128*u)])
            A.lock(m, 'hair', w, path, .074+.024*u, .022, n=38 if not m.lod else 23,k=12 if not m.lod else 8,
                   colors=(HAIR[0], '#54354a' if lane%3==0 else HAIR[1]), twist=side*.24, raw=True, root=.35, split=0)

    rnd = np.random.default_rng(827)
    layers = 23 if not m.lod else 15
    for i in range(layers):
        x = (i/(layers-1)-.5)*2
        edge=abs(x)
        path=[(x*.24,2.86,-.17-edge*.009),(x*.30,2.67,-.29+edge*.08),
              (x*.33,2.40,-.31+edge*.11),(x*.29-.02,2.13,-.29-edge*.02),
              (x*.35-.035,1.89,-.245+edge*.04),(x*.23-.048+rnd.uniform(-.045,.045),1.61+edge*.23+rnd.uniform(-.075,.036),-.12-edge*.09)]
        A.lock(m,'hair',w,path,.104-edge*.016,.031,n=44 if not m.lod else 25,k=12 if not m.lod else 8,
               subdiv=2 if not m.lod else 1,raw=True,colors=(HAIR[0], '#4c3344' if i%4==1 else HAIR[1]),
               twist=x*.4,skin=hair_skin('sway_hair_back',2.42,1.87),split=0)

    for i in range(13 if not m.lod else 8):
        t=(i/(12 if not m.lod else 7)-.5)*2
        path=[(-.19+t*.041,2.87,.096),(-.27+t*.045,2.67,.142),
              (-.305+t*.052,2.40,.11+t*.02),(-.275+t*.056,2.22,.16+t*.036),
              (-.30+t*.057,2.04,.188+t*.037),(-.254+t*.05,1.83+abs(t)*.105+rnd.uniform(-.053,.02),.151+t*.026)]
        A.lock(m,'hair',w,path,.066,.027,n=36 if not m.lod else 24,k=12 if not m.lod else 8,
               subdiv=2 if not m.lod else 1,raw=True,colors=HAIR,twist=.45+t*.14,
               skin=hair_skin('sway_hair_front',2.43,1.97),split=0)
    for i in range(29 if not m.lod else 9):
        side = -1 if i%3 else 1
        t = rnd.uniform(-.041,.041)
        if side < 0:
            p = [(-.223+t,2.80,.176),(-.312+t,2.60,.176),(-.328+t,2.36+t,.16),
                 (-.293+t,2.14,.202),(-.323+t,1.85+t*4,.20+t)]
        else:
            p = [(.19+t,2.86,.159),(.29+t,2.68,.102),(.324+t,2.48+t,.039),(.316+t,2.25+t*4,-.025)]
        A.lock(m,'hair',w,p,.009+abs(t)*.17,.0026,mat='strands',raw=True,colors=('#2c1c2b','#694759'),
               n=44 if not m.lod else 23,k=8 if not m.lod else 6,subdiv=1,tip_p=2.8,split=0,
               skin=hair_skin('sway_hair_front' if side<0 else 'sway_hair_back',2.40,1.99))
    def gloss(p,col):
        q=p-w((0,0,0))
        angle=np.arctan2(q[:,0],q[:,2])
        sweep=.16+.024*np.sin(angle*4)+.010*np.sin(angle*15)
        strength=.38*np.exp(-((q[:,1]-sweep)/.041)**2)*(1-.32*abs(np.sin(angle*3)))
        return mixc(col,lin('#593d58'),strength)
    for part in m.parts[first_lock:]:
        if part['post']:
            part['post'] = gloss


def outfit(m, b):
    dress = Body([(.92,.239,.154,-.003),(1.02,.239,.159,-.001),(1.19,.242,.160,.001),(1.36,.237,.153,0),
                  (1.49,.183,.127,0),(1.60,.158,.115,0),(1.72,.169,.132,.005),(1.89,.198,.150,.013),
                  (2.03,.217,.139,.001),(2.11,.228,.108,-.009),(2.165,.175,.087,-.014),(2.188,.102,.08,-.012)])
    skin=with_sway(A.torso_skin(b),'sway_hem',1.32,.91)
    def cloth(p):
        phi=np.arctan2(p[:,0],p[:,2])
        tint=.25+.055*np.cos(phi*4+p[:,1]*3)+.11*smooth(1.29,.93,p[:,1])
        return mixc(lin(DRESS[0]), lin(DRESS[1]), tint)

    def drape(y, theta, spread=0):
        rx,rz,cz=dress.f(y)
        x,z=np.sin(theta),np.cos(theta)
        hem=smooth(1.37,.92,y)
        bulge=.006*hem*np.cos(6*theta + y*3)
        for base,phase,amp in [(1.44,0,.012),(1.515,1.2,.009),(1.603,2.6,.011),(1.685,3.1,.007)]:
            wave=y-base-.047*np.sin(theta+phase)-.018*np.sin(3*theta-phase)
            patch=(.24+.76*np.cos(theta+phase)**6)
            bulge+=amp*patch*(np.exp(-(wave/.025)**2)-.50*np.exp(-((wave-.021)/.019)**2))
        neckline = .035*np.maximum(z,0)**2+.009*np.maximum(-z,0)
        return np.stack([(rx+bulge+spread)*x, np.full_like(x,y)-neckline*smooth(2.03,2.188,y), cz+(rz+bulge+spread)*z],axis=1)

    theta=np.linspace(0,math.tau,88 if not m.lod else 48,endpoint=False)
    dress_shape=loft(np.array([drape(y,theta) for y in np.linspace(.92,2.188,70 if not m.lod else 43)]),
                     caps=(True,False))
    m.add('dress',dress_shape,'dress',skin,color=cloth,subdiv=2 if not m.lod else 1)
    for y,r,mat in [(2.185,.010,'cuff'),(2.161,.006,'binding'),(.928,.0065,'binding'),(.949,.0024,'stitch')]:
        m.add('dress_trim',pipe(drape(y,theta,.004),r,8 if not m.lod else 6),mat,skin,subdiv=1)
    for t in np.linspace(0,math.tau,42 if not m.lod else 26,endpoint=False):
        rib=np.concatenate([drape(y,np.array([t]),.011) for y in (2.162,2.173,2.185)])
        m.add('dress_trim',pipe(rib,.0018,5,False),'stitch',skin,subdiv=0)
    j = A.joints(b)
    for side,n in ((1,'L'),(-1,'R')):
        f=np.array([side,1,1])
        sh,wr,d=j['shoulder']*f,j['wrist']*f,j['dir']*f
        dy=b['upper']+b['fore']
        stations=[(-.075,.054),(-.035,.09),(.06,.125),(.14,.116),(.28,.097),(.42,.082),(.51,.094),(.67,.116),
                  (dy-.069,.106),(dy-.033,.084),(dy+.012,.054)]
        arm=A.arm_skin(b,side,.13)
        cross=np.cross(d,[0,0,1])
        theta=np.linspace(0,math.tau,54 if not m.lod else 24,endpoint=False)
        pos=np.linspace(stations[0][0],stations[-1][0],57 if not m.lod else 28)
        rad=np.interp(pos,*np.array(stations).T)
        rings=[]
        for t,r in zip(pos,rad):
            fold=.006*np.cos(theta*5+t*9)*np.exp(-((t-.68)/.23)**2)
            for bend in (.365,.429,.606,.728):
                delta=t-bend-.025*np.sin(theta+7*bend)-.014*np.cos(2*theta)
                fold+=.010*(np.exp(-(delta/.024)**2)-.57*np.exp(-((delta-.025)/.022)**2))
            rings.append(sh+t*d+(r+fold)[:,None]*(np.cos(theta)[:,None]*cross+np.sin(theta)[:,None]*[0,0,1.0]))
        shape=loft(rings)
        m.add('dress',shape,'dress',arm,color=cloth,subdiv=2 if not m.lod else 1)
        cuff=tube([(wr+d*z,r,r) for z,r in [(-.047,.067),(-.035,.069),(.018,.059),(.027,.051)]],32 if not m.lod else 18)
        m.add('dress_trim',cuff,'cuff',arm,subdiv=2)
        for t in np.linspace(0,math.tau,16 if not m.lod else 9,endpoint=False):
            direction=math.cos(t)*cross+math.sin(t)*np.array([0,0,1])
            rib=[wr+.067*direction-.038*d,wr+.065*direction-.012*d,wr+.058*direction+.017*d]
            m.add('dress_trim',pipe(np.array(rib),.0024,5,False),'stitch',arm,subdiv=0)
        if side < 0:
            A.hand(m,b,side,'relaxed',scale=.89)
        A.leg(m,b,side,mat='skin',r=(.101,.087,.065,.075,.046))
        leg = m.parts[-1]
        p = leg['verts']
        y = p[:,1]
        p[:,2] += .014*np.exp(-((y-.79)/.13)**2)-.008*np.exp(-((y-.48)/.14)**2)
        leg['color'] = lambda p: mixc(np.ones(4), lin('#ecb5b4'),
                                      .30*np.exp(-((p[:,1]-.77)/.095)**2)+.13*smooth(.19,.38,p[:,1])*smooth(.82,.60,p[:,1]))
        at=np.array([side*j['ankle'][0],0,j['ankle'][2]])
        orient=(0,side*.10,0)
        foot=rigid('foot_'+n)
        for mat,length,width,height,heel,y0 in (
            ('shoe',.30,.081,.109,-.105,.036),('sole',.306,.084,.025,-.108,.023),
            ('sole',.113,.066,.027,-.107,.004),
        ):
            v,fc=A.shoe_shape(length,width,height,heel,y0=y0)
            m.add('shoes',(transform(v,at,orient),fc),mat,foot,subdiv=2 if not m.lod else 1)
        strap=np.array([[-.069,.077,.025],[-.035,.132,.045],[0,.141,.054],[.035,.132,.057],[.069,.077,.053]])
        m.add('shoes',pipe(transform(strap,at,orient),.010,8,False),'cuff',foot,subdiv=1)
        buckle=np.array([[.032,.130,.037],[.052,.118,.039],[.052,.117,.062],[.032,.131,.063]])
        m.add('shoes',pipe(transform(buckle*[side,1,1],at,orient),.0028,7),'ring',foot,subdiv=0)
        rim=np.array([[-.071,.054,.088],[-.051,.059,.155],[0,.059,.186],[.051,.059,.155],[.071,.054,.088]])
        m.add('shoes',pipe(transform(rim,at,orient),.0024,6,False),'binding',foot,subdiv=1)


def phone(m,b):
    j=A.joints(b)
    c=j['wrist']+j['dir']*.075+np.array([-.047,-.007,.065])
    m.bone('prop',c,'hand_L')
    skin=rigid('prop')
    def rounded(group, mat, center, half_x, half_y, r, depth, segments=13):
        theta=np.linspace(0,math.tau,segments*4,endpoint=False)
        xx,yy=np.cos(theta),np.sin(theta)
        xy=np.stack([(half_x-r)*np.sign(xx)+r*xx,(half_y-r)*np.sign(yy)+r*yy],axis=1)
        thickness=[(-depth/2,.97),(-depth*.26,1),(depth*.26,1),(depth/2,.97)]
        v,f=loft([np.column_stack([xy*s,np.repeat(z,len(xy))])+center for z,s in thickness])
        m.add(group,(v,f),mat,skin,subdiv=0)
    def ring(center,rx,ry,r,mat='ring'):
        a=np.linspace(0,math.tau,40,endpoint=False)
        m.add('prop',pipe(center+np.stack([rx*np.cos(a),ry*np.sin(a),0*a],axis=1),r,8),mat,skin,subdiv=0)
    rounded('prop','case',c,.078,.144,.015,.026)
    rounded('prop','glass',c+[0,0,-.0145],.07,.134,.012,.005)
    ring(c+[0,-.012,.014],.041,.041,.0022)
    rounded('prop','ring',c+[0,-.069,.014],.003,.011,.002,.003)
    bump=c+[-.043,.101,.014]
    rounded('prop','ring',bump,.027,.028,.009,.008)
    for dx,dy in [(-.009,.009),(.009,-.009)]:
        lens=bump+[dx,dy,.007]
        m.add('prop',ball(lens,.013,24,12,squash=(1,1,.27)),'lens',skin,subdiv=0)
        ring(lens,.013,.013,.0015)
        m.add('prop',ball(lens+[-.003,.004,.003],.003,12,8,squash=(1,1,.4)),'lens_glint',skin,subdiv=0)
    fc=c+[.005,.11,.015]
    m.add('prop',ball(fc,.006,12,8,squash=(1,1,.45)),'lens_glint',skin,subdiv=0)
    m.add('camera_flash',ball(fc+[0,0,.006],.019,18,10,squash=(1,1,.38)),'flash',skin,subdiv=0)
    rounded('prop','ring',c+[.078,.050,.003],.003,.024,.002,.009)
    rounded('prop','ring',c+[-.078,.055,.003],.003,.013,.002,.009)

    palm = rigid('hand_L')
    wrist = j['wrist']
    m.material('manicure','#c17f96',tint='#e8a8ba',outline=False)
    pads = [
        (wrist+[0,.013,0], .039,.035),
        (wrist+[.021,-.048,.017], .035,.038),
        (c+[.049,-.077,-.025], .036,.033),
        (c+[.049,-.111,-.022], .026,.020),
    ]
    m.add('hands',tube(pads,23,26), 'skin',palm,subdiv=2)
    for i in range(4):
        y=-.019-i*.023
        reach=.011+i*.004
        point=c+[.061-reach,y+.001,.017]
        joints=[(c+[.069,y-.027,-.029],.010,.009),
                (c+[.086,y-.005,-.012],.010,.009),
                (c+[.083,y+.004,.014],.009,.008),
                (point,.007,.006),(point+[-.008,0,-.001],.0027,.003)]
        m.add('hands',tube(joints,14,18),'skin',palm,subdiv=1)
        m.add('hands',ball(point+[0,0,.0055],.008,16,10,squash=(.78,.71,.31)),'manicure',palm,subdiv=1)
    thumb=[(wrist+[-.017,-.044,.020],.015,.014),(c+[.008,-.032,-.026],.014,.012),
           (c+[-.025,-.002,-.023],.011,.010),(c+[-.038,.018,-.021],.006,.006)]
    m.add('hands',tube(thumb,16,20),'skin',palm,subdiv=1)

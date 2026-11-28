"""Photo-inspired anime companion with asymmetric hair, a draped dress and a phone."""
import math

import numpy as np

import anatomy as A
from lib import Model, ball, lin, loft, rigid, smooth, transform, tube
from outfit import Body, fan, folds, pipe, with_sway

SKIN = '#efc2af'
HAIR = ('#211821', '#46303e')
DRESS = ('#30224d', '#1b1532')
RIM = '#ec86ff'


def hair_skin(bone, high, low):
    def weights(p):
        sway = .77 * smooth(high, low, p[:, 1])
        return {'head': 1-sway, bone: sway}
    return weights


def build(lod=0):
    m = Model('vazira', lod)
    b = dict(A.BUILD, ankle=.13, knee=.76, hip=1.39, waist=1.61, chest=1.91, shoulder=2.11, neck=2.23, head=2.68,
             hip_x=.103, shoulder_x=.263, upper=.425, fore=.385, head_scale=.91)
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
    to_world, tree = A.build_head(m, b)
    face = A.Face(m, to_world, tree)
    nodes = m.materials['ink_soft'].node_tree
    paint = nodes.nodes.new('ShaderNodeVertexColor')
    paint.layer_name = 'Color'
    nodes.links.new(paint.outputs['Color'], nodes.nodes['Principled BSDF'].inputs['Base Color'])
    nodes.links.new(paint.outputs['Alpha'], nodes.nodes['Principled BSDF'].inputs['Alpha'])
    eye = dict(x=.124, y=-.053, w=.147, up=.040, lo=.032, pu=2.6, qu=1.75, pl=2.2, ql=1.6, skew=.09, slant=.15,
               lash='#2d1a2c', lash_w=.014, wing=(.035, .017), lower=.34, white='#fff3ef', white_shade='#dfbfcf',
               iris=dict(rx=.037, ry=.044, dy=.003, top='#261625', mid='#68434d', low='#bc795e', ring='#291928',
                         glow='#edb08c', pupil=.43, pupil_color='#1a1120', lights=[(-.32,.46,.22,.8),(.4,-.41,.095,1)]))
    A.draw_eyes(face, eye)
    A.draw_brows(face, eye, dict(len=.111, gap=.029, w=.009, color='#482b38', arch=.016, in_y=-.011, out_y=-.004))
    A.draw_nose(face, y=-.168, color='#aa6b70', w=.017)
    A.draw_blush(face, .194, -.13, .057, .023, color='#ce657c', strength=.5)
    x = np.linspace(-.045,.045,33)
    lip = np.maximum(0, 1-(x/.045)**2)
    mid = -.231 + .004 * np.cos(x/.045 * math.pi)
    face.band('mouth_rest', np.stack([x, mid + lip * .009], axis=1), np.stack([x, mid - lip * .016], axis=1),
              lin('#d38d87'), 1.3, rows=6)
    A.draw_mouth(face, dict(y=-.232, w=.085, bend=.001, line=.0045, color='#8c4c57', lip='#f4b9af', open_h=.042))
    hair(m, to_world)
    outfit(m, b)
    phone(m, b)
    return m


def hair(m, w):
    first_lock = len(m.parts)
    A.scalp(m, w, lambda a: .32 - .58 * A.smooth(.18, 1.4, abs(math.remainder(a, math.tau))),
            inflate=.025, color=lin(HAIR[0]))
    for side in (-1, 1):
        for lane in range(5):
            A.lock(m, 'hair', w, [(side*(6+lane*4), 75+lane*2, 1.05), (side*(22+lane*12), 61, 1.15+lane*.012),
                                 (side*(56+lane*12), 29-lane*2, 1.20), (side*(83+lane*13), -16+lane, 1.16)],
                   .12+lane*.01, .025, n=29, k=12, colors=HAIR, twist=side*.25, split=1 if not m.lod else 0)
        for lane in range(2):
            A.lock(m, 'hair', w, [(side*(8+lane*9), 66, 1.09), (side*(25+lane*15), 48, 1.12),
                                 (side*(49+lane*14), 22, 1.19), (side*(72+lane*11), -12+lane*7, 1.19)],
                   .096-lane*.018,.026,n=34,k=12,colors=HAIR,twist=side*.38,split=0)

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
    for i in range(16 if not m.lod else 6):
        side = -1 if i%3 else 1
        t = rnd.uniform(-.025,.033)
        if side < 0:
            p = [(-.223+t,2.80,.176),(-.312+t,2.60,.176),(-.328+t,2.36+t,.16),
                 (-.293+t,2.14,.202),(-.303+t,1.89+t*3,.20+t)]
        else:
            p = [(.19+t,2.86,.159),(.29+t,2.68,.102),(.324+t,2.48+t,.039),(.316+t,2.25+t*4,-.025)]
        A.lock(m,'hair',w,p,.009+abs(t)*.17,.0026,mat='strands',raw=True,colors=('#2c1c2b','#694759'),
               n=44 if not m.lod else 23,k=8 if not m.lod else 6,subdiv=1,tip_p=2.8,split=0,
               skin=hair_skin('sway_hair_front' if side<0 else 'sway_hair_back',2.40,1.99))
    gloss = A.gloss(w, lo=.13, hi=.175, strength=.039)
    for part in m.parts[first_lock:]:
        if part['post']:
            part['post'] = gloss


def outfit(m, b):
    dress = Body([(.92,.239,.154,-.003),(1.02,.239,.159,-.001),(1.19,.242,.160,.001),(1.36,.237,.153,0),
                  (1.49,.183,.127,0),(1.60,.158,.115,0),(1.72,.169,.132,.005),(1.89,.198,.150,.013),
                  (2.03,.217,.139,.001),(2.11,.228,.108,-.009),(2.165,.175,.087,-.014),(2.188,.102,.08,-.012)])
    skin=with_sway(A.torso_skin(b),'sway_hem',1.32,.91)
    marks=[]
    for s in (-1,1):
        for front in (1,-1):
            marks+=fan(dress,(s*.152,1.58),[(s*.082,1.48),(s*.05,1.64)],.014,front)
            marks+=fan(dress,(s*.20,1.32),[(s*.11,1.37),(s*.070,1.24)],.018,front)
            marks+=fan(dress,(s*.136,.93),[(s*.137,1.13),(s*.19,1.19)],.015,front)
            marks+=fan(dress,(s*.188,2.07),[(s*.098,1.93),(s*.08,1.83)],.015,front)

    def cloth(p):
        phi=np.arctan2(p[:,0],p[:,2])
        tint=.23+.17*np.cos(phi*7+p[:,1]*3)+.10*np.sin(p[:,1]*12)
        tint+=.17*smooth(1.29,.93,p[:,1])
        return lin(DRESS[0])*(1-tint[:,None])+lin(DRESS[1])*tint[:,None]

    dress.add(m,'dress',skin,color=cloth,n=78 if not m.lod else 44,rows=60 if not m.lod else 31,
              subdiv=2 if not m.lod else 1,ripple=(9,.051),post=folds(marks,tint=(.71,.64,.83)))
    for y,r,mat in [(2.18,.012,'binding'),(.933,.0065,'binding'),(.951,.0025,'stitch')]:
        m.add('dress_trim',pipe(dress.loop(y,80 if not m.lod else 37,.004),r,8 if not m.lod else 6),mat,skin,subdiv=1)
    j = A.joints(b)
    for side,n in ((1,'L'),(-1,'R')):
        f=np.array([side,1,1])
        sh,wr,d=j['shoulder']*f,j['wrist']*f,j['dir']*f
        dy=b['upper']+b['fore']
        stations=[(-.075,.054),(-.035,.09),(.06,.127),(.14,.118),(.28,.103),(.42,.078),(.51,.091),(.65,.101),(dy-.052,.072),(dy+.012,.055)]
        arm=A.arm_skin(b,side,.13)
        cross=np.cross(d,[0,0,1])
        theta=np.linspace(0,math.tau,54 if not m.lod else 24,endpoint=False)
        pos=np.linspace(stations[0][0],stations[-1][0],57 if not m.lod else 28)
        rad=np.interp(pos,*np.array(stations).T)
        rings=[]
        for t,r in zip(pos,rad):
            fold=.004*np.cos(theta*6+t*12)+.008*np.cos(theta*3+t*19)*np.exp(-((t-.68)/.18)**2)
            rings.append(sh+t*d+(r+fold)[:,None]*(np.cos(theta)[:,None]*cross+np.sin(theta)[:,None]*[0,0,1.0]))
        shape=loft(rings)
        m.add('dress',shape,'dress',arm,color=cloth,subdiv=2 if not m.lod else 1)
        cuff=tube([(wr+d*z,r,r) for z,r in [(-.047,.067),(-.035,.069),(.018,.059),(.027,.051)]],32 if not m.lod else 18)
        m.add('dress_trim',cuff,'cuff',arm,subdiv=2)
        for t in np.linspace(0,math.tau,16 if not m.lod else 9,endpoint=False):
            direction=math.cos(t)*cross+math.sin(t)*np.array([0,0,1])
            rib=[wr+.067*direction-.038*d,wr+.065*direction-.012*d,wr+.058*direction+.017*d]
            m.add('dress_trim',pipe(np.array(rib),.0024,5,False),'stitch',arm,subdiv=0)
        A.hand(m,b,side,'grip' if side>0 else 'open',scale=.88,nails=False)
        A.leg(m,b,side,mat='skin',r=(.101,.086,.064,.075,.044))
        at=np.array([side*j['ankle'][0],0,j['ankle'][2]])
        orient=(0,side*.10,0)
        for mat, spec in [('shoe',(.275,.080,.117,-.099)),('sole',(.278,.081,.037,-.102))]:
            v, fc=A.shoe_shape(*spec,y0=.018,inflate=.002 if mat=='sole' else 0)
            m.add('shoes',(transform(v,at,orient),fc),mat,rigid('foot_'+n),subdiv=2 if not m.lod else 1)
        strap=np.array([[-.07,.053,.136],[-.039,.106,.148],[0,.123,.152],[.038,.106,.148],[.07,.053,.136]])
        m.add('shoes',pipe(transform(strap,at,orient),.010,8,False),'binding',rigid('foot_'+n),subdiv=1)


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

"""뜨끔이: 불 속성, 불씨 뿔 아기 염소. 선 네발, 뒤로 말린 코코아색 뿔 끝에 불씨가 달렸다. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup -t 4 --python tools/blender/tteukkeum.py -- shape|detail|bake
  $B -b --factory-startup -t 4 --python tools/blender/tteukkeum.py -- preview high|low|near <출력폴더>
표정: 당찬 장난꾸러기. 바깥 끝이 살짝 올라간 큰 눈, 속눈썹 둘, 한쪽 입꼬리만 올라간 웃음(눈꺼풀은 처진 눈·화난 눈으로 읽혀 뺐다).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

# 불꽃 모양 장식: plushlib 의 hard_shape 에 없는 'flame' 을 이 파일에서만 더한다.
# 뿌리 쪽이 통통하고(30% 지점이 가장 굵다) 끝이 뾰족한 물방울 단면, bend 로 끝이 휜다
_hard_shape = L.hard_shape
def _flame_shape(kind, Ln, r, twist=0.0, bend=0.0, *a, **k):
    if kind != 'flame': return _hard_shape(kind, Ln, r, twist, bend, *a, **k)
    import numpy as np
    rings = [(-0.08 * Ln, 0.55 * r)] + [(t * Ln, r * 1.4 * (0.6 + 2.0 * t) * (1 - t) ** 1.5 + 0.02 * r) for t in np.linspace(0, 1, 12)]
    V, F = L._rings(rings, 12, twist, bend / max(Ln, 1e-6)); return V, F, lambda p, q: 0
L.hard_shape = _flame_shape

RED, CREAM, COCOA = '#dc5536', '#f6dcb8', '#4b2731'      # 크림은 코드 #ffe6c4 보다 조금 눌러야 털에서 날아가지 않는다
EMBER, FLAME = '#ff7a14', '#ffd84a'
INK = '#3a1a22'

def face():
    """얼굴 자수(머리를 감싼 u, v ≈ 정면 x, y). 머리 중심 z 0.16, 반지름 약 0.4."""
    D = L.Decal(cz=0.16, radius=0.41)
    for sx, cx, cy in ((1, 0.205, 0.175), (-1, -0.2, 0.17)):
        D.eye(cx, cy, w=0.118, h=0.128, tilt=-sx * 0.12, sx=sx, ink=INK, iris=L.iris('#ff9a2e'),
              lid=0.0, skin=RED, lash=2)
    D.nose(0, 0.05, w=0.05, h=0.03, color=COCOA)
    # 한쪽만 올라간 웃음(뜨끔한 장난꾸러기): 가운데에서 왼쪽은 짧게, 오른쪽은 길게 올라간다
    d, al = D.path([(-0.045, -0.012), (-0.02, -0.022), (0.0, -0.024), (0.03, -0.018), (0.058, -0.0)], 0.0045)
    D.put(d, INK, along=al, lift=0.9)
    d, _ = D.path([(0.0, 0.02), (0.0, -0.022)], 0.004); D.put(d, INK, lift=0.9)
    # 이마에 불씨 무늬 천(털 있음)
    D.put(D.ell(0, 0.43, 0.045, 0.06), EMBER, emb=False)
    D.put(D.ell(0, 0.415, 0.022, 0.03), FLAME, emb=False)
    return D

# 뿔: 코드 체인과 같은 점·굵기(충돌체). 뒤로 말려 끝이 바깥·아래로. 끝 55%는 불씨 천
def horn(sx): return [(sx * 0.18, 0.44, 0.08, 0.15), (sx * 0.27, 0.66, 0.02, 0.145), (sx * 0.4, 0.82, -0.05, 0.125), (sx * 0.58, 0.9, -0.1, 0.095), (sx * 0.72, 0.82, -0.12, 0.035)]
# 귀: 옆으로 처진 납작한 귀(코드 체인과 같은 점)
def ear(sx): return [(sx * 0.36, 0.14, 0.08, 0.1), (sx * 0.56, 0.06, 0.08, 0.12), (sx * 0.76, -0.06, 0.06, 0.04)]
# 다리: 코드 standing() 이 만든 위치(윗다리는 충돌체 없음, 발굽은 있음). (x, z)
LEGS = {'FL': (0.139, 0.141), 'FR': (-0.179, -0.101), 'BL': (0.429, -0.239), 'BR': (0.111, -0.481)}

def legs():
    out = {}
    for k, (x, z) in LEGS.items():
        back = k[0] == 'B'; top = -0.432 if back else -0.398
        out['leg' + k] = dict(color=RED, seam=0.8, prims=[('C', (x, top + 0.04, z), (x, -0.6, z), 0.14, 0.108, 1)])
        out['hoof' + k] = dict(color=COCOA, seam=0.9, prims=[('C', (x, -0.64, z), (x, -0.74, z + 0.05), 0.106, 0.126, 1)])
    return out

SPEC = dict(
    id='tteukkeum',
    height=(-0.866, 0.995),          # 코드 부품 y 범위(발굽 바닥 ~ 뿔 위)
    panels={
        'head':   dict(color=RED, prims=[('E', (0, 0.16, 0.16), (0.44, 0.4, 0.37)),
                                         ('E', (0.2, 0.05, 0.25), (0.2, 0.17, 0.2)), ('E', (-0.2, 0.05, 0.25), (0.2, 0.17, 0.2))]),   # 볼살
        'muzzle': dict(color=CREAM, seam=0.5, prims=[('E', (0, 0.0, 0.42), (0.22, 0.16, 0.17))]),
        'beard':  dict(color=CREAM, seam=0.55, prims=L.tube([(0, -0.11, 0.46, 0.1), (0, -0.21, 0.475, 0.072), (0, -0.3, 0.455, 0.042), (0, -0.345, 0.44, 0.02)], 0, 1, flat=0.55)),   # 염소 턱수염
        'body':   dict(color=RED, prims=[('C', (-0.02, -0.33, 0.02), (0.27, -0.36, -0.36), 0.27, 0.29, 1)]),
        'bib':    dict(color=CREAM, seam=0.6, prims=[('E', (-0.02, -0.28, 0.17), (0.2, 0.22, 0.16))]),
        **legs(),
        'earL':   dict(color=RED, seam=0.8, prims=L.tube(ear(1), 0, 1, flat=0.5)),
        'earR':   dict(color=RED, seam=0.8, prims=L.tube(ear(-1), 0, 1, flat=0.5)),
        'hornL':  dict(color=COCOA, prims=L.tube(horn(1), 0, 0.45)),
        'hornR':  dict(color=COCOA, prims=L.tube(horn(-1), 0, 0.45)),
        'emberL': dict(color=EMBER, seam=0.6, prims=L.tube(horn(1), 0.45, 1)),
        'emberR': dict(color=EMBER, seam=0.6, prims=L.tube(horn(-1), 0.45, 1)),
        'tail':   dict(color=CREAM, seam=0.6, prims=[('C', (0.42, -0.24, -0.58), (0.54, 0, -0.68), 0.12, 0.05, 1)]),
    },
    back_seam=['head', 'body'],
    # 귀 안쪽 크림 펠트(앞면에만). 뿌리(머리와 만나는 골)에서 떼어 두어야 굽기에서 검은 점이 생기지 않는다
    appliques=[dict(panel='earL', a=(0.5, 0.075), b=(0.7, -0.03), r1=0.055, r2=0.02, color=CREAM),
               dict(panel='earR', a=(-0.5, 0.075), b=(-0.7, -0.03), r1=0.055, r2=0.02, color=CREAM)],
    # 뿔 끝 불씨: 위로 휘는 물방울 불꽃 세 갈래(주황 뿌리 → 노란 끝, 새틴 장식, 충돌체 없음). bend 는 끝을 가운데·위로 말아 올린다
    hard=[dict(shape='flame', color='#ffc400', deep='#ff2a00', at=(c, d, l, r, 0), bend=-sx * b)
          for sx in (1, -1)
          for c, d, l, r, b in (((sx * 0.6, 0.9, -0.1), (sx * 0.15, 1, -0.1), 0.28, 0.12, 0.34),     # 가운데 큰 불꽃(끝이 안쪽으로 휜다)
                                ((sx * 0.7, 0.84, -0.12), (sx * 0.75, 1, 0), 0.17, 0.075, 0.4),     # 바깥 갈래
                                ((sx * 0.5, 0.92, -0.08), (-sx * 0.3, 1, 0), 0.14, 0.065, 0.3))],   # 안쪽 갈래
    face_panels=['head', 'muzzle'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

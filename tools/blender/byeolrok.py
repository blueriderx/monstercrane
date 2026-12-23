"""별록이: 별 속성(희귀), 뿔 끝에 별이 달린 선 아기 사슴. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup --python tools/blender/byeolrok.py -- shape|detail|bake
  $B -b --factory-startup --python tools/blender/byeolrok.py -- preview high|low|near <출력폴더>
표정: 새침(살짝 내려온 연한 윗눈꺼풀, 긴 속눈썹 둘, 작은 미소). 희귀: 금빛 새틴 별 뿔 둘과 이마의 금실 별 자수.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

FAWN, WHITE, HOOF, ANTLER, GOLD, GOLD_DEEP = '#f9dca8', '#efe9e2', '#e8745a', '#c9862f', '#ffdc5e', '#e3ad2c'
INK = '#4a2412'

def star_d(D, cx, cy, R, inner=0.48, points=5, turn=0.0):
    """정면 별 모양 거리(대략): 각도마다 바깥 반지름을 꼭짓점 사이로 이은 값."""
    X, Y = D.X - cx, D.Y - cy; a = np.arctan2(X, Y) - turn; r = np.hypot(X, Y)
    k = 2 * math.pi / points; f = np.abs((a % k) - k / 2) / (k / 2)          # 꼭짓점 1, 사이 0
    return (r - R * (inner + (1 - inner) * f ** 1.6)) * 0.8

def face():
    D = L.Decal(cz=0.16, radius=0.4)
    D.col[:] = L.lin(FAWN)                      # 그림 바탕을 얼굴 천 색으로: 흰 바탕이 경계에서 번져 눈꺼풀 둘레에 밝은 테가 보였다
    D.put(star_d(D, 0, 0.44, 0.085), GOLD, angle=0.6, lift=1.1)           # 이마 금실 별(코드 버전 patch)
    for sx in (1, -1):
        D.eye(sx * 0.21, 0.2, w=0.108, h=0.135, tilt=sx * 0.06,   # 코드 버전 tilt 0.25 는 눈물방울처럼 처져 슬퍼 보였다
               sx=sx, iris=L.iris('#d9822b'), ink=INK, lash=2,
              lid=0.17, lid_angle=0.0, skin=FAWN, lid_ink='#c89a62')   # 눈꺼풀 선이 진하면 눈썹처럼 무거워 엄해 보였다
        D.put(D.ell(sx * 0.3, 0.06, 0.045, 0.028), '#f4a58f', emb=False)
    D.nose(0, 0.1, w=0.04, h=0.026, color=HOOF)
    D.mouth('smile', 0, 0.065, w=0.018, color=INK)
    return D

def leg(x, z, top=-0.34, knee=-0.58, base=-0.78):
    """standing() 의 다리 하나: 위(털, 충돌체 없음) + 발굽."""
    return (('C', (x, top, z), (x, knee, z), 0.124, 0.095, 1), ('C', (x, knee - 0.04, z), (x, base, z + 0.05), 0.093, 0.114, 1))

LEGS = {'F1': leg(-0.147, -0.057), 'F2': leg(0.107, 0.137), 'H1': leg(0.143, -0.437, -0.388, -0.6), 'H2': leg(0.397, -0.243, -0.388, -0.6)}
EAR = [(0.32, 0.26, 0.04, 0.09), (0.56, 0.32, 0, 0.15), (0.84, 0.36, -0.04, 0.035)]

def ear_panels(sx):
    pts = [(sx * x, y, z, r) for x, y, z, r in EAR]
    return {f'ear{sx}': dict(color=FAWN, prims=L.tube(pts, 0, 0.5, flat=0.5)), f'tip{sx}': dict(color=HOOF, seam=0.6, prims=L.tube(pts, 0.5, 1, flat=0.5))}

SPEC = dict(
    id='byeolrok',
    height=(-0.894, 0.57),           # 천 몸통만(뿔·별은 hard)
    panels={
        'head':   dict(color=FAWN, prims=[('E', (0, 0.19, 0.16), (0.42, 0.38, 0.36))]),
        'muzzle': dict(color=WHITE, seam=0.45, prims=[('E', (0, 0.04, 0.42), (0.2, 0.15, 0.15))]),
        'body':   dict(color=FAWN, prims=[('C', (-0.02, -0.28, 0.04), (0.27, -0.32, -0.34), 0.24, 0.27, 1)]),
        'chest':  dict(color=WHITE, seam=0.6, prims=[('E', (-0.02, -0.22, 0.19), (0.18, 0.22, 0.14))]),
        'tail':   dict(color=WHITE, seam=0.6, prims=[('C', (0.38, -0.18, -0.56), (0.5, 0.06, -0.66), 0.13, 0.05, 1)]),
        **{f'leg{k}': dict(color=FAWN, seam=0.8, prims=[v[0]]) for k, v in LEGS.items()},
        **{f'hoof{k}': dict(color=HOOF, toes=0, prims=[v[1]]) for k, v in LEGS.items()},
        **ear_panels(1), **ear_panels(-1),
    },
    back_seam=['head', 'body'],
    appliques=[],
    # 뿔(갈색 새틴 뿔) + 끝의 금빛 새틴 별(코드 버전 공 + 뿔 다섯 = 충돌체)
    hard=[dict(shape='horn', color=ANTLER, deep='#a86a22', at=((sx * 0.15, 0.48, 0.08), (sx * 0.12, 0.3, -0.06), 0.42, 0.08, 0), bend=0.0) for sx in (1, -1)]
         + [dict(shape='star', color=GOLD, deep=GOLD_DEEP, at=((sx * 0.3, 0.92, 0.02), (0, 0, 1), 0.26, 0.09, -sx * 0.15), points=5, inner=0.5) for sx in (1, -1)],
    face_panels=['head', 'muzzle'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

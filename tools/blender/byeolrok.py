"""별록이: 별 속성(희귀), 뿔 끝에 별이 달린 선 아기 사슴. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup --python tools/blender/byeolrok.py -- shape|detail|bake
  $B -b --factory-startup --python tools/blender/byeolrok.py -- preview high|low|near <출력폴더>
표정: 새침(큰 눈에 또렷한 반짝임, 바깥 속눈썹 셋, 올라간 입꼬리. 눈꺼풀 없음). 희귀: 금빛 새틴 별 뿔 둘과 이마의 금실 별 자수.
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

def star_eye(D, cx, cy, w, h, tilt, sx):
    """코드 버전 비율의 큰 눈: 갈색 외곽선은 눈 너비의 약 7%, 위쪽만 속눈썹 선으로 조금 두껍게, 짙은 큰 눈동자(0.62×0.68).
    D.eye 는 홍채가 0.82 라 눈이 커지면 테가 두꺼운 띠(너구리 무늬)로 보였다."""
    IR = L.iris('#d9822b')
    D.put(D.ell(cx, cy, w, h, tilt), INK, angle=0.2 * sx)
    for i, hx in enumerate(IR[1:]):                              # 홍채: 아래로 밝게. 가장 짙은 색(IR[0])을 바깥에 두면 그것이 띠로 보였다
        r = 1 - 0.42 * i
        D.put(D.ell(cx, cy - 0.004 - 0.03 * (1 - r), w * 0.93 * (0.74 + 0.26 * r), h * 0.93 * r, tilt), hx, angle=1.45 + 0.1 * sx, lift=1.05)
    D.put(D.ell(cx, cy - 0.006, w * 0.62, h * 0.68, tilt), '#141629', angle=1.5, lift=1.1)
    arc = [(cx + w * math.cos(a), cy + h * math.sin(a)) for a in np.linspace(0.35, math.pi - 0.35, 13)]   # 위쪽 속눈썹 선
    d, _ = D.path(arc, [0.006 + 0.006 * math.sin(math.pi * t) for t in np.linspace(0, 1, 13)]); D.put(d, INK, angle=0.2 * sx)
    for k in range(3):                                           # 바깥 속눈썹 셋
        a = 0.55 - 0.32 * k; x0, y0 = cx + sx * w * math.cos(a), cy + h * math.sin(a)
        d, _ = D.path([(x0, y0), (x0 + sx * 0.03 * math.cos(a + 0.25), y0 + 0.03 * math.sin(a + 0.25))], [0.0048, 0.0022]); D.put(d, INK, angle=1.2 * sx)

def face():
    D = L.Decal(cz=0.16, radius=0.4)
    D.col[:] = L.lin(FAWN)                      # 그림 바탕을 얼굴 천 색으로: 흰 바탕이 경계에서 번져 눈꺼풀 둘레에 밝은 테가 보였다
    D.put(star_d(D, 0, 0.47, 0.11), GOLD, angle=0.6, lift=1.1)            # 이마 금실 별(코드 버전 patch 보다 조금 크게)
    for sx in (1, -1):
        # 코드 버전처럼 큰 눈(지름 약 1.3배), 눈꺼풀 없음. 새침함은 바깥 속눈썹 셋과 올라간 입꼬리로
        cx, cy, w, h = sx * 0.22, 0.23, 0.14, 0.175
        star_eye(D, cx, cy, w, h, sx * 0.06, sx)
        D.put(D.ell(cx + sx * w * 0.3, cy + h * 0.3, w * 0.3, h * 0.23, 0.3 * sx), '#ffffff', angle=0.4, lift=1.35)   # 또렷한 큰 반짝임
        D.put(D.ell(cx - sx * w * 0.32, cy - h * 0.42, w * 0.13, h * 0.11), '#ffffff', angle=0.4, lift=1.3)
        D.put(star_d(D, cx - sx * w * 0.05, cy + h * 0.02, 0.022, inner=0.4, points=4), '#fff6d0', angle=0.4, lift=1.3)   # 눈 속 작은 별빛
        D.put(D.ell(sx * 0.33, 0.02, 0.045, 0.028), '#f4a58f', emb=False)   # 볼: 큰 눈 아래로 비켜
    D.nose(0, 0.1, w=0.04, h=0.026, color=HOOF)
    D.mouth('smile', 0, 0.065, w=0.018, color=INK)
    for sx in (1, -1):                                                         # 살짝 올라간 입꼬리
        d, al = D.path([(sx * 0.028, 0.037), (sx * 0.038, 0.047)], 0.0038); D.put(d, INK, along=al, lift=0.9)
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

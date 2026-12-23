"""뿌우리: 소리 속성, 나팔처럼 벌어진 귀와 나팔 코를 가진 앉은 아기 코끼리. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup --python tools/blender/ppuuri.py -- shape|detail|bake
  $B -b --factory-startup --python tools/blender/ppuuri.py -- preview high|low|near <출력폴더>
표정: 당참(활짝 뜬 눈, 둥글게 올라간 눈썹, 코 양옆 입꼬리). 귀 안쪽은 금빛 새틴 나팔(덧댄 천 두 겹).
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

PURPLE, LILAC, GOLD, GOLD_DEEP = '#9778dc', '#e6dbff', '#ffc93d', '#d89a22'
# 나팔 안쪽: 바깥에서 안으로 금·진한 금이 번갈아(겹 주름), 가운데는 어두운 구멍
BELL_RINGS = [(0.265, GOLD), (0.215, GOLD_DEEP), (0.175, GOLD), (0.13, GOLD_DEEP), (0.095, GOLD), (0.055, '#7a4f12')]
INK = '#3a2a6e'

def face():
    D = L.Decal(cz=0.04, radius=0.42)
    D.col[:] = L.lin(PURPLE)                      # 그림 바탕을 얼굴 천 색으로: 흰 바탕이 경계에서 번져 눈꺼풀 둘레에 밝은 테가 보였다
    for sx in (1, -1):
        D.eye(sx * 0.225, 0.2, w=0.09, h=0.102, tilt=sx * 0.05, sx=sx, iris=L.iris('#ffc93d'), ink=INK, lash=1)
        D.brow(sx * 0.215, 0.335, w=0.075, angle=-0.05, arch=0.016, thick=0.0055, color=INK, sx=sx)
        pts = [(sx * (0.11 + 0.05 * t), 0.0 + 0.022 * t * t - 0.01) for t in [i / 6 for i in range(7)]]   # 코 옆 웃는 입꼬리
        d, al = D.path(pts, 0.0045); D.put(d, INK, along=al, lift=0.9)
        D.put(D.ell(sx * 0.3, 0.07, 0.05, 0.03), '#f2a6c8', emb=False)     # 볼 홍조
    return D

# 코: 머리에서 내려와 앞으로 뻗고 끝이 위로 들린다. 세 마디(마디 사이 꿰맨 주름)
TRUNK = [(0, 0.06, 0.34, 0.15), (0, -0.13, 0.5, 0.125), (0, -0.17, 0.68, 0.11), (0, 0.02, 0.8, 0.115)]

def disc(c, n, R, thick):
    """법선 n 을 향한 납작한 원반(캡슐 축을 원반 면 안에 두면 plushlib 의 납작한 축 v 가 n 이 된다)."""
    n = np.array(n, float); n /= np.linalg.norm(n); w = np.cross([0, 0, 1.0], n); w /= np.linalg.norm(w); u = np.cross(n, w) * 0.005
    c = np.array(c, float); return ('C', tuple(c - u), tuple(c + u), R, R, thick / R)

def bell_n(sx):
    """코드 버전 귀 원반의 법선: rot (-0.1, ±0.45, 0)."""
    a = 0.45 * sx; return np.array([math.sin(a) * math.cos(0.1), 0.1, math.cos(a) * math.cos(0.1)])

def horn(sx):
    """축음기 나팔 귀: 목(머리 옆) → 두 단 벌어짐 → 나팔 입(코드 버전 원반 자리). 단마다 다른 천이라 꿰맨 테가 생긴다."""
    c = np.array([sx * 0.63, 0.37, 0.03]); n = bell_n(sx); T = np.array([sx * 0.5, 0.33, -0.07]); Q = c - 0.26 * n
    B = lambda t: (1 - t) ** 2 * T + 2 * (1 - t) * t * Q + t * t * c                  # 목 → 나팔 입 휜 축(2차 베지어)
    dB = lambda t: 2 * (1 - t) * (Q - T) + 2 * t * (c - Q)                              # 원반 법선 = 축 방향
    mid = [disc(B(t), dB(t), R, 0.09) for t, R in ((0.4, 0.13), (0.62, 0.18), (0.82, 0.25))]
    return {f'throat{sx}': dict(color=PURPLE, seam=0.7, prims=[('C', (sx * 0.34, 0.26, -0.06), tuple(T), 0.11, 0.12, 1)]),
            f'flare{sx}':  dict(color=PURPLE, seam=0.8, prims=mid),
            f'bell{sx}':   dict(color=PURPLE, prims=[disc(c, n, 0.33, 0.105)])}

def nails(panel, x, y, r=0.028):
    return [dict(panel=panel, a=(x + dx, y + 0.004), b=(x + dx, y),   # a≠b: 같으면 plushlib seg2 가 0 으로 나눈다
             r1=r, r2=r, color=LILAC) for dx in (-0.055, 0, 0.055)]

SPEC = dict(
    id='ppuuri',
    height=(-0.84, 0.70),
    panels={
        'head':   dict(color=PURPLE, prims=[('E', (0, 0.18, 0.04), (0.44, 0.4, 0.37))]),
        'trunk1': dict(color=PURPLE, seam=0.6, prims=L.tube(TRUNK, 0, 0.36)),
        'trunk2': dict(color=PURPLE, seam=0.5, prims=L.tube(TRUNK, 0.36, 0.7)),
        'trunk3': dict(color=PURPLE, seam=0.5, prims=L.tube(TRUNK, 0.7, 1)),
        **horn(1), **horn(-1),
        'bellT':  dict(color=PURPLE, seam=0.5, prims=[disc((0, 0.07, 0.83), (0, 0.85, 0.53), 0.13, 0.05)]),   # 코끝 나팔 입
        'body':   dict(color=PURPLE, prims=[('C', (0, -0.46, -0.12), (0, -0.18, 0), 0.37, 0.25, 1)]),
        'belly':  dict(color=LILAC, seam=0.6, prims=[('E', (0, -0.42, 0.13), (0.22, 0.24, 0.17))]),
        'hauL':   dict(color=PURPLE, seam=0.7, prims=[('E', (0.29, -0.52, 0.02), (0.18, 0.23, 0.27))]),
        'hauR':   dict(color=PURPLE, seam=0.7, prims=[('E', (-0.29, -0.52, 0.02), (0.18, 0.23, 0.27))]),
        'footL':  dict(color=PURPLE, prims=[('E', (0.33, -0.74, 0.24), (0.14, 0.1, 0.2))]),
        'footR':  dict(color=PURPLE, prims=[('E', (-0.33, -0.74, 0.24), (0.14, 0.1, 0.2))]),
        'legL':   dict(color=PURPLE, seam=0.85, prims=[('C', (0.13, -0.26, 0.16), (0.13, -0.6, 0.25), 0.115, 0.1, 1)]),
        'legR':   dict(color=PURPLE, seam=0.85, prims=[('C', (-0.13, -0.26, 0.16), (-0.13, -0.6, 0.25), 0.115, 0.1, 1)]),
        'pawL':   dict(color=PURPLE, prims=[('E', (0.13, -0.73, 0.31), (0.125, 0.105, 0.155))]),
        'pawR':   dict(color=PURPLE, prims=[('E', (-0.13, -0.73, 0.31), (0.125, 0.105, 0.155))]),
    },
    back_seam=['head', 'body'],
    # 귀 안쪽: 금빛 새틴 나팔 + 안쪽 진한 금(나팔 구멍). 발톱 셋은 연보라 펠트
    appliques=[dict(panel=f'bell{sx}', a=(sx * (0.645 + 0.006 * k), 0.375), b=(sx * (0.645 + 0.006 * k), 0.37), r1=r * 0.98, r2=r, color=col, kind='satin')
               for sx in (1, -1) for k, (r, col) in enumerate(BELL_RINGS)]
             + nails('footL', 0.33, -0.77) + nails('footR', -0.33, -0.77) + nails('pawL', 0.13, -0.77, 0.025) + nails('pawR', -0.13, -0.77, 0.025),
    # 코끝 나팔 테(금빛 새틴 고리). 코드 버전은 충돌체 없는 장식
    # 나팔 테(금빛 새틴 고리): 귀 둘(충돌체 원반 가장자리) + 코끝(코드 버전은 충돌체 없는 장식)
    hard=[dict(shape='ring', kind='satin', color=GOLD, deep=GOLD_DEEP, at=(tuple(np.array([sx * 0.63, 0.37, 0.03]) + bell_n(sx) * 0.05), tuple(bell_n(sx)), 0.325, 0.036, 0)) for sx in (1, -1)]
         + [dict(shape='ring', kind='satin', color=GOLD, deep=GOLD_DEEP, at=((0, 0.085, 0.845), (0, 0.85, 0.53), 0.115, 0.026, 0)),
            dict(shape='ring', kind='satin', color=GOLD_DEEP, deep='#7a4f12', at=((0, 0.08, 0.84), (0, 0.85, 0.53), 0.05, 0.03, 0))],
    face_panels=['head'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

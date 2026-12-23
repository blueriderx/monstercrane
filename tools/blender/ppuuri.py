"""뿌우리: 소리 속성, 나팔꽃 귀 코끼리. 버터색 서양배 몸에 크기가 다른 보라 나팔꽃 두 송이가 머리 위로 V자로 피고,
코는 한쪽으로 휘어 올라가 끝이 금테 나팔 입으로 벌어진다. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup -t 4 --python tools/blender/ppuuri.py -- shape|detail|bake
  $B -b --factory-startup -t 4 --python tools/blender/ppuuri.py -- preview high|low|near <출력폴더>
표정: 신남(나팔을 부는 중). 크게 뜬 보라 눈, 속눈썹, 연분홍 볼, 코 밑 작은 웃음.
유사성: 분홍 몸 + 원반 귀(소곤룡·코코리)를 피해 노랑 몸 + 위로 솟은 꽃 귀로 바꿨다. 노랑 몸에 붉은 볼은 피카츄라 볼은 연분홍.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

YELLOW, CREAM = '#eec760', '#fbefcf'     # 노랑·크림은 코드보다 조금 눌러야 털에서 날아가지 않는다
VIOLET, VIOLET_DEEP, THROAT, STRIPE = '#7a5fe0', '#4b3aa8', '#fff3cf', '#f6f1ff'
GOLD, INK = '#d8952a', '#3a2a6e'   # 금테: 몸 노랑과 갈리게 진한 놋쇠색

def disc(c, n, R, thick):
    """법선 n 을 향한 납작한 원반(캡슐 축을 원반 면 안에 두면 plushlib 의 납작한 축 v 가 n 이 된다)."""
    n = np.array(n, float); n /= np.linalg.norm(n); w = np.cross([0, 0, 1.0], n); w /= np.linalg.norm(w); u = np.cross(n, w) * 0.005
    c = np.array(c, float); return ('C', tuple(c - u), tuple(c + u), R, R, thick / R)

def flower(sx, k, deg):
    """dolls.js morningGlory 와 같은 자리: 꽃대(목에서 벌어짐) → 짙은 안쪽 원반 → 꽃잎 다섯 장(물결 가장자리).
    목·별 줄은 정면 덧댄 천(꽃이 앞으로 0.85 기울어 정면에서 보인다)."""
    t = math.radians(deg); B = np.array([0.22 * sx, 0.44, -0.02]); d = np.array([math.sin(t) * sx, math.cos(t), -0.05])
    at = lambda l: B + d * l * k
    g, al = -t * sx, 0.85
    def W(v):
        x, y, z = v; X, Y = x * math.cos(g) - y * math.sin(g), x * math.sin(g) + y * math.cos(g)
        return np.array([X, Y * math.cos(al) - z * math.sin(al), Y * math.sin(al) + z * math.cos(al)])
    C = at(0.5); n = W((0, 1, 0)); on = lambda r, f, h: C + W((math.cos(f) * r, h, math.sin(f) * r))
    fs = [((j + 0.25) / 5) * 2 * math.pi for j in range(5)]
    stem = [('C', tuple(B), tuple(at(0.38)), 0.06, 0.12, 1)] + [disc(at(l), d, R * k, 0.05) for l, R in ((0.3, 0.1), (0.38, 0.13), (0.44, 0.16))]
    panels = {f'stem{sx}':  dict(color=VIOLET, kind='felt', seam=0.7, prims=stem),
              f'cup{sx}':   dict(color=VIOLET_DEEP, kind='felt', seam=0.5, prims=[disc(on(0, 0, 0.01), n, 0.19 * k, 0.08)]),
              f'petal{sx}': dict(color=VIOLET, kind='felt', seam=0.6, prims=[disc(on(0.22 * k, f, 0.05), n, 0.135 * k, 0.07) for f in fs])}
    c2 = on(0, 0, 0.06)[:2]
    aps = [dict(panel=f'cup{sx}', a=tuple(c2), b=tuple(c2 + (0, 0.002)), r1=0.085 * k, r2=0.085 * k, color=THROAT)]
    aps += [dict(panel=p, a=tuple(on(0.07 * k, f, 0.08)[:2]), b=tuple(on(0.3 * k, f, 0.1)[:2]), r1=0.013, r2=0.007, color=STRIPE)
            for f in fs for p in (f'petal{sx}', f'cup{sx}')]
    return panels, aps

# 코: 한쪽(인형 왼쪽 = +x)으로 휘어 올라간다. 끝은 금테 나팔 입
TRUNK = [(0, 0.07, 0.32, 0.14), (0.14, -0.19, 0.5, 0.12), (0.38, -0.14, 0.62, 0.1)]
MOUTH_N = np.array([0.55, 0.62, 0.56]); MOUTH_N /= np.linalg.norm(MOUTH_N)
TIP = np.array(TRUNK[-1][:3])

def face():
    D = L.Decal(cz=0.05, radius=0.39)
    D.col[:] = L.lin(YELLOW)                       # 바탕을 얼굴 천 색으로: 흰 바탕이 경계에서 번진다
    for sx in (1, -1):
        D.eye(sx * 0.2, 0.22, w=0.108, h=0.124, tilt=0, sx=sx, iris=L.iris('#7a5fe0'), ink=INK, lash=1)
        D.put(D.ell(sx * 0.3, 0.1, 0.05, 0.034), '#f4a9c0', emb=False)     # 연분홍 볼
    D.mouth('smile', 0, -0.03, w=0.03, color=INK)
    return D

def nails(panel, x, y, r=0.026):
    return [dict(panel=panel, a=(x + dx, y + 0.004), b=(x + dx, y), r1=r, r2=r, color=CREAM) for dx in (-0.05, 0, 0.05)]

FL, FL_AP = flower(-1, 1.3, 36)
FR, FR_AP = flower(1, 1.1, 50)
m0, m1 = TIP + MOUTH_N * 0.03, TIP + MOUTH_N * 0.08

SPEC = dict(
    id='ppuuri',
    height=(-0.82, 1.2),              # 코드 부품 y 범위(발 아래 ~ 왼쪽 꽃 위)
    panels={
        'head':   dict(color=YELLOW, prims=[('E', (0, 0.2, 0.05), (0.4, 0.36, 0.35))]),
        'body':   dict(color=YELLOW, prims=[('E', (0, -0.42, 0.02), (0.44, 0.36, 0.38)), ('C', (0, -0.3, 0.02), (0, 0.02, 0.04), 0.4, 0.32, 1)]),
        'belly':  dict(color=CREAM, seam=0.6, prims=[('E', (0, -0.4, 0.25), (0.26, 0.24, 0.18))]),
        'trunk1': dict(color=YELLOW, seam=0.6, prims=L.tube(TRUNK, 0, 0.5)),
        'trunk2': dict(color=YELLOW, seam=0.5, prims=L.tube(TRUNK, 0.5, 1)),
        'mouthT': dict(color=GOLD, kind='felt', seam=0.6, prims=[disc(m0, MOUTH_N, 0.12, 0.05), disc(m1, MOUTH_N, 0.18, 0.05)]),
        **FL, **FR,
        'armL':   dict(color=YELLOW, seam=0.85, prims=[('C', (0.36, -0.2, 0.08), (0.44, -0.38, 0.22), 0.11, 0.09, 1)]),
        'armR':   dict(color=YELLOW, seam=0.85, prims=[('C', (-0.36, -0.2, 0.08), (-0.44, -0.38, 0.22), 0.11, 0.09, 1)]),
        'footL':  dict(color=YELLOW, seam=0.85, toes=1, prims=[('E', (0.22, -0.72, 0.18), (0.15, 0.1, 0.18))]),
        'footR':  dict(color=YELLOW, seam=0.85, toes=1, prims=[('E', (-0.22, -0.72, 0.18), (0.15, 0.1, 0.18))]),
    },
    back_seam=['head', 'body'],
    # 나팔 입 안쪽 짙은 구멍, 꽃 목·별 줄, 발톱 셋(크림 펠트)
    appliques=[dict(panel='mouthT', a=tuple(m1[:2]), b=tuple(m1[:2] + (0, 0.002)), r1=0.072, r2=0.072, color=VIOLET_DEEP)]
              + FL_AP + FR_AP + nails('footL', 0.22, -0.75) + nails('footR', -0.22, -0.75),
    hard=[],
    face_panels=['head'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.6,
)

if __name__ == '__main__':
    L.run(SPEC)

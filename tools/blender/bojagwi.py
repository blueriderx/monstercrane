"""보자귀: 꿈 속성 보자기 유령. 남색 몸 아래로 남색·연보라 자락 열 개, 머리 위 보자기 매듭(분홍 안감)과 금빛 초승달, 조각보 덧천(흰 홈질).
사용법은 README.md "한 종 만드는 순서". 기존 몬스터: js/dolls.js 의 모양·색·표정 그대로(빛나는 금빛 눈, 연노랑 ω 입, 보라 볼).
dolls.js 에 있고 plushlib 에 없는 덧천 윤곽(square)과 등 홈질은 이 파일에서 더한다.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

TINT, NAVY, LAV, PINK, GOLD, TEAL = '#4a4aa8', '#3d409c', '#8b80de', '#f27f9d', '#ffd54a', '#62c9b3'
FACE = dict(eyes=dict(x=0.18, y=0.12, r=0.115, iris=GOLD, glow=1), mouth=dict(type='cat', y=-0.05, w=0.055, color='#ffe9a8'),
            cheeks=dict(x=0.33, y=0.0, r=0.055, color='#b06fe0'))   # js/dolls.js 에서 그대로

# ── dolls.js SHAPES.square(모서리를 깎은 네모) 윤곽 ───────
_SQ = np.array([[0.85, 0.6], [0.6, 0.85], [-0.6, 0.85], [-0.85, 0.6], [-0.85, -0.6], [-0.6, -0.85], [0.6, -0.85], [0.85, -0.6]])
def _square_r(a):
    """각도 a 방향으로 팔각 윤곽까지의 반지름(볼록 다각형: 변마다 n·p = c 인 직선)."""
    d = np.stack([np.cos(a), np.sin(a)], 1); best = np.full(len(a), 9.0)
    for p, q in zip(_SQ, np.roll(_SQ, -1, 0)):
        n = np.array([q[1] - p[1], p[0] - q[0]]); n /= np.linalg.norm(n); c = n @ p; dn = d @ n
        best = np.where(dn > 1e-6, np.minimum(best, c / np.maximum(dn, 1e-6)), best)
    return best
_outline_q = L.outline_q
def outline_q(P2, ap):
    if ap.get('shape') != 'square': return _outline_q(P2, ap)
    r = np.array(ap['r'], float); D = (P2 - ap['at']) / r; ang = np.arctan2(D[:, 1], D[:, 0]) % (2 * math.pi)
    return np.hypot(D[:, 0], D[:, 1]) / _square_r(ang), r.min() * 0.85, ang
L.outline_q = outline_q

def back_stitch(tint, top=0.36, bottom=-0.52):
    """등 가운데 홈질(plush.js stitches 와 같게): 0.05 마다 길이 0.03 땀, 색 = tint × 0.45(선형)."""
    c = L.srgb(L.lin(tint) * 0.45); col = '#' + ''.join(f'{int(round(v * 255)):02x}' for v in np.clip(c, 0, 1))
    return [dict(panel=None, a=(0, y - 0.015), b=(0, y + 0.015), r1=0.0055, r2=0.0055, color=col, kind='thread', side=-1) for y in np.arange(top, bottom, -0.05)]

def face():
    D = L.Decal(cz=0.0, radius=0.44); L.dolls_face(D, FACE, skin=NAVY); return D

# 초승달: dolls.js 의 일곱 마디(0.7 ~ 4.8 라디안 호, 가운데가 굵다)를 한 줄기 금빛 새틴으로
MOON = [(0.02 + math.cos(0.7 + k / 7 * 4.1) * 0.2, 0.95 + math.sin(0.7 + k / 7 * 4.1) * 0.2, 0, 0.02 + 0.075 * math.sin(k / 7 * math.pi)) for k in range(8)]
panels = {
    'head':  dict(color=NAVY, prims=[('E', (0, 0.14, 0), (0.47, 0.42, 0.43)), ('C', (0, 0.0, 0), (0, -0.38, 0), 0.41, 0.42, 1)]),   # 머리와 몸이 한 장
    'knot':  dict(color=LAV, seam=0.8, prims=[('E', (0, 0.57, 0), (0.14, 0.12, 0.14))]),
    'moon':  dict(color=GOLD, kind='satin', seam=0.6, prims=L.tube(MOON, 0, 1, n=28)),
}
for i in range(10):                     # dolls.js ring(10): 보자기 자락
    a = i / 10 * 2 * math.pi; odd = i % 2
    panels[f'hem{i}'] = dict(color=LAV if odd else NAVY, seam=0.85, prims=[('C', (math.sin(a) * 0.32, -0.34, math.cos(a) * 0.32), (math.sin(a) * 0.54, -0.7 + odd * 0.05, math.cos(a) * 0.54), 0.17, 0.12, 1)])
for sx, k in ((1, 'R'), (-1, 'L')):
    panels['tie' + k] = dict(color=NAVY, seam=0.85, prims=[('C', (sx * 0.05, 0.56, -0.02), (sx * 0.44, 0.74, -0.06), 0.09, 0.17, 0.5)])   # 매듭 귀
    panels['lining' + k] = dict(color=PINK, seam=0.6, prims=[('C', (sx * 0.2, 0.64, 0.05), (sx * 0.43, 0.74, 0.0), 0.05, 0.12, 0.4)])

SPEC = dict(
    id='bojagwi',
    height=(-0.82, 1.22),              # 코드 부품 y 범위(자락 끝 ~ 초승달 위)
    panels=panels,
    back_seam=['head'],
    # 조각보 덧천: 앞 청록·분홍 네모와 이마 금별, 뒤 청록 네모(흰 홈질). 네모는 코드처럼 그 자리 맨 앞 천(자락 포함)에 붙는다. 등 홈질 + 상표
    appliques=[dict(panel=None, shape='square', at=(0.2, -0.33), r=(0.14, 0.14), color=TEAL, stitch='#ffffff'),
               dict(panel=None, shape='square', at=(-0.22, -0.26), r=(0.12, 0.12), color=PINK, stitch='#ffffff'),
               dict(panel='head', shape='star', at=(0, 0.4), r=(0.07, 0.07), color=GOLD),
               dict(panel=None, shape='square', at=(-0.1, -0.05), r=(0.16, 0.16), color=TEAL, side=-1, stitch='#ffffff'),
               L.label((0.2, -0.42))] + back_stitch(TINT),
    hard=[],
    face_panels=['head'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

"""꾸륵돌: 바위 속성, 등에 조약돌을 얹은 통통한 개구리. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup --python tools/blender/kkureukdol.py -- shape|detail|bake
  $B -b --factory-startup --python tools/blender/kkureukdol.py -- preview high|low|near <출력폴더>
표정: 느긋하게 졸린 눈(눈꺼풀이 반쯤), 넓게 웃는 입. 조약돌은 털 없는 펠트 장식(plushlib 에 없는 'pebble' 모양을 이 파일에서 더한다).
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

SKIN, BELLY, FEET = '#e3a850', '#fff0cf', '#b8742c'
INK = '#6b4318'

# 조약돌: 납작한 타원체(털 없음). at=(중심, 깊이 방향, 그 방향 지름, 가로 반지름, 비틀기), inner = 세로/가로 비
_shape = L.hard_shape
def _pebble(kind, Ln, r, twist=0.0, bend=0.0, sides=6, points=5, inner=0.45, span=0.75):
    if kind != 'pebble': return _shape(kind, Ln, r, twist, bend, sides, points, inner, span)
    h = Ln / 2 * 1.04; zs = [h * math.sin(t) for t in [i / 8 * math.pi - math.pi / 2 for i in range(1, 8)]]
    rings = [(z, r * 1.06 * math.sqrt(max(0.0, 1 - (z / h) ** 2)) * (1 + 0.05 * math.sin(3 * z / h + twist))) for z in zs]   # 조금 찌그러진 돌
    V, F = L._rings(rings, 12, twist, 0.0, inner)
    return V, F, lambda p, q: 0
L.hard_shape = _pebble

def pebble(c, r, color, deep, tilt=(0, 0, -1), twist=0.0):
    """코드 버전 돌(타원체 c, r=(x, y, z))과 같은 자리·크기. 충돌체가 그 타원체다."""
    return dict(shape='pebble', kind='felt', color=color, deep=deep, at=(c, tilt, 2 * r[2], r[0], twist), inner=r[1] / r[0])

def face():
    """눈은 머리 위 두 혹에. 느긋한 반쯤 감은 눈 + 넓은 미소 + 콧구멍 둘."""
    D = L.Decal(cz=0.0, radius=0.46)
    D.col[:] = L.lin(SKIN)                      # 그림 바탕을 얼굴 천 색으로: 흰 바탕이 경계에서 번져 눈꺼풀 둘레에 밝은 테가 보였다
    for sx in (1, -1):
        # 눈 전체(테두리 포함)를 눈 혹 안에: 혹-머리 봉제선이 정면에서 y≈0.24~0.27 이라 눈 아래끝을 그 위로.
        # 졸린 느낌은 윗눈꺼풀로만. 혹 옆면에 감겨 바깥이 처져 보이므로(슬픈 눈) 안쪽을 살짝 내려 상쇄. 진한 눈꺼풀 선은 눈썹처럼 무거워 보여 몸보다 조금 진한 색
        D.eye(sx * 0.32, 0.362, w=0.09, h=0.092, tilt=0.0, sx=sx, iris=L.iris('#d0701c'), ink='#3a2410',
              lash=0, lid=0.2, lid_angle=-0.05, skin=SKIN, lid_ink='#c9903f')
        D.put(D.ell(sx * 0.05, 0.13, 0.013, 0.010), INK)                     # 콧구멍
        D.put(D.ell(sx * 0.33, 0.12, 0.06, 0.035), '#f0907a', emb=False)     # 볼 홍조(무늬 천)
    pts = [(t * 0.17, 0.035 - 0.05 * (1 - t * t) + 0.012 * t ** 4) for t in [i / 12 * 2 - 1 for i in range(13)]]
    d, al = D.path(pts, 0.0048); D.put(d, INK, along=al, lift=0.9)
    for s in (1, -1):                                                        # 입꼬리 살짝 올림
        d, al = D.path([(s * 0.17, 0.047), (s * 0.19, 0.062)], 0.004); D.put(d, INK, along=al, lift=0.9)
    return D

SPEC = dict(
    id='kkureukdol',
    height=(-0.81, 0.5),             # 천 몸통(조약돌 제외) y 범위: 발바닥 ~ 눈 혹 꼭대기. 돌은 hard 라 그대로 얹힌다
    panels={
        'head':  dict(color=SKIN, prims=[('E', (0, 0, 0.12), (0.55, 0.34, 0.39))]),
        'domeL': dict(color=SKIN, seam=0.7, prims=[('E', (0.3, 0.3, 0.16), (0.2, 0.2, 0.2))]),       # 코드보다 0.02 위·0.02 앞(눈 자리, 충돌체 0.05 안)
        'domeR': dict(color=SKIN, seam=0.7, prims=[('E', (-0.3, 0.3, 0.16), (0.2, 0.2, 0.2))]),
        'body':  dict(color=SKIN, prims=[('E', (0, -0.34, -0.12), (0.5, 0.38, 0.44))]),
        'belly': dict(color=SKIN, seam=0.45, prims=[('E', (0, -0.29, 0.22), (0.42, 0.28, 0.31))]),
        'hipL':  dict(color=SKIN, seam=0.8, prims=[('E', (0.5, -0.44, -0.1), (0.2, 0.27, 0.29))]),
        'hipR':  dict(color=SKIN, seam=0.8, prims=[('E', (-0.5, -0.44, -0.1), (0.2, 0.27, 0.29))]),
        'footL': dict(color=FEET, toes=1, prims=[('E', (0.54, -0.71, 0.16), (0.19, 0.095, 0.24))]),
        'footR': dict(color=FEET, toes=1, prims=[('E', (-0.54, -0.71, 0.16), (0.19, 0.095, 0.24))]),
        'armL':  dict(color=SKIN, seam=0.85, prims=[('C', (0.27, -0.42, 0.26), (0.24, -0.62, 0.4), 0.12, 0.1, 1)]),
        'armR':  dict(color=SKIN, seam=0.85, prims=[('C', (-0.27, -0.42, 0.26), (-0.24, -0.62, 0.4), 0.12, 0.1, 1)]),
        'handL': dict(color=FEET, toes=1, prims=[('E', (0.24, -0.72, 0.46), (0.15, 0.09, 0.16))]),
        'handR': dict(color=FEET, toes=1, prims=[('E', (-0.24, -0.72, 0.46), (0.15, 0.09, 0.16))]),
    },
    back_seam=['head', 'body'],
    # 배: 둥근 배 조각 앞면에만 크림색 천(조각 전체를 크림으로 하면 아래까지 감싸 기저귀처럼 보였다)
    appliques=[dict(panel='belly', a=(0, -0.27), b=(0, -0.31), r1=0.2, r2=0.19, color=BELLY)],
    # 등의 조약돌 넷(코드 버전 돌 = 충돌체와 같은 타원체). 털 없는 펠트, 색은 코드 버전
    hard=[pebble((0.02, 0.28, -0.28), (0.32, 0.25, 0.27), '#7d899f', '#5b667c', (0.1, 0.25, -1), 0.4),
          pebble((0.06, 0.59, -0.26), (0.21, 0.16, 0.19), '#a3aec2', '#7f8aa0', (-0.2, 0.4, -1), 1.3),
          pebble((0.4, 0.08, -0.34), (0.21, 0.18, 0.2), '#a3aec2', '#7f8aa0', (0.5, 0.1, -1), 2.1),
          pebble((-0.37, 0.06, -0.34), (0.22, 0.18, 0.2), '#5e677e', '#454d62', (-0.45, 0.2, -1), 0.9)],
    face_panels=['head', 'domeL', 'domeR'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

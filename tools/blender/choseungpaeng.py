"""초승팽이: 달 속성(희귀), 등에 초승달 껍데기를 진 달팽이. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup --python tools/blender/choseungpaeng.py -- shape|detail|bake
  $B -b --factory-startup --python tools/blender/choseungpaeng.py -- preview high|low|near <출력폴더>
표정: 졸림(금실로 수놓은 잠든 눈과 늘어진 속눈썹, 작은 ω 입). 희귀: 금빛 새틴 초승달과 껍데기의 작은 새틴 별들.
plushlib 의 moon 은 비틀기를 쓰지 않아 여기서 감싼다(초승달 열린 쪽 방향). 더듬이 끝 공은 'ball'(이 파일에서 더함).
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

NAVY, PALE, SHELL, GOLD, GOLD_DEEP = '#4552ab', '#cdd3ff', '#8f8ae0', '#ffdc5e', '#e3ad2c'
INK = '#1a1d4a'

_shape = L.hard_shape
def _hard(kind, Ln, r, twist=0.0, bend=0.0, sides=6, points=5, inner=0.45, span=0.75):
    if kind == 'ball':                                             # 공(타원체): 길이 방향 지름 Ln, 가로 반지름 r
        h = Ln / 2 * 1.04; zs = [h * math.sin(i / 8 * math.pi - math.pi / 2) for i in range(1, 8)]
        V, F = L._rings([(z, r * 1.06 * math.sqrt(max(0.0, 1 - (z / h) ** 2))) for z in zs], 12, 0.0, 0.0, inner)
        return V, F, lambda p, q: 0
    V, F, c = _shape(kind, Ln, r, twist, bend, sides, points, inner, span)
    if kind == 'moon' and twist:                                   # 고리 평면 안에서 돌린다
        cs, sn = math.cos(twist), math.sin(twist); V = [(x * cs - y * sn, x * sn + y * cs, z) for x, y, z in V]
    return V, F, c
L.hard_shape = _hard

def face():
    D = L.Decal(cz=0.16, radius=0.4)
    D.col[:] = L.lin(NAVY)                      # 그림 바탕을 얼굴 천 색으로: 흰 바탕이 경계에서 번져 눈꺼풀 둘레에 밝은 테가 보였다
    for sx in (1, -1):
        # 잠든 눈: 아래로 볼록한 금실 호 + 아래로 늘어진 속눈썹 셋. 반쯤 뜬 눈은 수평이면 시큰둥, 바깥이 처지면 슬퍼 보였다
        pts = [(sx * 0.21 + t * 0.085, 0.175 - 0.035 * (1 - t * t)) for t in [i / 10 * 2 - 1 for i in range(11)]]
        d, al = D.path(pts, [0.0055 + 0.0035 * (1 - abs(i / 5 - 1)) for i in range(11)]); D.put(d, GOLD, along=al, lift=1.1)
        for k, t in enumerate((-0.55, 0.05, 0.6)):
            x0 = sx * 0.21 + t * 0.085; y0 = 0.175 - 0.035 * (1 - t * t)
            d, _ = D.path([(x0, y0 - 0.004), (x0 + sx * 0.01 * (t + 0.3), y0 - 0.03)], [0.004, 0.0018]); D.put(d, GOLD, angle=1.5)
        D.put(D.ell(sx * 0.31, 0.06, 0.05, 0.03), '#8d93e0', emb=False)     # 볼(연한 남보라 무늬 천)
    D.mouth('cat', 0, 0.06, w=0.022, color='#e8ecff')                    # 남색 얼굴이라 밝은 실
    return D

# 몸(달팽이 발): 뒤꼬리에서 앞으로 와 목으로 선다 [x, y, z, 굵기]
FOOT = [(-0.1, -0.68, -0.5, 0.07), (-0.02, -0.6, -0.16, 0.22), (0, -0.56, 0.12, 0.27), (0, -0.3, 0.16, 0.24), (0, -0.02, 0.12, 0.24)]
# 초승달: 코드 버전은 중심 (0.2, 0, -0.34), 반지름 0.52, 각 -2.3~1.8 의 고리(굵기 0.03~0.19)
MOON_SPAN = 4.1 / (2 * math.pi); MOON_MID = -2.3 + 2.05

def star(c, size, turn):
    return dict(shape='star', kind='satin', color=GOLD, deep=GOLD_DEEP, at=(c, (0, 0, -1), size, 0.032, turn), points=5, inner=0.5)   # 얇으면(0.018) 로우폴리에서 검은 구멍처럼 구워졌다

SPEC = dict(
    id='choseungpaeng',
    height=(-0.83, 0.81),
    panels={
        'head':   dict(color=NAVY, prims=[('E', (0, 0.2, 0.16), (0.42, 0.37, 0.36))]),
        'foot':   dict(color=NAVY, prims=L.tube(FOOT, 0, 1)),
        'belly':  dict(color=PALE, seam=0.6, prims=[('E', (0, -0.46, 0.27), (0.21, 0.3, 0.16))]),
        'antL':   dict(color=NAVY, seam=0.7, prims=[('C', (0.17, 0.48, 0.12), (0.27, 0.74, 0.1), 0.085, 0.07, 1)]),
        'antR':   dict(color=NAVY, seam=0.7, prims=[('C', (-0.17, 0.48, 0.12), (-0.27, 0.74, 0.1), 0.085, 0.07, 1)]),
        'shell':  dict(color=SHELL, prims=[('E', (0.2, 0.0, -0.34), (0.46, 0.46, 0.18))]),
    },
    back_seam=['head'],
    appliques=[],
    hard=[dict(shape='moon', kind='satin', color=GOLD, deep=GOLD_DEEP, span=MOON_SPAN, at=((0.2, 0.0, -0.34), (0, 0, 1), 0.52, 0.19, MOON_MID)),
          dict(shape='ball', kind='satin', color=GOLD, deep=GOLD_DEEP, at=((0.3, 0.84, 0.1), (0.3, 1, 0), 0.26, 0.13, 0), inner=1.0),
          dict(shape='ball', kind='satin', color=GOLD, deep=GOLD_DEEP, at=((-0.3, 0.84, 0.1), (-0.3, 1, 0), 0.26, 0.13, 0), inner=1.0),
          # 껍데기 뒷면의 작은 별(장식, 충돌체 없음)
          star((0.08, 0.14, -0.545), 0.075, 0.2), star((0.32, -0.12, -0.545), 0.058, -0.3), star((0.12, -0.2, -0.54), 0.05, 0.5)],
    face_panels=['head'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

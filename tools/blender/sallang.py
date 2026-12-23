"""살랑이: 바람 속성, 소용돌이처럼 말린 귀로 떠다니는 토끼. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup --python tools/blender/sallang.py -- shape|detail|bake
  $B -b --factory-startup --python tools/blender/sallang.py -- preview high|low|near <출력폴더>
표정: 장난(두 눈을 같은 쪽으로 흘기고 한쪽 눈썹을 치켜올림 + 메롱 혀). 윙크는 짜르르 몫. 몸 아래는 바람 꼬리처럼 가늘어지며 옆으로 휜다.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

MINT, WHITE, TEAL, INNER = '#93e3d3', '#e6efee', '#2f9fa6', '#f6c9cf'   # 흰 천은 조금 눌러야 털 껍질에서 날아가지 않는다
INK = '#17575c'

def glance_eye(D, cx, cy, w, h, tilt, sx, look, iris, ink, lid=0.0):
    """D.eye 와 같은 짜임에 눈동자만 옆으로 흘긴다(look: 눈 폭 비율, +면 정면에서 오른쪽)."""
    D.put(D.ell(cx, cy, w, h, tilt), ink, angle=0.2 * sx)
    d, _ = D.path([(cx + sx * w * 0.9, cy + h * 0.4), (cx + sx * (w * 0.9 + 0.028), cy + h * 0.58)], [0.0048, 0.0022]); D.put(d, ink, angle=1.2 * sx)
    ox = cx + look * w
    for i, hx in enumerate(iris):
        r = 1 - 0.45 * i / max(1, len(iris) - 1)
        D.put(np.maximum(D.ell(ox, cy - 0.013 - 0.034 * (1 - r), w * 0.86 * (0.72 + 0.28 * r), h * 0.84 * r, tilt), D.ell(cx, cy, w * 0.94, h * 0.95, tilt)), hx, angle=1.45, lift=1.05)
    D.put(np.maximum(D.ell(ox + look * w * 0.12, cy - 0.013, w * 0.46, h * 0.52, tilt), D.ell(cx, cy, w * 0.9, h * 0.92, tilt)), '#141629', angle=1.5, lift=1.1)
    D.put(D.ell(ox + w * 0.22, cy + h * 0.27, w * 0.24, h * 0.19), '#fbfcff', angle=0.4, lift=1.25)
    D.put(D.ell(ox - w * 0.3, cy - h * 0.44, w * 0.1, h * 0.085), '#fbfcff', angle=0.4, lift=1.2)

def face():
    """장난: 두 눈을 뜨고 같은 쪽으로 흘긴다 + 입꼬리 옆으로 내민 혀(메롱)."""
    D = L.Decal(cz=0.1, radius=0.4)
    for sx in (1, -1):
        glance_eye(D, sx * 0.22, 0.09, 0.1, 0.15, sx * 0.2, sx, 0.14, L.iris('#ef7f8d'), INK)
        D.put(D.ell(sx * 0.29, -0.03, 0.05, 0.03), '#f6a7b4', emb=False)   # 볼 홍조(무늬 천)
    D.brow(0.22, 0.27, w=0.07, angle=-0.12, arch=0.014, thick=0.005, color=INK, sx=1)     # 한쪽 눈썹만 살짝 치켜올림
    D.nose(0, -0.015, w=0.03, h=0.021, color='#ef7f8d')
    D.mouth('cat', 0, -0.04, w=0.03, color=INK)
    D.put(np.maximum(D.ell(0.036, -0.088, 0.026, 0.032), -(D.Y + 0.07)), '#f08aa0')            # 내민 혀
    d, _ = D.path([(0.036, -0.074), (0.036, -0.1)], 0.002); D.put(d, '#d0607a')
    return D

# 귀: 머리 위에서 바깥으로 뻗었다가 아래·안쪽으로 말린다 [x, y, z, 굵기]. 끝 마디는 진한 청록
EAR = [(0.15, 0.36, 0.04, 0.115), (0.24, 0.68, 0.02, 0.135), (0.46, 0.92, 0, 0.14), (0.76, 0.9, -0.02, 0.135),
       (0.9, 0.66, -0.02, 0.12), (0.76, 0.46, 0, 0.1), (0.56, 0.52, 0.02, 0.085), (0.58, 0.68, 0.03, 0.05)]
EAR_R = [(-x, y, z, r) for x, y, z, r in EAR]
CUT = 4.45 / 7                                  # 코드 버전은 4/7(가장 굽은 곳). 곧은 마디 가운데로 옮겨 색 경계 톱니를 없앤다
# 몸: 바람 꼬리. 끝 1/3 이 흰 천
TAIL = [(0, -0.28, 0, 0.29), (0.05, -0.52, -0.06, 0.21), (0.24, -0.72, -0.16, 0.14), (0.48, -0.66, -0.22, 0.04)]

SPEC = dict(
    id='sallang',
    height=(-0.86, 1.06),            # 귀 꼭대기 ~ 꼬리 아래(코드 버전 부품 y 범위)
    panels={
        'head':   dict(color=MINT, prims=[('E', (0, 0.06, 0.1), (0.44, 0.39, 0.38))]),
        'muzzle': dict(color=WHITE, seam=0.45, prims=[('E', (0, -0.06, 0.4), (0.19, 0.13, 0.12))]),
        'body':   dict(color=MINT, prims=L.tube(TAIL, 0, 0.667)),
        'wisp':   dict(color=WHITE, seam=0.6, prims=L.tube(TAIL, 0.667, 1)),
        'belly':  dict(color=WHITE, seam=0.6, prims=[('E', (0, -0.32, 0.15), (0.2, 0.2, 0.16))]),
        'armL':   dict(color=MINT, seam=0.85, prims=[('C', (0.22, -0.26, 0.14), (0.38, -0.36, 0.28), 0.1, 0.095, 1)]),
        'armR':   dict(color=MINT, seam=0.85, prims=[('C', (-0.22, -0.26, 0.14), (-0.38, -0.36, 0.28), 0.1, 0.095, 1)]),
        'earL':   dict(color=MINT, prims=L.tube(EAR, 0, CUT, n=28, flat=0.5)),
        'earR':   dict(color=MINT, prims=L.tube(EAR_R, 0, CUT, n=28, flat=0.5)),
        'curlL':  dict(color=TEAL, seam=0.6, prims=L.tube(EAR, CUT, 1, n=28, flat=0.5)),
        'curlR':  dict(color=TEAL, seam=0.6, prims=L.tube(EAR_R, CUT, 1, n=28, flat=0.5)),
    },
    back_seam=['head', 'body'],
    # 귀 앞면 안쪽 천(연한 색 띠): 숫양 뿔이 아니라 토끼 귀로 읽히게. 말린 끝(진한 청록)에는 넣지 않는다
    appliques=[dict(panel=f'ear{s}', a=(sx * a[0], a[1]), b=(sx * b[0], b[1]), r1=ra, r2=rb, color=INNER)
               for s, sx in (('L', 1), ('R', -1)) for a, b, ra, rb in (((0.2, 0.5), (0.43, 0.875), 0.035, 0.066),)],   # 한 장(여러 장이면 겹친 자리에 원 봉제선이 남았다)
    hard=[],
    face_panels=['head', 'muzzle'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

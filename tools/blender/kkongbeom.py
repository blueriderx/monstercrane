"""꽁범이: 얼음 속성, 앉은 새끼 눈표범. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup --python tools/blender/kkongbeom.py -- shape|detail|bake
  $B -b --factory-startup --python tools/blender/kkongbeom.py -- preview high|low|near|shell <출력폴더>
  PLUSH_FACE=sassy …  표정 시안(약간 새침: 눈꺼풀이 바깥으로 살짝 기운다)
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

WHITE, BLUE, PINK = '#d3d9e8', '#6774c0', '#f2b3c3'   # 흰 털은 살짝 눌러야 형태가 보인다
ICE, ICE_DEEP = '#8ad8ee', '#4fb0d8'
MOOD = os.environ.get('PLUSH_FACE', 'plain')

def face():
    """얼굴 자수(머리를 감싼 u, v 좌표 ≈ 정면 x, y). 큰 눈 둘·코·ω 입, 이마 무늬 셋(무늬 천, 털 있음)."""
    D = L.Decal(cz=0.07, radius=0.4)
    D.put(D.ell(0, 0.43, 0.042, 0.066), BLUE, emb=False)
    D.put(D.ell(0.137, 0.402, 0.031, 0.05, -0.28), BLUE, emb=False)
    D.put(D.ell(-0.134, 0.405, 0.031, 0.05, 0.26), BLUE, emb=False)
    sassy = MOOD == 'sassy'
    for sx, cx, cy, tilt in ((1, 0.205, 0.165, 0.13), (-1, -0.2, 0.16, -0.11)):     # 양쪽이 아주 조금 다르다
        D.eye(cx, cy, tilt=tilt, sx=sx, skin=WHITE, lid=0.3 if sassy else 0.0, lid_angle=0.18 if sassy else 0.0)
    D.nose(0, 0.058)
    D.mouth('cat', 0, 0.034)
    return D

# 꼬리: 엉덩이 뒤에서 옆으로 돌아 위로 서는 한 줄기 곡선 [x, y, z, 굵기]. 끝 20%가 파란 천
TAIL = [(-0.10, -0.63, -0.33, 0.115), (-0.44, -0.67, -0.32, 0.125), (-0.67, -0.50, -0.23, 0.13), (-0.72, -0.27, -0.17, 0.128), (-0.71, -0.10, -0.15, 0.108)]

SPEC = dict(
    id='kkongbeom',
    height=(-0.842, 0.762),           # 코드 버전 바운딩 박스 y
    # 천 조각: ('E', 중심, 반지름) / ('C', a, b, r1, r2, 납작함) / L.tube(점들, t0, t1). seam<1 은 얕게 꿰맴, toes 는 발가락 홈
    panels={
        'head':   dict(color=WHITE, prims=[('E', (0, 0.19, 0.07), (0.47, 0.40, 0.385)),
                                           ('E', (0.205, 0.07, 0.17), (0.235, 0.19, 0.22)), ('E', (-0.205, 0.07, 0.17), (0.235, 0.19, 0.22))]),
        'muzzle': dict(color=WHITE, seam=0.45, prims=[('E', (0, 0.03, 0.375), (0.15, 0.092, 0.085))]),
        'body':   dict(color=WHITE, prims=[('E', (0, -0.43, -0.07), (0.35, 0.36, 0.34)), ('E', (0, -0.57, 0.04), (0.33, 0.24, 0.27))]),
        'hauL':   dict(color=WHITE, seam=0.7, prims=[('E', (0.27, -0.58, -0.05), (0.19, 0.205, 0.28))]),
        'hauR':   dict(color=WHITE, seam=0.7, prims=[('E', (-0.27, -0.58, -0.05), (0.19, 0.205, 0.28))]),
        'legL':   dict(color=WHITE, seam=0.85, prims=[('C', (0.13, -0.29, 0.15), (0.135, -0.64, 0.245), 0.105, 0.095, 1)]),
        'legR':   dict(color=WHITE, seam=0.85, prims=[('C', (-0.125, -0.29, 0.15), (-0.13, -0.64, 0.25), 0.103, 0.095, 1)]),
        'pawL':   dict(color=BLUE, toes=1, prims=[('E', (0.135, -0.737, 0.30), (0.12, 0.085, 0.15))]),
        'pawR':   dict(color=BLUE, toes=1, prims=[('E', (-0.13, -0.737, 0.305), (0.12, 0.085, 0.15))]),
        'footL':  dict(color=BLUE, toes=1, prims=[('E', (0.335, -0.765, 0.19), (0.125, 0.075, 0.17))]),
        'footR':  dict(color=BLUE, toes=1, prims=[('E', (-0.33, -0.765, 0.195), (0.125, 0.075, 0.17))]),
        'earL':   dict(color=BLUE, prims=[('C', (0.26, 0.41, 0.03), (0.41, 0.70, -0.01), 0.165, 0.05, 0.5)]),
        'earR':   dict(color=BLUE, prims=[('C', (-0.26, 0.41, 0.03), (-0.42, 0.685, 0.0), 0.165, 0.05, 0.5)]),   # 한쪽 귀는 살짝 다르게
        'tail':   dict(color=WHITE, prims=L.tube(TAIL, 0, 0.8)),
        'tip':    dict(color=BLUE, seam=0.6, prims=L.tube(TAIL, 0.8, 1)),
    },
    back_seam=['head', 'body'],
    # 귀 안쪽 덧댄 펠트: 2D(x, y) 둥근 원뿔, 조각 앞면에만
    appliques=[dict(panel='earL', a=(0.275, 0.445), b=(0.385, 0.645), r1=0.085, r2=0.022, color=PINK),
               dict(panel='earR', a=(-0.275, 0.445), b=(-0.392, 0.632), r1=0.085, r2=0.022, color=PINK)],
    # 도톰한 새틴 결정 (뿌리, 방향, 길이, 굵기, 비틀기): 코드 버전 결정(=충돌체) 자리와 크기에 맞춘다
    hard=[dict(shape='crystal', color=ICE, deep=ICE_DEEP, at=a) for a in (
        ((0, 0.02, -0.22), (0, 0.38, -0.92), 0.32, 0.1, 0.2),          # 등 위 (dolls.js 0,0.02,-0.22 → 0,0.12,-0.46)
        ((0, -0.22, -0.34), (0, 0.3, -0.95), 0.31, 0.1, 0.6),          # 등 아래
        ((-0.72, -0.14, -0.15), (-0.05, 1, 0.08), 0.42, 0.1, 0.1),     # 꼬리 끝 가운데(충돌체 있음)
        ((-0.74, -0.12, -0.13), (-0.7, 0.7, 0.15), 0.27, 0.075, 0.9),  # 꼬리 끝 양옆(장식, 충돌체 없음)
        ((-0.70, -0.12, -0.13), (0.6, 0.75, 0.3), 0.25, 0.07, 0.4))],
    face_panels=['head', 'muzzle'],
    face_decal=face,
    tris=15000, tris_near=22000,      # 기계 안 / 가챠·도감 확대(파일당 1MB 이하가 되게)
    webp=75,
    decimate_share=0.7,               # 로우폴리 예산 중 몸 몫(나머지는 자수 경계 세분)
)

if __name__ == '__main__':
    L.run(SPEC)

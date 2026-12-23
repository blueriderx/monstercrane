"""꾸벅잎: 풀 속성, 잎사귀 귀 아기 코알라. 앉아서 앞발을 배에 모은 자세, 양옆으로 큰 잎 귀. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup -t 4 --python tools/blender/kkubeok.py -- shape|detail|bake
  $B -b --factory-startup -t 4 --python tools/blender/kkubeok.py -- preview high|low|near <출력폴더>
표정: 졸림. 눈꺼풀이 반 넘게 수평으로 내려온 납작한 눈(바깥을 처지게 하면 슬퍼 보여 거의 수평), 발그레한 볼, 큰 세로 코알라 코, 느긋한 작은 웃음.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

MINT, CREAM = '#c4d884', '#f1ebc8'        # 연두·크림은 코드보다 조금 눌러야 털에서 날아가지 않는다
LEAF, LEAF_LT, VEIN = '#3a9a4c', '#8fcf5c', '#2b7f42'
INK, NOSE = '#22301f', '#4a3a33'

def face():
    """얼굴 자수(머리를 감싼 투영). 머리 중심 z 0.06, 반지름 약 0.4."""
    D = L.Decal(cz=0.06, radius=0.41)
    for sx, cx, cy in ((1, 0.235, 0.165), (-1, -0.235, 0.16)):
        D.eye(cx, cy, w=0.112, h=0.1, tilt=0, sx=sx, ink=INK, iris=L.iris('#4fae4a'),
              lid=0.56, lid_angle=0.05, skin=MINT, lash=0, lid_ink="#3b5a34")
        D.put(D.ell(cx + sx * 0.05, cy - 0.105, 0.05, 0.026), '#efb0a0', emb=False)   # 졸려서 발그레한 볼(펠트)
    # 코알라 코: 세로로 긴 둥근 코(자수), 위에 반짝임 한 땀
    D.put(D.ell(0, 0.055, 0.062, 0.085), NOSE, angle=1.5, lift=1.15)
    D.put(D.ell(-0.018, 0.09, 0.016, 0.022), '#8a7468', angle=0.4, lift=1.2)
    D.mouth('smile', 0, -0.025, w=0.026, color=INK)
    return D

def ear(sx): return [(sx * 0.34, 0.34, 0, 0.12), (sx * 0.58, 0.48, -0.02, 0.25), (sx * 0.88, 0.63, -0.06, 0.04)]   # 끝이 살짝 처진다

SPEC = dict(
    id='kkubeok',
    height=(-0.9, 0.73),              # 코드 부품 y 범위(발 아래 ~ 잎 귀 위)
    panels={
        'head':  dict(color=MINT, prims=[('E', (0, 0.16, 0.06), (0.46, 0.39, 0.38))]),
        'body':  dict(color=MINT, prims=[('C', (0, -0.5, -0.05), (0, -0.22, -0.02), 0.4, 0.27, 1)]),
        'belly': dict(color=CREAM, seam=0.6, prims=[('E', (0, -0.42, 0.18), (0.28, 0.29, 0.22))]),
        'armL':  dict(color=MINT, seam=0.85, prims=[('C', (0.32, -0.22, 0.06), (0.27, -0.42, 0.33), 0.14, 0.115, 1)]),
        'armR':  dict(color=MINT, seam=0.85, prims=[('C', (-0.32, -0.22, 0.06), (-0.27, -0.42, 0.33), 0.14, 0.115, 1)]),
        'legL':  dict(color=MINT, seam=0.85, prims=[('E', (0.33, -0.64, 0.2), (0.18, 0.18, 0.19))]),
        'legR':  dict(color=MINT, seam=0.85, prims=[('E', (-0.33, -0.64, 0.2), (0.18, 0.18, 0.19))]),
        'earL':  dict(color=LEAF, seam=0.9, prims=L.tube(ear(1), 0, 1, flat=0.4)),
        'earR':  dict(color=LEAF, seam=0.9, prims=L.tube(ear(-1), 0, 1, flat=0.4)),
    },
    back_seam=['head', 'body'],
    # 잎 귀 앞면: 밝은 잎 천 + 가운데 잎맥 / 발바닥 진초록 펠트
    appliques=[dict(panel='ear' + s, a=(sx * 0.45, 0.4), b=(sx * 0.76, 0.57), r1=0.11, r2=0.035, color=LEAF_LT) for s, sx in (('L', 1), ('R', -1))] +
              [dict(panel='ear' + s, a=(sx * 0.4, 0.37), b=(sx * 0.82, 0.61), r1=0.011, r2=0.006, color=VEIN) for s, sx in (('L', 1), ('R', -1))] +
              [dict(panel='leg' + s, a=(sx * 0.34, -0.61), b=(sx * 0.34, -0.66), r1=0.085, r2=0.085, color=LEAF) for s, sx in (('L', 1), ('R', -1))],
    hard=[],
    face_panels=['head'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

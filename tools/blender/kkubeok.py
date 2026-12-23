"""꾸벅잎: 풀 속성, 은행잎 귀 아기 코알라. 앉아서 앞발을 배에 모은 자세, 머리 옆 잎자루 끝에서 부채꼴 은행잎이 볼 옆으로 처진다. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup -t 4 --python tools/blender/kkubeok.py -- shape|detail|bake
  $B -b --factory-startup -t 4 --python tools/blender/kkubeok.py -- preview high|low|near <출력폴더>
유사성: 연두 몸 + 위로 선 잎 귀(나오하·치코리타), 회색 졸린 코알라(자말라)를 피해 나무껍질 베이지 몸 + 처진 은행잎, 작은 코.
표정: 졸림. 눈꺼풀이 반 넘게 수평으로 내려온 납작한 눈(바깥을 처지게 하면 슬퍼 보여 거의 수평), 발그레한 볼, 큰 세로 코알라 코, 느긋한 작은 웃음.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

BARK, CREAM = '#cfae84', '#efdfbf'        # 크림은 코드보다 조금 눌러야 털에서 날아가지 않는다
GINKGO, GINKGO_MID, GINKGO_BASE, VEIN, STEM = '#f3cd4c', '#d6d45a', '#b2d266', '#d9a92e', '#8cc25c'
PAD = '#8cc25c'
INK, NOSE = '#3a2a1f', '#5a3f2e'

def face():
    """얼굴 자수(머리를 감싼 투영). 머리 중심 z 0.06, 반지름 약 0.4."""
    D = L.Decal(cz=0.06, radius=0.41)
    D.col[:] = L.lin(BARK)                       # 바탕을 얼굴 천 색으로: 흰 바탕이 경계에서 번진다
    for sx, cx, cy in ((1, 0.235, 0.165), (-1, -0.235, 0.16)):
        D.eye(cx, cy, w=0.112, h=0.1, tilt=0, sx=sx, ink=INK, iris=L.iris('#4fae4a'),
              lid=0.56, lid_angle=0.05, skin=BARK, lash=0, lid_ink="#6a4a2e")
        D.put(D.ell(cx + sx * 0.05, cy - 0.105, 0.05, 0.026), '#efb0a0', emb=False)   # 졸려서 발그레한 볼(펠트)
    # 코알라 코: 작은 둥근 코(자수), 위에 반짝임 한 땀. 크고 긴 코는 자말라 쪽이라 줄였다
    D.put(D.ell(0, 0.065, 0.05, 0.06), NOSE, angle=1.5, lift=1.15)
    D.put(D.ell(-0.015, 0.09, 0.013, 0.016), '#9a8070', angle=0.4, lift=1.2)
    D.mouth('smile', 0, -0.025, w=0.026, color=INK)
    return D

# 은행잎 귀(dolls.js ginkgo 와 같은 자리): 잎자루 끝 P 에서 아래로 펼친 부챗살 아홉 줄. 가운데가 짧아 끝이 갈라진다.
# 부챗살 사이 골이 그대로 부채 주름이 된다. 코드는 다섯 줄이라 부채 끝이 더 물결친다
P0 = (0.62, 0.42, -0.01)
RAYS = list(zip(np.linspace(-128, -36, 9), [0.36, 0.41, 0.44, 0.4, 0.24, 0.4, 0.44, 0.41, 0.36]))
def at(sx, g, l, t): a = math.radians(g); return (sx * P0[0] + sx * math.cos(a) * l * t, P0[1] + math.sin(a) * l * t, P0[2] - 0.02 * t)
def leaf(sx):
    out = []
    for g, l in RAYS:
        out += [('C', at(sx, g, l, 0), at(sx, g, l, 0.55), 0.035, 0.075, 0.3), ('C', at(sx, g, l, 0.55), at(sx, g, l, 1), 0.075, 0.095, 0.3)]
    return out
def leaf_aps(sx, s):
    c = (sx * 0.635, 0.33)
    aps = []
    for side in (1, -1):                                         # 잎자루 쪽 연두 → 노랑: 동심 타원 두 겹(곧은 경계)
        aps += [dict(panel='leaf' + s, a=c, b=(c[0], c[1] + 0.002), r1=0.17, r2=0.17, color=GINKGO_MID, side=side),
                dict(panel='leaf' + s, a=c, b=(c[0], c[1] + 0.002), r1=0.1, r2=0.1, color=GINKGO_BASE, side=side)]
        aps += [dict(panel='leaf' + s, a=at(sx, g, l, 0.1)[:2], b=at(sx, g, l, 0.92)[:2], r1=0.006, r2=0.003, color=VEIN, side=side)
                for g, l in RAYS[::2]]                            # 잎맥 다섯 줄
    return aps

SPEC = dict(
    id='kkubeok',
    height=(-0.9, 0.55),              # 코드 부품 y 범위(발 아래 ~ 머리 위)
    panels={
        'head':  dict(color=BARK, prims=[('E', (0, 0.16, 0.06), (0.46, 0.39, 0.38))]),
        'body':  dict(color=BARK, prims=[('C', (0, -0.5, -0.05), (0, -0.22, -0.02), 0.4, 0.27, 1)]),
        'belly': dict(color=CREAM, seam=0.6, prims=[('E', (0, -0.42, 0.18), (0.28, 0.29, 0.22))]),
        'armL':  dict(color=BARK, seam=0.85, prims=[('C', (0.32, -0.22, 0.06), (0.27, -0.42, 0.33), 0.14, 0.115, 1)]),
        'armR':  dict(color=BARK, seam=0.85, prims=[('C', (-0.32, -0.22, 0.06), (-0.27, -0.42, 0.33), 0.14, 0.115, 1)]),
        'legL':  dict(color=BARK, seam=0.85, prims=[('E', (0.33, -0.64, 0.2), (0.18, 0.18, 0.19))]),
        'legR':  dict(color=BARK, seam=0.85, prims=[('E', (-0.33, -0.64, 0.2), (0.18, 0.18, 0.19))]),
        'stemL': dict(color=STEM, kind='felt', seam=0.7, prims=[('C', (0.36, 0.42, 0.02), (0.62, 0.42, -0.01), 0.05, 0.035, 1)]),
        'stemR': dict(color=STEM, kind='felt', seam=0.7, prims=[('C', (-0.36, 0.42, 0.02), (-0.62, 0.42, -0.01), 0.05, 0.035, 1)]),
        'leafL': dict(color=GINKGO, kind='felt', seam=0.9, prims=leaf(1)),
        'leafR': dict(color=GINKGO, kind='felt', seam=0.9, prims=leaf(-1)),
    },
    back_seam=['head', 'body'],
    # 은행잎 앞뒤: 잎자루 쪽 연두 두 겹 + 잎맥 / 발바닥 연두 펠트
    appliques=leaf_aps(1, 'L') + leaf_aps(-1, 'R') +
              [dict(panel='leg' + s, a=(sx * 0.34, -0.61), b=(sx * 0.34, -0.66), r1=0.085, r2=0.085, color=PAD) for s, sx in (('L', 1), ('R', -1))],
    hard=[],
    face_panels=['head'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

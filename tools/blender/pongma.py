"""퐁마: 물 속성 아기 하마. 파란 몸, 하늘색 큰 주둥이, 머리 위로 솟아 양옆으로 갈라지는 물줄기와 물방울, 배에 흰 천(하늘색 홈질) + 물결.
사용법은 README.md "한 종 만드는 순서". 기존 몬스터: js/dolls.js 의 모양·색·표정 그대로(반쯤 감긴 졸린 눈, 콧구멍, 하품하는 입).
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

BLUE, SNOUT, FOOT, WATER, DROP, BELLY = '#3166c4', '#8cc7f2', '#1f4691', '#7fdcf5', '#d8f8ff', '#e6f5fd'
FACE = dict(eyes=dict(x=0.2, y=0.32, r=0.085, iris='#46b1ee', lid=0.5, lidColor=BLUE), nostrils=dict(x=0.15, y=0.1, r=0.04, color='#2a5fae'),
            mouth=dict(type='yawn', y=-0.11, w=0.12), cheeks=dict(x=0.36, y=0.0, r=0.06, color='#ff8f8a'))   # js/dolls.js 에서 그대로

def back_stitch(tint, top=0.36, bottom=-0.52):
    """등 가운데 홈질(plush.js stitches 와 같게): 0.05 마다 길이 0.03 땀, 색 = tint × 0.45(선형)."""
    c = L.srgb(L.lin(tint) * 0.45); col = '#' + ''.join(f'{int(round(v * 255)):02x}' for v in np.clip(c, 0, 1))
    return [dict(panel=None, a=(0, y - 0.015), b=(0, y + 0.015), r1=0.0055, r2=0.0055, color=col, kind='thread', side=-1) for y in np.arange(top, bottom, -0.05)]

def face():
    D = L.Decal(cz=0.0, radius=0.46); L.dolls_face(D, FACE, skin=SNOUT); return D

panels = {
    'body':  dict(color=BLUE, prims=[('E', (0, -0.4, -0.03), (0.44, 0.35, 0.4)), ('E', (0, 0.14, -0.04), (0.47, 0.38, 0.38))]),   # 머리와 몸이 한 장
    'snout': dict(color=SNOUT, seam=0.7, prims=[('E', (0, -0.01, 0.28), (0.47, 0.25, 0.28))]),
    'tail':  dict(color=FOOT, seam=0.7, prims=[('C', (0, -0.4, -0.38), (0, -0.26, -0.6), 0.07, 0.06, 1)]),
    # 물줄기: 가운데 기둥과 양옆 가지(반들한 새틴 천 한 장)
    'water': dict(color=WATER, kind='satin', seam=0.6, prims=[('C', (0, 0.44, -0.05), (0, 0.78, -0.05), 0.13, 0.075, 1)]
                  + [p for sx in (1, -1) for p in (('C', (sx * 0.03, 0.62, -0.05), (sx * 0.24, 0.84, -0.05), 0.07, 0.06, 1),
                                                   ('C', (sx * 0.24, 0.84, -0.05), (sx * 0.42, 0.8, -0.05), 0.06, 0.05, 1))]),
    'dropTop': dict(color=DROP, kind='satin', seam=0.6, prims=[('C', (0, 0.92, -0.05), (0, 1.13, -0.05), 0.13, 0.035, 1)]),
}
for sx, k in ((1, 'R'), (-1, 'L')):
    panels['ear' + k] = dict(color=BLUE, seam=0.85, prims=[('E', (sx * 0.38, 0.44, -0.05), (0.13, 0.13, 0.08))])
    panels['arm' + k] = dict(color=BLUE, seam=0.85, prims=[('C', (sx * 0.34, -0.3, 0.1), (sx * 0.48, -0.42, 0.28), 0.14, 0.13, 1)])
    panels['foot' + k] = dict(color=FOOT, prims=[('E', (sx * 0.27, -0.68, 0.2), (0.19, 0.13, 0.24))])
    panels['drop' + k] = dict(color=DROP, kind='satin', seam=0.6, prims=[('C', (sx * 0.5, 0.58, -0.05), (sx * 0.47, 0.78, -0.05), 0.115, 0.035, 1)])

SPEC = dict(
    id='pongma',
    height=(-0.81, 1.165),             # 코드 부품 y 범위(발 아래 ~ 꼭대기 물방울 끝)
    panels=panels,
    back_seam=['body'],
    # 배: 흰 천 + 하늘색 홈질, 그 위 물결 줄. 등 홈질 + 상표
    appliques=[dict(panel='body', at=(0, -0.46), r=(0.27, 0.2), color=BELLY, stitch=SNOUT),
               dict(panel='body', shape='wave', at=(0, -0.46), r=(0.17, 0.05), color=SNOUT),
               L.label((0.2, -0.42))] + back_stitch(BLUE),
    hard=[],
    face_panels=['body', 'snout'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

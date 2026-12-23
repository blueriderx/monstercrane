"""둥둥이: 소리 속성. 청록 북 몸통(앞뒤 크림 북가죽, 테두리에 노란 징 10개), 머리 위 북채 뿔 둘, 빨간 팔다리, 뒷면 태극 소용돌이.
사용법은 README.md "한 종 만드는 순서". 표정은 js/dolls.js 그대로(청록 눈, 크게 외치는 입).
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

TEAL, CREAM, GOLD, WOOD, RED = '#16776d', '#fff4dc', '#ffc93d', '#a9683a', '#e0503a'
FACE = dict(eyes=dict(x=0.19, y=0.07, r=0.1, iris='#16776d'), brows=dict(y=0.24, tilt=0.25, w=0.07, color='#16776d', thick=0.026),
            mouth=dict(type='shout', y=-0.17, w=0.17), cheeks=dict(x=0.34, y=-0.08, r=0.065, color='#ff8a70'))   # js/dolls.js 에서 그대로

def face():
    D = L.Decal(cz=-2.0, radius=2.4, x0=-0.6, y0=-0.5, size=1.2)      # 납작한 북가죽: 축을 멀리 둬 u ≈ x
    L.dolls_face(D, FACE, skin=CREAM); return D

panels = {
    'drum':  dict(color=TEAL, prims=[('Y', (0, -0.08, 0), 0.6, 0.34, 0.12, (0, 0, 0))]),
    'skinF': dict(color=CREAM, prims=[('Y', (0, -0.08, 0.3), 0.49, 0.1, 0.08, (0, 0, 0))]),
    'skinB': dict(color=CREAM, prims=[('Y', (0, -0.08, -0.3), 0.49, 0.1, 0.08, (0, 0, 0))]),
}
for sx, k in ((1, 'R'), (-1, 'L')):
    panels['tip' + k] = dict(color=CREAM, seam=0.8, prims=[('E', (sx * 0.53, 0.9, 0), (0.18, 0.2, 0.18))])
    panels['arm' + k] = dict(color=RED, seam=0.8, prims=[('C', (sx * 0.52, -0.18, 0.1), (sx * 0.7, -0.34, 0.26), 0.11, 0.14, 1)])
    panels['foot' + k] = dict(color=RED, toes=1, prims=[('E', (sx * 0.27, -0.74, 0.12), (0.2, 0.13, 0.27))])

def studs():
    """테두리 징 10개(코드 버전 공 자리·크기): 반들한 새틴 단추."""
    out = []
    for i in range(10):
        a = i / 10 * 2 * math.pi; c = (math.sin(a) * 0.6, -0.08 + math.cos(a) * 0.6, 0)
        out.append(dict(L.pebble(c, (0.075, 0.075, 0.075), GOLD, deep='#e0a020', tilt=(math.sin(a), math.cos(a), 0), kind='satin'), lo_level=0))
    return out

SPEC = dict(
    id='dungdung',
    height=(-0.872, 1.101),            # 코드 버전 바운딩 박스 y
    panels=panels,
    back_seam=[],
    # 뒷면 소용돌이 둘(빨강·파랑, 서로 뒤집힘) + 상표
    appliques=[dict(panel='skinB', shape='swirl', at=(0.0, -0.08), r=(0.24, 0.24), color=RED, side=-1),
               dict(panel='skinB', shape='swirl', at=(0.0, -0.08), r=(-0.24, -0.24), color='#2a5fb4', side=-1),
               L.label((0.2, -0.42)), L.back_stitch('#1f7f74')],
    # 북채 뿔: 나무색 새틴 막대(코드 버전 원뿔 자리)
    hard=[dict(shape='candy', kind='satin', color=WOOD, deep='#7a4626', at=((sx * 0.26, 0.4, 0), (sx * 0.24, 0.44, 0), 0.566, 0.075, 0), inner=0.065 / 0.075) for sx in (1, -1)]
       + studs(),
    face_panels=['skinF'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

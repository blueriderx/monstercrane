"""서리등: 얼음 속성. 엎드린 연보라 강아지, 처진 진보라 귀, 하얀 주둥이, 등에 얼음 결정 여섯.
사용법은 README.md "한 종 만드는 순서". 기존 몬스터: js/dolls.js 의 모양·색·표정 그대로(반쯤 감긴 눈과 속눈썹, 한쪽으로 올라간 입).
결정은 털 없는 장식(hard)이라 높이 맞춤에 들어가지 않는다: height 는 천 조각 범위로 적는다(결정 위끝 0.98 은 코드와 같은 자리).
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

TINT, LILAC, DEEP, SNOUT = '#9d86d8', '#a68fe2', '#6d57b4', '#e2dcf2'   # 주둥이 코드 #ece5fc: 털에서 날아가 조금 눌렀다
FACE = dict(eyes=dict(x=0.2, y=0.07, r=0.09, iris='#3fc2e6', lid=0.36, lash=1), nose=dict(y=-0.05, r=0.042, color='#5a4699'),
            mouth=dict(type='smirk', y=-0.14, w=0.075), cheeks=dict(x=0.33, y=-0.06, r=0.055, color='#f59ac4'))   # js/dolls.js 에서 그대로

def back_stitch(tint, top=0.36, bottom=-0.52):
    """등 가운데 홈질(plush.js stitches 와 같게): 0.05 마다 길이 0.03 땀, 색 = tint × 0.45(선형)."""
    c = L.srgb(L.lin(tint) * 0.45); col = '#' + ''.join(f'{int(round(v * 255)):02x}' for v in np.clip(c, 0, 1))
    return [dict(panel=None, a=(0, y - 0.015), b=(0, y + 0.015), r1=0.0055, r2=0.0055, color=col, kind='thread', side=-1) for y in np.arange(top, bottom, -0.05)]

def face():
    D = L.Decal(cz=0.3, radius=0.4); L.dolls_face(D, FACE, skin=LILAC); return D

def crystal(color, a, b, ra):
    """dolls.js crystal(color, a, b, ra) → 새틴 결정. 코드 버전처럼 굵고 뭉툭하게: 길이 = a→b, 굵기 = ra×0.95."""
    d = np.subtract(b, a); n = float(np.linalg.norm(d))
    return dict(shape='crystal', color=color, deep='#2f9fc4', at=(a, tuple(d / n), n, ra * 0.95, 0.3))

panels = {
    'body':  dict(color=LILAC, prims=[('E', (0, -0.26, -0.16), (0.47, 0.35, 0.5))]),
    'head':  dict(color=LILAC, prims=[('E', (0, 0.0, 0.34), (0.43, 0.37, 0.34))]),
    'snout': dict(color=SNOUT, seam=0.6, prims=[('E', (0, -0.11, 0.55), (0.25, 0.17, 0.17))]),
    'tail':  dict(color=LILAC, seam=0.8, prims=[('C', (0, -0.28, -0.6), (0, -0.12, -0.82), 0.15, 0.06, 1)]),
}
for sx, k in ((1, 'R'), (-1, 'L')):
    panels['ear' + k] = dict(color=DEEP, seam=0.85, prims=[('C', (sx * 0.33, 0.2, 0.26), (sx * 0.55, -0.16, 0.3), 0.1, 0.15, 0.5)])   # 처진 귀
    panels['paw' + k] = dict(color=DEEP, prims=[('E', (sx * 0.3, -0.56, 0.2), (0.16, 0.17, 0.19))])
    panels['hind' + k] = dict(color=DEEP, prims=[('E', (sx * 0.3, -0.56, -0.42), (0.16, 0.17, 0.19))])

SPEC = dict(
    id='seorideung',
    height=(-0.73, 0.37),              # 천 조각 y 범위(발 아래 ~ 머리 위). 코드 바운딩 박스(결정 포함)는 -0.73 ~ 1.08
    panels=panels,
    back_seam=['body'],
    appliques=[L.label((0.2, -0.42))] + back_stitch(TINT),
    # 등 결정 여섯: dolls.js 자리·크기 그대로
    hard=[crystal('#49c9e8', (0, 0.0, -0.18), (0, 0.98, -0.3), 0.23),
          crystal('#86e2f5', (0.16, 0.0, -0.1), (0.5, 0.66, -0.12), 0.18), crystal('#86e2f5', (-0.16, 0.0, -0.1), (-0.5, 0.66, -0.12), 0.18),
          crystal('#c9f6fc', (-0.06, 0.05, 0.0), (-0.14, 0.62, 0.1), 0.13),
          crystal('#c9f6fc', (0.13, -0.05, -0.42), (0.32, 0.48, -0.66), 0.16), crystal('#c9f6fc', (-0.13, -0.05, -0.42), (-0.32, 0.48, -0.66), 0.16)],
    face_panels=['head', 'snout'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

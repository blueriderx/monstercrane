"""번뜩이: 전기 속성. 분홍 몸, 남색 원반 귀(안쪽 노랑), 머리 위 번개 뿔, 노란 손, 배에 흰 천 + 남색 번개.
사용법은 README.md "한 종 만드는 순서". 표정은 js/dolls.js 그대로(한쪽 윙크, 노란 눈, 씩 웃는 입).
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

PINK, NAVY, YELLOW, BELLY = '#d63a7c', '#2a2b60', '#ffd32a', '#ffe9f1'
SIDE = (0, math.pi / 2, 0)
FACE = dict(eyes=dict(x=0.19, y=0.16, r=0.1, iris='#ffc81f', wink=1), brows=dict(y=0.34, tilt=0.15, w=0.075, color=NAVY, thick=0.022),
            mouth=dict(type='grin', y=-0.03, w=0.15), cheeks=dict(x=0.33, y=0.03, r=0.05, color='#ff8fb8'))   # js/dolls.js 에서 그대로

def face():
    D = L.Decal(cz=0.0, radius=0.42); L.dolls_face(D, FACE, skin=PINK); return D

def mirror(prim):
    if prim[0] == 'C': return ('C', (-prim[1][0],) + tuple(prim[1][1:]), (-prim[2][0],) + tuple(prim[2][1:])) + tuple(prim[3:])
    if prim[0] == 'Y': return ('Y', (-prim[1][0],) + tuple(prim[1][1:])) + tuple(prim[2:])
    return ('E', (-prim[1][0],) + tuple(prim[1][1:]), prim[2])

PAIRS = {   # 오른쪽(+x) 것만 적고 왼쪽은 거울
    'ear':  dict(color=NAVY, seam=0.9, prims=[('Y', (0.5, 0.16, -0.02), 0.25, 0.075, 0.06, SIDE)]),
    'earIn': dict(color=YELLOW, kind='felt', seam=0.6, prims=[('Y', (0.57, 0.16, -0.02), 0.14, 0.05, 0.04, SIDE)]),
    'arm':  dict(color=PINK, seam=0.8, prims=[('C', (0.28, -0.3, 0.06), (0.44, -0.38, 0.24), 0.125, 0.11, 1)]),
    'hand': dict(color=YELLOW, seam=0.8, prims=[('E', (0.47, -0.4, 0.27), (0.12, 0.12, 0.12))]),
    'foot': dict(color=NAVY, toes=1, prims=[('E', (0.22, -0.74, 0.13), (0.18, 0.13, 0.24))]),
}
panels = {
    'head': dict(color=PINK, prims=[('E', (0, 0.14, 0), (0.49, 0.38, 0.4))]),
    'body': dict(color=PINK, prims=[('C', (0, -0.5, 0), (0, -0.26, 0), 0.36, 0.3, 1)]),
    # 번개 뿔: 꺾인 세 마디를 한 장의 펠트로(납작함 0.62 그대로)
    'bolt': dict(color=YELLOW, kind='felt', seam=0.7, prims=[('C', (-0.04, 0.4, 0), (0.2, 0.72, 0), 0.17, 0.11, 0.62), ('C', (0.2, 0.72, 0), (-0.13, 0.78, 0), 0.11, 0.1, 0.62),
                                                         ('C', (-0.13, 0.78, 0), (0.1, 1.12, 0), 0.1, 0.025, 0.62)]),
}
for k, p in PAIRS.items():
    panels[k + 'R'] = p; panels[k + 'L'] = dict(p, prims=[mirror(q) for q in p['prims']])

SPEC = dict(
    id='beontteuk',
    height=(-0.88, 1.143),             # 코드 버전 바운딩 박스 y
    panels=panels,
    back_seam=['head', 'body'],
    # 배: 흰 천 + 분홍 홈질, 그 위에 남색 번개. 뒷면 상표
    appliques=[dict(panel='body', at=(0, -0.46), r=(0.22, 0.21), color=BELLY, stitch=PINK, above=-0.6),   # 발 사이로 땀이 새지 않게
               dict(panel='body', shape='bolt', at=(0, -0.46), r=(0.12, 0.15), color=NAVY),
               L.label((0.2, -0.42)), L.back_stitch('#d8407f')],
    hard=[],
    face_panels=['head'],
    face_decal=face,
    tris=14300, tris_near=21500,
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

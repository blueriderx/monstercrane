"""짜르르: 전기 속성, 번개 꼬리 도마뱀붙이. 낮고 긴 몸에 선 네발, 넓적한 머리, 밑동이 굵고 끝이 가는 용수철 꼬리가 위로 서고, 끝에 노란 네 갈래 불꽃.
종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup -t 4 --python tools/blender/jjareureu.py -- shape|detail|bake
  $B -b --factory-startup -t 4 --python tools/blender/jjareureu.py -- preview high|low|near <출력폴더>
표정: 장난. 속눈썹 있는 큰 분홍 눈 둘(윙크는 번뜩이 몫), 송곳니 하나 보이는 벌린 입, 이마의 노란 반짝임.
유사성: 분홍 여우 몸 + 솜꼬리(식스테일·이브이)를 버리고 귀·주둥이 없는 청록 도마뱀붙이로 바꿨다. 노란 몸(피카츄)은 쓰지 않고
납작한 노란 번개 꼬리도 피카츄 기호라 둥근 용수철 꼬리로 바꾸고, 노랑은 꼬리 끝 불꽃과 이마 반짝임에만. 초록 두발 + 붉은 배 + 노란 눈(나무지기)과도 겹치지 않게 네발·크림 배·분홍 눈.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

TEAL, CREAM, FOOT, YEL, PINK = '#2fa79b', '#f3e6cc', '#1d6b6e', '#ffd23f', '#ff6f9f'
INK = '#14302e'

def face():
    """얼굴 자수(머리를 감싼 투영). 머리 중심 z 0.26, 반지름 약 0.36."""
    D = L.Decal(cz=0.26, radius=0.37)
    D.col[:] = L.lin(TEAL)                        # 바탕을 얼굴 천 색으로: 흰 바탕이 경계에서 번진다
    for sx in (1, -1):
        D.eye(sx * 0.22, 0.06, w=0.118, h=0.126, tilt=0, sx=sx, ink=INK, iris=L.iris('#ff6f9f'), lash=1)
    # 이마의 노란 네 갈래 반짝임(전기 표지, 펠트)
    star = [((0.065 if k % 2 == 0 else 0.02) * math.sin(k * math.pi / 4), 0.22 + (0.065 if k % 2 == 0 else 0.02) * math.cos(k * math.pi / 4)) for k in range(9)]
    d, _ = D.path(star, 0.011); D.put(np.minimum(d, D.ell(0, 0.22, 0.026, 0.026)), YEL, emb=False)
    D.mouth('open', 0, -0.11, w=0.048, color=INK, fang=1)
    return D

def standing(chest, hip, rc, rh, leg, floor=-0.74, wide=0.2):
    """dolls.js standing() 과 같은 자리: 가슴~엉덩이 몸통, 윗다리 넷(충돌체 없음), 발 넷."""
    dx, dz = hip[0] - chest[0], hip[2] - chest[2]; n = math.hypot(dx, dz); side = (-dz / n, dx / n)
    out = {'body': [('C', chest, hip, rc, rh, 1)]}
    for tag, (x, y, z), r in (('F', chest, rc), ('B', hip, rh)):
        for s, lr in ((1, 'L'), (-1, 'R')):
            X, Z = x + side[0] * s * wide, z + side[1] * s * wide; mid = (y + floor) / 2 - 0.05
            out['leg' + tag + lr] = [('C', (X, y - r * 0.25, Z), (X, mid, Z), leg * 1.3, leg, 1)]
            out['paw' + tag + lr] = [('E', (X, floor + 0.015, Z + 0.03), (leg * 1.12, leg * 1.15, leg * 1.35))]
    return out

# 꼬리: 코드 SPRING 과 같은 점을 지나는 매끈한 용수철 관(밑동 굵고 끝 가늘게). 꺾이는 곳마다 좁은 분홍 마디
TAIL = [(0.12, -0.46, -0.56, 0.16), (0.52, -0.3, -0.62, 0.15), (0.22, -0.08, -0.64, 0.13), (0.56, 0.14, -0.64, 0.11),
        (0.3, 0.34, -0.64, 0.09), (0.56, 0.54, -0.64, 0.07), (0.42, 0.7, -0.62, 0.05)]
M, BAND = len(TAIL) - 1, 0.007
FAT = [(x, y, z, r + 0.009) for x, y, z, r in TAIL]    # 분홍 띠는 조금 굵은 관: 겉에 감겨 경계가 고리로 곧다(같은 굵기로 나누면 굽은 곳에서 톱니)
def tail_panels():
    out = {'tail': dict(color=TEAL, prims=L.tube(TAIL, 0, 1, n=60, flat=0.75))}
    for i in range(1, M):
        out[f'band{i}'] = dict(color=PINK, seam=0.6, prims=L.tube(FAT, i / M - BAND, i / M + BAND, n=200, flat=0.75))
    return out

B = standing((0, -0.47, 0.12), (0.1, -0.5, -0.4), 0.22, 0.21, 0.09, wide=0.22)

SPEC = dict(
    id='jjareureu',
    height=(-0.85, 0.75),             # 코드 천 부품 y 범위(발 아래 ~ 꼬리 끝, 불꽃 제외)
    panels={
        'head':  dict(color=TEAL, prims=[('E', (0, 0.02, 0.26), (0.46, 0.31, 0.36))]),
        'body':  dict(color=TEAL, prims=B['body'] + [('C', (0, -0.42, 0.14), (0, -0.1, 0.24), 0.21, 0.22, 1), ('C', (0, -0.02, 0.06), (0.04, -0.36, -0.2), 0.2, 0.21, 1)]),   # 뒷목: 머리에서 등으로
        'bib':   dict(color=CREAM, seam=0.6, prims=[('E', (0, -0.36, 0.3), (0.16, 0.17, 0.1))]),
        **{k: dict(color=TEAL, seam=0.8, prims=v) for k, v in B.items() if k.startswith('leg')},
        **{k: dict(color=FOOT, seam=0.9, toes=1, prims=v) for k, v in B.items() if k.startswith('paw')},
        **tail_panels(),
    },
    back_seam=['head', 'body'],
    appliques=[],
    # 꼬리 끝 네 갈래 노란 불꽃(이마 무늬와 같은 모양). 털 없는 펠트
    hard=[dict(shape='star', kind='felt', color=YEL, deep='#f0b81e', at=((0.42, 0.78, -0.62), (0, 0, 1), 0.1, 0.022, 0), points=4, inner=0.3)],   # 별 두께: 0.04 는 옆에서 네모 블록처럼 보였다
    face_panels=['head'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

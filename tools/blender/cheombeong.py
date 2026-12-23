"""첨벙이: 물 속성, 외뿔 아기 고래. 동그란 몸 하나가 머리이자 몸통, 흰 배, 위로 치켜든 꼬리지느러미, 두 색 천을 감은 뿔. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup -t 4 --python tools/blender/cheombeong.py -- shape|detail|bake
  $B -b --factory-startup -t 4 --python tools/blender/cheombeong.py -- preview high|low|near <출력폴더>
표정: 순하고 신난 얼굴. 아주 멀리 떨어진 작은 세로 단추 눈(남색, 아래만 물빛), 크게 벌린 웃는 입, 볼에 분홍 펠트.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

BLUE, DEEP, BELLY = '#2f93cb', '#1f6da8', '#e4eae0'      # 흰 배는 코드 #f4f7ee 보다 눌러야 털에서 날아가지 않는다
PEACH, CORAL = '#ffb38f', '#ff7c5c'
AQUA = '#8fd6ec'
INK = '#13324f'

def face():
    """얼굴 자수(몸 앞면을 감싼 투영). 몸 중심 z 0.02, 반지름 약 0.52."""
    D = L.Decal(cz=0.02, radius=0.52)
    for sx in (1, -1):
        D.put(D.ell(sx * 0.31, 0.02, 0.094, 0.134), '#eef3ec', angle=0.3)        # 흰 테(파란 몸에서 눈이 묻히지 않게)
        D.eye(sx * 0.31, 0.02, w=0.078, h=0.118, tilt=sx * 0.03, sx=sx, ink=INK, iris=('#173a5c', '#1f5b86', '#46cde3'), lash=0)   # 멀리 떨어진 세로 단추 눈
        D.put(D.ell(sx * 0.37, -0.07, 0.058, 0.034), '#f6a5a3', emb=False)      # 볼 분홍 펠트(털 있음)
    D.mouth('open', 0, -0.035, w=0.07, color=INK, inside='#a8445e', tongue='#f08aa0')
    # 배 위 가장자리를 따라 물결 무늬 천 한 줄(물 속성 표지)
    import numpy as np
    xs = np.linspace(-0.5, 0.5, 41)
    d, _ = D.path([(x, -0.215 + 0.024 * np.cos(x * 26)) for x in xs], 0.014)
    D.put(d, AQUA, emb=False)
    return D

# 꼬리: 엉덩이 뒤에서 오른쪽 위로 치켜든다(코드 체인과 같은 점·굵기)
TAIL = [(0.12, -0.2, -0.3, 0.3), (0.42, -0.14, -0.48, 0.19), (0.62, 0.1, -0.48, 0.12)]
# 뿔: 이마에서 앞위로. 두 색 천을 번갈아 감았다(마디마다 얕은 봉제선)
HORN = [(0, 0.28, 0.2, 0.17), (0, 0.42, 0.25, 0.145), (0, 0.56, 0.3, 0.12), (0, 0.7, 0.34, 0.09), (0, 0.82, 0.37, 0.065), (0, 0.94, 0.4, 0.025)]

def horn():
    return {f'horn{i}': dict(color=(PEACH, CORAL)[i % 2], seam=0.55, prims=L.tube(HORN, i / 5, (i + 1) / 5)) for i in range(5)}

SPEC = dict(
    id='cheombeong',
    height=(-0.66, 0.965),            # 코드 부품 y 범위(배 아래 ~ 뿔 끝)
    panels={
        'body':   dict(color=BLUE, prims=[('E', (0, -0.12, 0.02), (0.55, 0.46, 0.5))]),
        'belly':  dict(color=BELLY, seam=0.7, prims=[('E', (0, -0.3, 0.14), (0.46, 0.33, 0.44))]),
        'tail':   dict(color=BLUE, seam=0.8, prims=L.tube(TAIL, 0, 1)),
        'fluke':  dict(color=DEEP, seam=0.7, prims=[('C', (0.6, 0.12, -0.48), (0.42, 0.46, -0.46), 0.09, 0.15, 0.45),
                                                    ('C', (0.62, 0.12, -0.48), (0.86, 0.36, -0.44), 0.09, 0.15, 0.45)]),
        'finL':   dict(color=DEEP, seam=0.8, prims=[('C', (0.46, -0.32, 0.12), (0.74, -0.52, 0.24), 0.1, 0.165, 0.36)]),
        'finR':   dict(color=DEEP, seam=0.8, prims=[('C', (-0.46, -0.32, 0.12), (-0.74, -0.52, 0.24), 0.1, 0.165, 0.36)]),
        **horn(),
    },
    back_seam=['body'],
    appliques=[],
    hard=[],
    face_panels=['body', 'belly'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

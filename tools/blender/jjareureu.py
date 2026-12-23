"""짜르르: 전기 속성, 부푼 꼬리 아기 담비. 선 네발, 몸보다 큰 솜꼬리가 물결치며 위로 선다. 종별 내용만 적는다(공통은 plushlib.py, 사용법은 README.md).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --factory-startup -t 4 --python tools/blender/jjareureu.py -- shape|detail|bake
  $B -b --factory-startup -t 4 --python tools/blender/jjareureu.py -- preview high|low|near <출력폴더>
표정: 장난. 한쪽 눈을 찡긋(^ 모양 자수), 다른 눈은 바깥이 올라간 큰 눈, 송곳니 하나 보이는 벌린 입.
다른 작품과 겹치지 않게: 노란색·번개 모양 꼬리·붉은 볼을 쓰지 않는다. 코드 버전의 지그재그 꼬리는 같은 점을 지나는
매끈한 물결 곡선(Catmull-Rom)으로 바꿨고, 노란 눈은 민트색, 꼬리 끝의 노르스름한 크림은 흰 크림으로 바꿨다.
전기 표지: 정전기로 부푼 굵은 꼬리 + 꼬리 둘레의 작은 민트 불꽃 별(장식, 충돌체 없음).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

BERRY, CREAM, PLUM = '#c93c64', '#f3e6d6', '#5a1f3d'
SPARK = '#9ff0e6'
INK = '#2a1022'

def face():
    """얼굴 자수(머리를 감싼 투영). 머리 중심 z 0.12, 반지름 약 0.36."""
    D = L.Decal(cz=0.12, radius=0.37)
    D.eye(0.205, 0.215, w=0.105, h=0.112, tilt=0.22, sx=1, ink=INK, iris=L.iris('#3fd0b8'), lash=1)
    # 찡긋한 눈(인형 기준 오른쪽): 위로 볼록한 굵은 활 + 바깥 끝 속눈썹
    import numpy as np
    arc = [(-0.205 + 0.075 * np.sin(t), 0.2 + 0.045 * np.cos(t)) for t in np.linspace(-1.35, 1.35, 13)]
    d, al = D.path(arc, [0.006 + 0.006 * np.cos(t) for t in np.linspace(-1.35, 1.35, 13)]); D.put(d, INK, along=al)
    d, _ = D.path([(-0.285, 0.205), (-0.312, 0.228)], [0.005, 0.0022]); D.put(d, INK, angle=1.2)
    # 이마의 민트 불꽃 별 무늬 천(전기 표지, 털 있음): 네 갈래 반짝임
    import math
    star = [(0.0 + (0.07 if k % 2 == 0 else 0.022) * math.sin(k * math.pi / 4), 0.4 + (0.07 if k % 2 == 0 else 0.022) * math.cos(k * math.pi / 4)) for k in range(9)]
    d, _ = D.path(star, 0.012); D.put(np.minimum(d, D.ell(0, 0.4, 0.03, 0.03)), SPARK, emb=False)
    D.nose(0, 0.11, w=0.042, h=0.027, color=PLUM)
    D.mouth('open', 0, 0.06, w=0.042, color=INK, fang=1)
    return D

# 꼬리: 코드 체인과 같은 점을 지나는 매끈한 물결(번개처럼 꺾지 않는다). 굵기는 충돌체보다 0.03 부풀렸다
TAIL = [(0.4, -0.34, -0.48, 0.16), (0.74, -0.14, -0.46, 0.22), (0.5, 0.14, -0.44, 0.24), (0.8, 0.42, -0.42, 0.23), (0.62, 0.72, -0.4, 0.13)]
# 다리: 코드 standing() 이 만든 위치(윗다리는 충돌체 없음, 발은 있음). (x, z, 윗다리 위 y)
LEGS = {'FL': (0.076, 0.214, -0.472), 'FR': (-0.176, -0.014, -0.472), 'BL': (0.526, -0.286, -0.518), 'BR': (0.274, -0.514, -0.518)}

def legs():
    out = {}
    for k, (x, z, top) in LEGS.items():
        out['leg' + k] = dict(color=BERRY, seam=0.8, prims=[('C', (x, top + 0.04, z), (x, -0.64, z), 0.124, 0.096, 1)])
        out['paw' + k] = dict(color=PLUM, seam=0.9, toes=1, prims=[('E', (x, -0.745, z + 0.035), (0.105, 0.11, 0.13))])
    return out

SPEC = dict(
    id='jjareureu',
    height=(-0.854, 0.82),            # 코드 부품 y 범위(발 아래 ~ 꼬리 끝)
    panels={
        'head':   dict(color=BERRY, prims=[('E', (0, 0.19, 0.12), (0.43, 0.29, 0.34))]),   # 담비답게 옆으로 넓고 납작한 머리(충돌체와 0.03 차이)
        'muzzle': dict(color=CREAM, seam=0.5, prims=[('E', (0, 0.05, 0.43), (0.19, 0.125, 0.25))]),   # 담비답게 주둥이를 조금 길게
        'body':   dict(color=BERRY, prims=[('C', (-0.05, -0.42, 0.1), (0.4, -0.46, -0.4), 0.21, 0.23, 1),
                                           ('C', (-0.04, -0.4, 0.1), (0, -0.02, 0.1), 0.21, 0.2, 1)]),     # 선 가슴과 몸통이 한 장
        'bib':    dict(color=CREAM, seam=0.6, prims=[('E', (-0.02, -0.26, 0.22), (0.16, 0.26, 0.12))]),
        **legs(),
        'earL':   dict(color=BERRY, seam=0.8, prims=[('C', (0.31, 0.4, 0.02), (0.41, 0.47, 0.0), 0.1, 0.07, 0.55)]),   # 옆으로 비스듬히 누운 작은 귀(머리 위 둥근 귀는 곰, 선 세모 귀는 고양이로 읽힌다)
        'earR':   dict(color=BERRY, seam=0.8, prims=[('C', (-0.31, 0.4, 0.02), (-0.41, 0.47, 0.0), 0.1, 0.07, 0.55)]),   # 옆으로 비스듬히 누운 작은 귀(머리 위 둥근 귀는 곰, 선 세모 귀는 고양이로 읽힌다)
        'tail':   dict(color=BERRY, prims=L.tube(TAIL, 0, 0.86)),
        'tip':    dict(color=CREAM, seam=0.4, prims=L.tube(TAIL, 0.86, 1)),   # 경계는 곧은 곳에: 굽은 곳(0.75~0.8)에 두면 굵은 관끼리 거리가 같아져 경계가 얼룩진다
    },
    back_seam=['head', 'body'],
    # 귀 안쪽 자두색 펠트(코드 버전의 덧댄 귀 안쪽)
    appliques=[dict(panel='earL', a=(0.34, 0.415), b=(0.39, 0.45), r1=0.05, r2=0.03, color=PLUM),
               dict(panel='earR', a=(-0.34, 0.415), b=(-0.39, 0.45), r1=0.05, r2=0.03, color=PLUM)],
    # 꼬리 둘레 정전기 불꽃: 작고 납작한 민트 새틴 별(장식, 충돌체 없음). 꼬리 겉면에 반쯤 묻힌다
    hard=[dict(shape='star', color=SPARK, deep='#5fd6c8', points=4, inner=0.38, at=(c, d, 0.09, 0.022, 0.3))
          for c, d in (((1.02, 0.4, -0.36), (1, 0, 0.4)), ((0.28, 0.16, -0.4), (-1, 0, 0.4)), ((0.94, -0.14, -0.4), (1, 0, 0.5)))],
    face_panels=['head', 'muzzle'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=82,
    decimate_share=0.7,
)

if __name__ == '__main__':
    L.run(SPEC)

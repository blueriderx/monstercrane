"""new_id: 한 줄 설명(속성, 무엇을 닮은 인형인지). 사용법은 README.md "한 종 만드는 순서".

  초안: node tools/blender/from_dolls.mjs <id> --write   (이 틀에 js/dolls.js 값을 채워 tools/blender/<id>.py 로 쓴다)
  뽑기: python3 tools/blender/build.py <id>              (shape → detail → bake, 굽기는 잠금으로 한 번에 하나)
  보기: $B -b --factory-startup --python tools/blender/<id>.py -- preview high|low|near <출력폴더>
좌표는 js/dolls.js 와 같다: x 오른쪽(인형 기준 왼쪽), y 위, z 앞(얼굴). 단위는 코드 버전과 같다(키 약 1.6).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

MAIN, ACCENT = '#d3d9e8', '#6774c0'     # 흰색·아주 밝은 색은 조금 눌러야(#d0~#e0) 그늘이 보인다

def face():
    """얼굴 자수. 좌표는 정면 x, y(머리를 감싸 투영하므로 옆에서도 보인다)."""
    D = L.Decal()                                                   # cz·radius: 머리 중심 z·반지름에 맞춘다
    for sx in (1, -1): D.eye(sx * 0.2, 0.16, tilt=sx * 0.1, sx=sx, skin=MAIN)   # lid=0.2, lid_angle=-0.3 이면 새침한 눈
    D.nose(0, 0.058)
    D.mouth('cat', 0, 0.034)                                        # cat / smile / flat / pout / open(fang=1)
    # D.brow(sx * 0.2, 0.3, angle=0.2, sx=sx)                       # 눈썹(화난·걱정 표정)
    # D.put(D.ell(0, 0.43, 0.04, 0.06), ACCENT, emb=False)          # 무늬 천(자수 아님, 털 있음)
    return D

SPEC = dict(
    id='new_id',
    height=(-0.8, 0.8),                 # 천 조각(panels)이 차지하는 y 범위. 장식(hard)이 위·아래로 튀어나오면 그만큼 뺀다(넣으면 몸이 그만큼 부푼다)
    # 천 조각 하나 = 한 장의 천. 조각끼리 만나는 곳에 봉제선 골이 생긴다(같은 조각 안의 도형끼리는 매끈하게 이어진다).
    #   ('E', 중심, 반지름xyz) 타원체 / ('C', a, b, r1, r2, 납작함) 캡슐 / L.tube([(x,y,z,r), …], t0, t1) 굽은 관
    #   seam: 1 깊은 골, 0.4~0.7 얕게 꿰맴(얼굴 주둥이·꼬리 끝) · toes=1 발가락 홈 둘 · pin: 귀처럼 납작하게 누른 정도
    panels={
        'head': dict(color=MAIN, prims=[('E', (0, 0.19, 0.07), (0.47, 0.40, 0.385))]),
        'body': dict(color=MAIN, prims=[('E', (0, -0.43, -0.07), (0.35, 0.36, 0.34))]),
    },
    back_seam=['head', 'body'],         # 뒤 가운데 솔기를 넣을 조각
    appliques=[],                       # 덧댄 천: dict(panel, a=(x,y), b=(x,y), r1, r2, color, kind='felt'), 앞면에만
    # 딱딱한 장식(털 없음, 새틴): shape = crystal / horn / leaf / star / ring / moon
    #   at=(뿌리, 방향, 길이, 굵기, 비틀기). 충돌체가 있는 부품이면 js/dolls.js 의 a→b 길이·굵기에 맞춘다
    hard=[
    ],
    face_panels=['head'],               # 얼굴 자수가 찍힐 조각
    face_decal=face,
    tris=15000, tris_near=22000,        # 기계 안 / 가챠·도감 확대(파일당 1MB 이하가 되게)
)

if __name__ == '__main__':
    L.run(SPEC)

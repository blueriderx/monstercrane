"""돌탑이: 땅 속성, 돌 넷을 쌓은 탑. 돌마다 다른 천(펠트·밍키·새틴)이고 위 돌 무게에 눌려 맞닿은 곳이 오목하다. 꼭대기에 새싹.
사용법은 README.md "한 종 만드는 순서". 표정: 눈을 감고 웃는 느긋한 얼굴.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

BASE, CREAM, CLAY, TOP = '#5f6778', '#dcc9a6', '#b9674a', '#7d8494'
ARM, FOOT, MOSS, LEAF = '#8f97a8', '#434a5a', '#5d9c4d', '#83c74f'

FACE = dict(eyes=dict(x=0.19, y=0.06, r=0.085, closed=1), brows=dict(y=0.19, tilt=0.3, w=0.05, color='#8c7450', thick=0.022),
            mouth=dict(type='smile', y=-0.07, w=0.06), cheeks=dict(x=0.33, y=-0.03, r=0.06, color='#ef8b6d'))   # js/dolls.js 에서 그대로

def face():
    D = L.Decal(cz=0.0, radius=0.44); L.dolls_face(D, FACE, skin=CREAM); return D

SPEC = dict(
    id='doltap',
    height=(-0.85, 0.86),              # 천 조각(panels)의 y 범위. 새싹(장식)은 빼고 잰다
    panels={
        # 돌 넷: 맞닿는 곳이 깊은 봉제선, 위 돌 무게로 아래 돌 윗면이 살짝 눌린다(주름 pucker)
        'base':  dict(color=BASE, kind='felt', prims=[('E', (0, -0.47, 0), (0.62, 0.31, 0.5))]),          # 두꺼운 펠트, 털 없음
        'mid':   dict(color=CREAM, prims=[('E', (0, 0.02, 0), (0.5, 0.31, 0.42)), ('E', (0, -0.12, 0), (0.505, 0.17, 0.425))]),                       # 얼굴 돌: 밍키
        'clay':  dict(color=CLAY, kind='felt', prims=[('E', (0.03, 0.46, 0), (0.34, 0.2, 0.3)), ('E', (0.03, 0.37, 0), (0.345, 0.12, 0.305))]),
        'cap':   dict(color=TOP, kind='satin', prims=[('E', (-0.02, 0.73, 0), (0.2, 0.13, 0.18)), ('E', (-0.02, 0.67, 0), (0.205, 0.08, 0.185))]),        # 꼭대기 조약돌: 반들반들
        'armL':  dict(color=ARM, seam=0.8, prims=[('E', (0.58, -0.12, 0.12), (0.17, 0.14, 0.16))]),
        'armR':  dict(color=ARM, seam=0.8, prims=[('E', (-0.58, -0.12, 0.12), (0.17, 0.14, 0.16))]),
        'footL': dict(color=FOOT, kind='felt', prims=[('E', (0.29, -0.74, 0.18), (0.2, 0.11, 0.23))]),
        'footR': dict(color=FOOT, kind='felt', prims=[('E', (-0.29, -0.74, 0.18), (0.2, 0.11, 0.23))]),
    },
    back_seam=['mid'],
    # 덧댄 천: 아래 돌의 이끼와 얼룩, 흙돌의 점
    # 덧댄 천: dolls.js patches 그대로(이끼는 물결 윤곽 + 연두 홈질) + 뒷면 상표
    appliques=[dict(panel='base', shape='moss', at=(0.3, -0.36), r=(0.15, 0.09), color=MOSS, stitch=LEAF),
               dict(panel='base', at=(-0.28, -0.5), r=(0.07, 0.05), color='#737c8f'),
               dict(panel='base', at=(-0.12, -0.6), r=(0.045, 0.03), color='#737c8f'),
               dict(panel='clay', at=(-0.12, 0.49), r=(0.05, 0.03), color='#cf8060'),
               dict(panel='clay', at=(0.16, 0.45), r=(0.065, 0.04), color='#cf8060'),
               L.label((0.2, -0.42)), L.back_stitch('#7b7f8c')],
    # 새싹: 줄기(뿔 모양) + 잎 둘. 잎은 코드 버전 원뿔(충돌체) 자리·길이
    hard=[dict(shape='horn', kind='felt', color='#4d9444', at=((-0.02, 0.8, 0), (0.22, 1, 0), 0.2, 0.042, 0), bend=0.06),
          dict(shape='leaf', kind='felt', color=LEAF, deep='#5fa13c', at=((0.02, 0.97, 0), (0.22, 0.11, 0), 0.31, 0.105, 0), bend=0.05),
          dict(shape='leaf', kind='felt', color=LEAF, deep='#5fa13c', at=((0.02, 0.97, 0), (-0.19, 0.09, 0), 0.27, 0.095, 0), bend=0.05)],
    face_panels=['mid'],
    face_decal=face,
    tris=13800, tris_near=21000,       # 털 없는 조각이 많아 경계 정점이 늘어 용량이 크다
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

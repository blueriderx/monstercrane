"""톡별이: 별 속성(희귀). 살구색 둥근 몸에 별사탕 돌기(흰·분홍·하늘·노랑 차례), 등 뒤 금빛 별똥 꼬리, 배에 노란 별.
사용법은 README.md "한 종 만드는 순서". 표정은 js/dolls.js 그대로(별 박힌 분홍 눈, 씩 웃는 입).
돌기 자리·길이·색 순서는 코드 버전과 같다(충돌체). 만듦새만: 같은 꼴의 반들한 새틴 돌기, 뿌리를 몸에 묻어 꿰맨 듯이.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

SKIN, FOOT, GOLD = '#ffd9b8', '#e8745a', '#ffd54a'
CANDY = ['#ffffff', '#ff86a6', '#7fd6f5', '#ffd54a']
FACE = dict(eyes=dict(x=0.18, y=0.12, r=0.115, iris='#ff7fa0', star=1), mouth=dict(type='grin', y=-0.05, w=0.08),
            cheeks=dict(x=0.31, y=0.0, r=0.06, color='#ff8790'))   # js/dolls.js 에서 그대로

def spikes():
    """dolls.js 와 같은 피보나치 방향 26개 중 얼굴·배·바닥을 뺀 것. (뿌리, 끝, 색)."""
    out = []
    for i in range(26):
        y = 1 - (i + 0.5) / 26 * 2; r = math.sqrt(1 - y * y); a = i * 2.39996 + 0.9; x, z = math.cos(a) * r, math.sin(a) * r
        if (z > 0.42 and -0.95 < y < 0.78) or y <= -0.8: continue
        out.append(((x * 0.36, 0.05 + y * 0.34, z * 0.34), (x * 0.68, 0.05 + y * 0.66, z * 0.65), CANDY[len(out) % 4]))
    return out

def candy(a, b, color):
    d = [q - p for p, q in zip(a, b)]; Ld = math.sqrt(sum(v * v for v in d))
    deep = '#' + ''.join(f'{int(int(color[k:k + 2], 16) * 0.82):02x}' for k in (1, 3, 5))
    return dict(shape='candy', kind='satin', color=color, deep=deep, at=(a, d, Ld + 0.07, 0.16, 0.0), inner=0.07 / 0.16, lo_level=0)   # 돌기 20개: 로우폴리는 나누지 않는다

def face():
    D = L.Decal(cz=0.0, radius=0.44); L.dolls_face(D, FACE, skin=SKIN); return D

SPEC = dict(
    id='tokbyeol',
    height=(-0.77, 0.49),              # 천 조각(panels)의 y 범위. 돌기·꼬리(장식)는 빼고 잰다
    panels={
        'head':  dict(color=SKIN, prims=[('E', (0, 0.05, 0), (0.48, 0.45, 0.44))]),
        'body':  dict(color=SKIN, prims=[('E', (0, -0.42, 0), (0.34, 0.29, 0.31))]),
        'footR': dict(color=FOOT, toes=1, prims=[('E', (0.2, -0.66, 0.14), (0.18, 0.12, 0.23))]),
        'footL': dict(color=FOOT, toes=1, prims=[('E', (-0.2, -0.66, 0.14), (0.18, 0.12, 0.23))]),
        'armR':  dict(color=FOOT, seam=0.8, prims=[('C', (0.34, -0.26, 0.14), (0.5, -0.2, 0.32), 0.1, 0.105, 1)]),
        'armL':  dict(color=FOOT, seam=0.8, prims=[('C', (-0.34, -0.26, 0.14), (-0.5, -0.2, 0.32), 0.1, 0.105, 1)]),
    },
    back_seam=[],
    appliques=[dict(panel='body', shape='star', at=(0, -0.4), r=(0.14, 0.14), color=GOLD), L.label((0.14, -0.47))],
    # 돌기 + 별똥 꼬리(금빛 새틴 뿔)
    hard=[candy(a, b, c) for a, b, c in spikes()]
       + [dict(shape='horn', kind='satin', color=GOLD, deep='#e0a72a', at=((0, -0.25, -0.4), (0, 0.23, -0.46), 0.54, 0.12, 0))],
    face_panels=['head'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

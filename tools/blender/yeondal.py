"""연달이: 바람 속성, 마름모 방패연. 앞뒤 두 장을 테두리에서 꿰맨 솜 방석 몸, 옆 날개, 지그재그 꼬리와 리본.
사용법은 README.md "한 종 만드는 순서". 표정: 눈을 동그랗게 뜨고 입을 오 벌린 신난 얼굴.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

WHITE, RED, BLUE, SKY, YELLOW = '#e4e6ea', '#f0614e', '#2b9bd2', '#86cfee', '#f6c73c'
DIAMOND = (0, 0, math.pi / 4)
DIAMONDS = [((0, 0.56), 0.17, RED), ((0.4, 0.16), 0.17, BLUE), ((-0.4, 0.16), 0.17, BLUE), ((0, -0.24), 0.17, YELLOW)]

FACE = dict(eyes=dict(x=0.14, y=0.23, r=0.095, iris='#2fa3da', wide=1), brows=dict(y=0.4, tilt=0.3, w=0.045, color='#2d5f86', thick=0.018),
            mouth=dict(type='oh', y=0.04, w=0.05), cheeks=dict(x=0.2, y=0.08, r=0.04, color='#ff9f90'))   # js/dolls.js 에서 그대로

def face():
    """평평한 앞면이라 투영 축을 멀리 둔다(u ≈ x). 덧댄 마름모 둘레는 흰 홈질."""
    D = L.Decal(cz=-2.0, radius=2.2, x0=-0.62, y0=-0.46, size=1.24)
    for (cx, cy), r, _ in DIAMONDS:                                  # 홈질: 마름모 안쪽 0.025 를 따라 끊긴 땀
        k = r - 0.028; pts = [(cx, cy + k), (cx + k, cy), (cx, cy - k), (cx - k, cy), (cx, cy + k)]
        d, al = D.path(pts, 0.0045); dash = (al % 0.03) < 0.018
        D.put(d + (~dash) * 1.0, '#ffffff', along=al, lift=0.7)
    L.dolls_face(D, FACE, skin=WHITE)                                 # dolls.js 표정 그대로
    return D

SPEC = dict(
    id='yeondal',
    height=(-1.146, 0.739),            # 코드 버전 바운딩 박스 y
    panels={
        # 몸: 앞판·뒤판 두 장(두께 0.4). 두 장이 만나는 테두리가 봉제선, 가운데는 솜으로 부푼다
        'front': dict(color=WHITE, prims=[('B', (0, 0.16, 0.025), (0.46, 0.46, 0.15), 0.14, DIAMOND), ('E', (0, 0.16, 0.03), (0.4, 0.4, 0.2))]),   # 가운데가 솜으로 볼록
        'back':  dict(color=WHITE, prims=[('B', (0, 0.16, -0.025), (0.46, 0.46, 0.15), 0.14, DIAMOND), ('E', (0, 0.16, -0.03), (0.4, 0.4, 0.2))]),
        # 옆 날개(납작한 천 두 겹)
        'wingL': dict(color=BLUE, seam=0.8, prims=[('C', (0.55, 0.18, -0.02), (0.84, 0.42, -0.12), 0.09, 0.14, 0.5)]),
        'wingR': dict(color=BLUE, seam=0.8, prims=[('C', (-0.55, 0.18, -0.02), (-0.84, 0.42, -0.12), 0.09, 0.14, 0.5)]),
        'finL':  dict(color=SKY, seam=0.8, prims=[('C', (0.55, 0.13, -0.02), (0.85, 0.1, -0.12), 0.08, 0.12, 0.5)]),
        'finR':  dict(color=SKY, seam=0.8, prims=[('C', (-0.55, 0.13, -0.02), (-0.85, 0.1, -0.12), 0.08, 0.12, 0.5)]),
        # 꼬리: 마름모 아래 꼭짓점에서 지그재그로 내려가는 한 줄기
        'tail':  dict(color=RED, seam=0.6, prims=L.tube([(0, -0.42, 0, 0.12), (0.16, -0.62, -0.03, 0.085), (-0.08, -0.82, -0.08, 0.075), (0.1, -1.0, -0.1, 0.05)], 0, 1, n=24)),
        'bowA':  dict(color=YELLOW, seam=0.7, prims=[('C', (0.18, -0.6, -0.02), (0.4, -0.52, -0.02), 0.045, 0.1, 0.55)]),
        'bowB':  dict(color=YELLOW, seam=0.7, prims=[('C', (0.12, -0.62, -0.02), (-0.08, -0.5, 0.03), 0.045, 0.1, 0.55)]),
        'endA':  dict(color=BLUE, seam=0.7, prims=[('C', (0.1, -0.98, -0.1), (0.3, -0.94, -0.1), 0.04, 0.09, 0.55)]),
        'endB':  dict(color=BLUE, seam=0.7, prims=[('C', (0.1, -0.98, -0.1), (-0.08, -1.06, -0.1), 0.04, 0.09, 0.55)]),
    },
    back_seam=[],
    # 덧댄 마름모 펠트: 앞 넷, 뒤 큰 것 하나
    appliques=[dict(panel='front', shape='diamond', at=c, r=(r, r), color=col) for c, r, col in DIAMONDS]
             + [dict(panel='back', shape='diamond', at=(0, 0.16), r=(0.24, 0.24), color=RED, side=-1, stitch='#ffffff'), L.label((0, -0.2))],
    hard=[],
    face_panels=['front'],
    face_decal=face,
    seam_dark=0.1,                     # 흰 천: 봉제선 그늘이 때처럼 보이지 않게
    tris=15000, tris_near=22000,
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

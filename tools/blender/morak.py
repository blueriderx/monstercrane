"""모락이: 불 속성. 붉은 몸, 크게 휜 크림색 뿔, 머리 위 굴뚝 연기 솜뭉치, 배에 아치 난로창(크림 홈질) 속 불꽃.
사용법은 README.md "한 종 만드는 순서". 기존 몬스터: js/dolls.js 의 모양·색·표정 그대로(찌푸린 눈썹, 반쯤 감긴 눈, 송곳니 하나 보이는 시무룩한 입).
dolls.js 에 있고 plushlib 에 없는 덧천 윤곽(arch·flame)과 등 홈질은 이 파일에서 더한다.
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

TINT, RED, FOOT, HORN, HORN_TIP = '#cf4a2c', '#c94a2d', '#6d2b26', '#f4dfb4', '#d9a866'
SMOKE = ['#cdc8d3', '#e6e3ea', '#e6e3ea', '#eceaf0', '#eceaf0']    # 코드 #cfcad6·#f3f0f5·#ffffff: 흰색은 털에서 날아가 조금 눌렀다
FACE = dict(eyes=dict(x=0.19, y=0.13, r=0.09, iris='#ff8a1f', lid=0.3, tilt=0.45), brows=dict(y=0.27, tilt=-0.5, w=0.1, color='#5b2320', thick=0.026),
            mouth=dict(type='frown', y=-0.05, w=0.09, fang=1), cheeks=dict(x=0.33, y=0.0, r=0.055, color='#ff8b5c'))   # js/dolls.js 에서 그대로

# ── dolls.js SHAPES 의 arch·flame 윤곽(별꼴) ─────────────
def _radial(pts):
    """윤곽 점들 → 각도별 반지름 함수(중심에서 별꼴인 윤곽)."""
    P = np.array(pts); th = np.arctan2(P[:, 1], P[:, 0]) % (2 * math.pi); rho = np.hypot(P[:, 0], P[:, 1]); o = np.argsort(th)
    th, rho = th[o], rho[o]; return lambda a: np.interp(a, th, rho, period=2 * math.pi)
_A = np.linspace(0, 2 * math.pi, 360, endpoint=False)
def _flame_r(a): return 0.8 + 0.42 * np.maximum(0, np.sin(a)) ** 5 - 0.16 * np.exp(-(((a - 0.95) / 0.2) ** 2)) + 0.12 * np.exp(-(((a - 0.6) / 0.18) ** 2))
RADIAL = {'arch': _radial([(math.cos(a), max(-0.75, math.sin(a) * 1.6) if math.sin(a) < 0 else math.sin(a)) for a in _A]),
          'flame': _radial([(math.cos(a) * _flame_r(a) * 0.95, math.sin(a) * _flame_r(a)) for a in _A])}
_outline_q = L.outline_q
def outline_q(P2, ap):
    f = RADIAL.get(ap.get('shape'))
    if f is None: return _outline_q(P2, ap)
    r = np.array(ap['r'], float); D = (P2 - ap['at']) / r; ang = np.arctan2(D[:, 1], D[:, 0]) % (2 * math.pi)
    return np.hypot(D[:, 0], D[:, 1]) / f(ang), r.min(), ang
L.outline_q = outline_q

def back_stitch(tint, top=0.36, bottom=-0.52):
    """등 가운데 홈질(plush.js stitches 와 같게): 0.05 마다 길이 0.03 땀, 색 = tint × 0.45(선형)."""
    c = L.srgb(L.lin(tint) * 0.45); col = '#' + ''.join(f'{int(round(v * 255)):02x}' for v in np.clip(c, 0, 1))
    return [dict(panel=None, a=(0, y - 0.015), b=(0, y + 0.015), r1=0.0055, r2=0.0055, color=col, kind='thread', side=-1) for y in np.arange(top, bottom, -0.05)]

def face():
    D = L.Decal(cz=0.0, radius=0.44); L.dolls_face(D, FACE, skin=RED); return D

HORN_PTS = [(0.36, 0.24, 0.02, 0.16), (0.64, 0.36, 0.06, 0.13), (0.72, 0.62, 0.14, 0.09), (0.63, 0.82, 0.22, 0.03)]   # 코드 뿔 세 마디 그대로
panels = {
    'body':  dict(color=RED, prims=[('E', (0, -0.34, 0), (0.47, 0.4, 0.42)), ('E', (0, 0.12, 0), (0.5, 0.4, 0.43))]),   # 머리와 몸이 한 장
}
for sx, k in ((1, 'R'), (-1, 'L')):
    hp = [(sx * x, y, z, r) for x, y, z, r in HORN_PTS]
    panels['arm' + k] = dict(color=RED, seam=0.85, prims=[('C', (sx * 0.36, -0.22, 0.12), (sx * 0.5, -0.36, 0.28), 0.13, 0.12, 1)])
    panels['foot' + k] = dict(color=FOOT, prims=[('E', (sx * 0.25, -0.68, 0.14), (0.19, 0.13, 0.25))])
    panels['horn' + k] = dict(color=HORN, kind='satin', prims=L.tube(hp, 0, 0.667))
    panels['hornTip' + k] = dict(color=HORN_TIP, kind='satin', seam=0.7, prims=L.tube(hp, 0.667, 1))
# 굴뚝 연기: 따로 꿰맨 솜뭉치 다섯(solo)
for i, (c, r) in enumerate((((0, 0.52, -0.03), (0.2, 0.13, 0.19)), ((-0.17, 0.67, 0), (0.17, 0.15, 0.16)), ((0.16, 0.7, -0.04), (0.19, 0.17, 0.18)),
                            ((-0.02, 0.86, -0.02), (0.18, 0.16, 0.17)), ((0.17, 1.0, -0.02), (0.09, 0.09, 0.09)))):
    panels[f'smoke{i}'] = dict(color=SMOKE[i], seam=0.9, prims=[('E', c, r)])

SPEC = dict(
    id='morak',
    height=(-0.81, 1.09),              # 코드 부품 y 범위(발 아래 ~ 맨 위 연기 공)
    panels=panels,
    back_seam=['body'],
    # 배: 짙은 아치 난로창(크림 홈질) + 주황·노랑 불꽃 덧천. 등 홈질 + 상표
    appliques=[dict(panel='body', shape='arch', at=(0, -0.38), r=(0.27, 0.2), color='#48201f', stitch=HORN),
               dict(panel='body', shape='flame', at=(0, -0.4), r=(0.18, 0.155), color='#ff8a1f'),
               dict(panel='body', shape='flame', at=(0, -0.44), r=(0.09, 0.09), color='#ffe05a'),
               L.label((0.2, -0.42))] + back_stitch(TINT),
    hard=[],
    face_panels=['body'],
    face_decal=face,
    tris=15000, tris_near=22000,
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

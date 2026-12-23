"""푸실이: 풀 속성. 엎드린 아기 사자. 살구빛 분홍 몸, 도톰한 풀잎 두 겹이 흘러내린 더벅머리(앞머리는 이마 위에서 끝나고, 뒤는 목덜미에서 멈춤),
갈기 밖 둥근 귀(분홍 안쪽), 앞으로 뻗은 앞발, 말려 올라간 긴 꼬리 끝의 새싹 두 잎.
사용법은 README.md "한 종 만드는 순서". 모양·색·표정은 js/dolls.js 의 pusil 과 같다(둘을 함께 고친다).
"""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plushlib as L

BODY, MUZZLE, PAW, PINK = '#f0a58f', '#f6dcd2', '#d27a68', '#e7727f'   # 주둥이 코드 #fde3d8: 털에서 날아가 조금 눌렀다
G1, G2, G3, LIME = '#3e8a4a', '#5fae54', '#2f7a3f', '#7cc142'
FACE = dict(eyes=dict(x=0.17, y=0.08, r=0.09, iris='#e0a23c'), brows=dict(y=0.22, tilt=0.3, w=0.055, color='#4f7a3a', thick=0.02),
            nose=dict(y=-0.05, r=0.042, color='#8a4048'), mouth=dict(type='cat', y=-0.12, w=0.07), cheeks=dict(x=0.29, y=-0.06, r=0.055, color='#ec6d7d'))   # js/dolls.js 에서 그대로

def face():
    D = L.Decal(cz=0.32, radius=0.4); L.dolls_face(D, FACE, skin=BODY); return D

def leaf(c, u, half, w, th):
    """dolls.js 의 돌린 납작 타원 풀잎(가운데 c, 긴 축 방향 u, 반길이 half, 폭 w, 두께 th) → 양 끝이 가는 관. 가운데가 가장 도톰하다."""
    c, u = np.array(c, float), np.array(u, float) / np.linalg.norm(u)
    pts = [tuple(c + u * half * t) + (w * max(0.2, math.sqrt(1 - t * t)),) for t in (-0.92, -0.6, 0, 0.6, 0.92)]
    return L.tube(pts, 0, 1, n=12, flat=th / w)
def rot_dir(rx, rz):
    """ball 의 rot [rx, 0, rz] 가 긴 축 y 를 보내는 방향(three 의 XYZ 오일러)."""
    return (-math.sin(rz), math.cos(rz) * math.cos(rx), math.cos(rz) * math.sin(rx))

# 풀잎 갈기 두 겹: dolls.js 와 같은 식(바깥 11 진초록, 안쪽 6 연두)
LEAVES = []
for layer, (n, rr, zr, ln, cols) in enumerate(((11, 0.28, 0.18, 0.9, (G1, G3)), (6, 0.25, 0.24, 0.7, (G2, LIME)))):
    for i in range(n):
        a = -2.25 + 4.5 * (i + layer * 0.5) / (n - 1 + layer); up = max(math.cos(a), 0); Ln = ln * (1 + 0.15 * math.sin(i * 2.3 + layer)) * (1 - 0.25 * max(-math.cos(a), 0))
        at = lambda s, d, z: np.array((math.sin(a) * (rr + s * Ln), 0.02 + math.cos(a) * (rr + s * Ln) - d * Ln * (1 + 0.8 * up), zr - z * Ln * up))
        d = at(0.24, 0.32, 0.42) - at(0, 0, 0); h = float(np.linalg.norm(d))
        LEAVES.append((cols[i % 2], at(0.15, 0.08, 0.2), d, h * 0.58, 0.075, 0.055))
LEAVES += [(LIME, (0.07, 0.32, 0.5), rot_dir(1.89, -0.63), 0.16, 0.1, 0.055),        # 앞머리(이마 위에서 끝)
           (G2, (-0.07, 0.3, 0.5), rot_dir(1.99, -0.17), 0.13, 0.085, 0.05)]
SPROUT = [(LIME, (0.36, 0.23, -0.84), rot_dir(0.17, -0.79), 0.14, 0.075, 0.035), (G2, (0.21, 0.24, -0.85), rot_dir(0.08, 0.61), 0.13, 0.07, 0.035)]   # 코드는 털이 덮어 커 보여 조금 키웠다

TAIL = [(0, -0.36, -0.62, 0.07), (0.18, -0.26, -0.9, 0.058), (0.28, 0.14, -0.86, 0.05)]
panels = {
    'body':   dict(color=BODY, prims=[('E', (0, -0.3, -0.18), (0.42, 0.32, 0.5))]),
    'head':   dict(color=BODY, prims=[('E', (0, 0.02, 0.32), (0.4, 0.36, 0.33))]),
    'muzzle': dict(color=MUZZLE, seam=0.6, prims=[('E', (0, -0.1, 0.56), (0.21, 0.14, 0.14))]),
    'tail':   dict(color=BODY, seam=0.8, prims=L.tube(TAIL, 0, 1)),
}
for k, (c, ctr, u, half, w, th) in enumerate(LEAVES):
    panels[f'mane{k}'] = dict(color=c, seam=0.9, prims=leaf(ctr, u, half, w, th))
for k, (c, ctr, u, half, w, th) in enumerate(SPROUT):
    panels[f'sprout{k}'] = dict(color=c, seam=0.7, prims=leaf(ctr, u, half, w, th))
for sx, s in ((1, 'R'), (-1, 'L')):
    panels['ear' + s] = dict(color=BODY, seam=0.85, prims=[('E', (sx * 0.32, 0.36, 0.34), (0.12, 0.12, 0.07))])
    panels['earIn' + s] = dict(color=PINK, kind='felt', seam=0.5, prims=[('E', (sx * 0.32, 0.36, 0.39), (0.07, 0.07, 0.03))])
    panels['arm' + s] = dict(color=BODY, seam=0.85, prims=[('C', (sx * 0.22, -0.52, 0.12), (sx * 0.24, -0.6, 0.5), 0.12, 0.115, 1)])
    panels['paw' + s] = dict(color=PAW, prims=[('E', (sx * 0.24, -0.63, 0.56), (0.13, 0.09, 0.12))])
    panels['thigh' + s] = dict(color=BODY, seam=0.85, prims=[('E', (sx * 0.33, -0.48, -0.42), (0.16, 0.2, 0.24))])
    panels['foot' + s] = dict(color=PAW, prims=[('E', (sx * 0.31, -0.65, -0.28), (0.12, 0.08, 0.16))])

SPEC = dict(
    id='pusil',
    height=(-0.73, 0.48),              # from_dolls.mjs 가 잰 코드 부품 y 범위
    panels=panels,
    back_seam=[],                      # 코드 seam: false 와 같게: 엎드린 몸은 등 솔기가 꼬리 밑 엉덩이에 뭉쳐 뺐다
    appliques=[L.label((-0.16, -0.14))],
    hard=[],
    face_panels=['head', 'muzzle'],
    face_decal=face,
    tris=15500, tris_near=22500,       # build.py 한도 23000
    webp=75,
)

if __name__ == '__main__':
    L.run(SPEC)

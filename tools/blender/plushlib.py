"""봉제인형 공통 파이프라인(Blender 5.x, 창 없이). 종별 파일(예: kkongbeom.py)이 SPEC 을 만들어 run(SPEC) 을 부른다.

단계: shape(천 조각 합치기) → detail(하이폴리: 솜 부풀림·봉제선·주름·자수·딱딱한 장식) → bake(로우폴리 두 단계·UV·텍스처·GLB) → preview.
좌표는 코드 버전(js/plush.js)과 같은 값으로 적는다: 코드 (x, y 위, z 앞) = Blender (x, -z, y). 사용법은 README.md.
"""
import bpy, bmesh, math, os, sys, time, json, tempfile
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
T0 = time.time()
def log(*a): print(f'[plush {time.time() - T0:5.1f}s]', *a, flush=True)

def B(p): return Vector((p[0], -p[2], p[1]))                       # 코드 → Blender
def code(P): return np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)     # Blender → 코드 (배열)
def blender(P): return np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)  # 코드 → Blender (배열)
def lin(h):
    h = h.lstrip('#'); c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(c):
    c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)

def iris(h):
    """홍채 한 색 → 세 겹(어두운 테, 본색, 밝은 안쪽). D.eye(iris=L.iris('#3fb9e0'))."""
    c = np.array([int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)]) / 255
    return tuple('#%02x%02x%02x' % tuple((np.clip(v, 0, 1) * 255).astype(int)) for v in (c * 0.62, c, c + (1 - c) * 0.45))

KINDS = ['fur', 'thread', 'felt', 'satin']            # 천 종류(거칠기만 다르다)
ROUGH = {'fur': 1.0, 'thread': 0.72, 'felt': 1.0, 'satin': 0.5}
MATS = ['fur']                                       # GLB 재질 하나. 털을 안 심는 곳(자수·펠트·새틴)은 정점 속성 _FUR = 0, 거칠기는 텍스처

# ── 거리장(numpy, 코드 좌표) ─────────────────────────────
def frame(a, b):
    a, b = np.array(a, float), np.array(b, float); u = b - a; L = np.linalg.norm(u); u /= L
    w = np.cross(u, [0, 0, 1.0]); w = w / np.linalg.norm(w) if np.linalg.norm(w) > 1e-6 else np.array([1.0, 0, 0])
    return a, u, np.cross(w, u), w, L                              # v: 깊이(납작하게 누르는 축)

def tube(pts, t0=0.0, t1=1.0, n=20, flat=1):
    """[x, y, z, 굵기] 점들을 지나는 매끈한 관(Catmull-Rom). t0~t1 구간만 둥근 원뿔 여러 개로. 꼬리·긴 귀에."""
    P = np.array(pts, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); m = len(P) - 3
    def at(t):
        s = min(t * m, m - 1e-9); i = int(s); f = s - i; p0, p1, p2, p3 = P[i:i + 4]
        return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3)
    ts = np.linspace(t0, t1, max(2, int(n * (t1 - t0)) + 1)); Q = [at(t) for t in ts]
    return [('C', tuple(a[:3]), tuple(b[:3]), a[3], b[3], flat) for a, b in zip(Q[:-1], Q[1:])]

def rot3(e):
    """오일러 xyz(라디안, three.js 와 같은 순서) → 회전 행렬."""
    x, y, z = e; cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]); Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]); Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rx @ Ry @ Rz

def _rounded(q, half, rnd):                                         # 지역 좌표 q 에서 모서리 둥근 상자 거리
    d = np.abs(q) - (np.array(half) - rnd)
    return np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(d.max(1), 0) - rnd

def sdf(prim, P):
    """('E', 중심, 반지름) 타원체 / ('C', a, b, r1, r2, 납작함) 둥근 원뿔 /
    ('B', 중심, 반너비xyz, 둥글기, 회전) 둥근 상자 / ('Y', 중심, 반지름, 반높이, 둥글기, 회전) z축 둥근 원통(dolls.js 의 box·cyl 과 같은 값). 대략적 거리."""
    if prim[0] in ('B', 'Y'):
        q = (P - np.array(prim[1])) @ rot3(prim[-1])                # 행 벡터라 R 을 오른쪽에: R^T 로 지역 좌표
        if prim[0] == 'B': return _rounded(q, prim[2], prim[3])
        _, _, r, h, rnd, _ = prim; return _rounded(np.c_[np.hypot(q[:, 0], q[:, 1]), np.zeros(len(q)), q[:, 2]], (r, 1.0, h), rnd)
    if prim[0] == 'E':
        c, r = np.array(prim[1]), np.array(prim[2]); q = (P - c) / r
        k0 = np.linalg.norm(q, axis=1); k1 = np.linalg.norm(q / r, axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
    _, a, b, r1, r2, flat = prim
    a, u, v, w, L = frame(a, b); d = P - a
    y = d @ u; s = np.hypot(d @ w, (d @ v) / flat); t = np.clip(y / L, 0, 1)
    return np.hypot(s, y - t * L) - (r1 + (r2 - r1) * t)

def seg2(P2, a, b, r1, r2):
    a, b = np.array(a, float), np.array(b, float); ab = b - a; t = np.clip(((P2 - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)   # a == b 면 원(점까지 거리)
    return np.linalg.norm(P2 - (a + t[:, None] * ab), axis=1) - (r1 + (r2 - r1) * t)

def outline_q(P2, ap):
    """덧댄 천 윤곽(dolls.js SHAPES): q=1 이 경계, (q, 거리 배율, 각도). shape: ellipse·diamond·moss·label(상표, r 고정)."""
    shape = ap.get('shape', 'ellipse'); r = np.array(ap.get('r', (0.085, 0.055)), float); D = (P2 - ap['at']) / r
    ang = np.arctan2(D[:, 1], D[:, 0]) % (2 * math.pi)
    if shape == 'diamond': return np.abs(D).sum(1), r.min() / math.sqrt(2), ang
    if shape == 'label': return np.abs(D).max(1) / 0.85, r.min() * 0.85, ang
    q = np.hypot(D[:, 0], D[:, 1])
    if shape == 'moss': q = q / (0.86 + 0.14 * np.cos(5 * ang))
    if shape == 'star':                                            # dolls.js SHAPES.star
        t = np.abs((((ang - math.pi / 2) / (math.pi * 0.4)) % 1) - 0.5) * 2; q = q / (0.5 + 0.55 * t ** 1.3)
    return q, r.min(), ang

def spline(pts, per=12):
    """(x, y, 반폭) 점들을 지나는 캣멀롬 곡선(dolls.js ribbon 과 같은 모양)을 촘촘한 점으로."""
    P = np.array(pts, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1:i + 3]
        for t in np.linspace(0, 1, per, endpoint=False):
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return np.vstack(out + [P[-2]])

def ribbon_d(X, Y, pts):
    """점 (X, Y) 에서 ribbon(점마다 반폭)까지의 거리(<0 안쪽)와 선을 따라 간 길이."""
    Q = spline(pts); best = np.full(np.shape(X), 9.0); along = np.zeros(np.shape(X)); acc = 0.0
    for a, b in zip(Q[:-1], Q[1:]):
        ab = b[:2] - a[:2]; L = max(np.hypot(*ab), 1e-9); t = np.clip(((X - a[0]) * ab[0] + (Y - a[1]) * ab[1]) / (L * L), 0, 1)
        d = np.hypot(X - a[0] - t * ab[0], Y - a[1] - t * ab[1]) - np.maximum(a[2] + (b[2] - a[2]) * t, 0.001); m = d < best
        best = np.where(m, d, best); along = np.where(m, acc + t * L, along); acc += L
    return best, along

def patch_ribbon(shape, at, r):
    """dolls.js 의 줄무늬 덧천(bolt·swirl·wave)을 ribbon 점으로."""
    (x, y), (rx, ry) = at, r; put = lambda a, b, w: (x + a * rx, y + b * ry, w)
    if shape == 'bolt': return [put(0.5, 1, 0.012), put(-0.5, 0.05, 0.05), put(0.45, 0.12, 0.05), put(-0.4, -1, 0.004)]
    if shape == 'swirl': return [put(math.cos(t * math.pi) * (1 - t * 0.55) + t * 0.1, math.sin(t * math.pi) * (1 - t * 0.55), 0.01 + 0.075 * t ** 0.7) for t in np.linspace(0, 1, 9)]
    if shape == 'wave': return [(x + t * rx, y + (ry if i % 2 else -ry) * 0.8, 0.024 if i % 5 else 0.012) for i, t in enumerate([-1, -0.6, -0.2, 0.2, 0.6, 1])]
    raise ValueError(shape)

def back_stitch(tint):
    """dolls.js 의 등 솔기 박음질(seam 이 false 가 아닌 종): 뒷면 가운데 (0, 0.36)~(0, -0.52), 몸색 × 0.45."""
    c = '#' + ''.join(f'{int(int(tint[k:k + 2], 16) * 0.45):02x}' for k in (1, 3, 5))
    return dict(line=((0, 0.36), (0, -0.52)), color=c, side=-1, panel=None)

def label(at, side=-1):
    """뒷면 천 상표(dolls.js 의 label, 기본 (0.2, -0.42))."""
    return dict(shape='label', at=at, color='#ffffff', side=side, panel=None)

def regions(S, P, N):
    """조각 이름, 봉제선 무게, 주름 무게, 색(선형), 천 종류 번호, 부풀림용 거리(코드 디자인 좌표 P, 법선 N)."""
    keys = list(S['panels']); M = np.stack([np.min([sdf(p, P) for p in S['panels'][k]['prims']], 0) for k in keys], 1)
    order = np.argsort(M, 1); d1 = np.take_along_axis(M, order[:, :1], 1)[:, 0]; d2 = np.take_along_axis(M, order[:, 1:2], 1)[:, 0]
    gap = d2 - d1; name = np.array(keys)[order[:, 0]]
    k = np.array([S['panels'][n].get('seam', 1.0) for n in keys])
    pair = np.minimum(k[order[:, 0]], k[order[:, 1]])                # 얕게 꿰맬 조각(seam<1)이 끼면 얕게
    W = S.get('seam_width', 0.026)
    seam = np.clip(1 - gap / W, 0, 1) ** 1.5 * pair
    pucker = np.clip(1 - gap / 0.09, 0, 1) ** 2 * pair
    x, y, z = P.T
    back = np.isin(name, S.get('back_seam', [])) & (z < -0.05)      # 뒤 가운데 솔기
    seam = np.maximum(seam, back * np.clip(1 - np.abs(x) / 0.012, 0, 1) ** 1.5)
    pucker = np.maximum(pucker, back * np.clip(1 - np.abs(x) / 0.06, 0, 1) ** 2 * 0.6)
    for kname, p in S['panels'].items():                           # 발가락 사이 홈 둘(발등에서 앞코까지)
        if not p.get('toes'): continue
        c = np.array(p['prims'][0][1]); r = np.array(p['prims'][0][2]); on = (name == kname) & (y > c[1] - 0.3 * r[1]) & (z > c[2] - 0.2 * r[2])
        for dx in (-0.3 * r[0], 0.3 * r[0]): seam = np.maximum(seam, on * np.clip(1 - np.abs(x - c[0] - dx) / 0.014, 0, 1) ** 1.3)
    col = np.array([lin(S['panels'][n]['color']) for n in keys])[order[:, 0]]
    kind = np.zeros(len(P), int)
    for kname, p in S['panels'].items():                           # 조각 자체의 천 종류(기본 fur). felt·satin 은 털 없음
        if p.get('kind', 'fur') != 'fur': kind[name == kname] = KINDS.index(p['kind'])
    for ap in S.get('appliques', []):                              # 덧댄 천(부피 없음). side 1 앞면 / -1 뒷면. panel None 이면 모든 조각
        on = (N[:, 2] * ap.get('side', 1) > 0.15) & ((name == ap['panel']) if ap.get('panel') else True) & (P[:, 1] > ap.get('above', -9))   # above: 발에 가린 아랫부분 자르기
        if 'line' in ap:                                           # 박음질 한 줄(dolls.js 등 솔기): 0.05 마다 0.03 땀
            (a0, b0) = np.array(ap['line'], float); ab = b0 - a0; t = np.clip(((P[:, :2] - a0) @ ab) / (ab @ ab), 0, 1)
            d = np.linalg.norm(P[:, :2] - (a0 + t[:, None] * ab), axis=1); st = on & (d < ap.get('w', 0.0055)) & ((t * np.linalg.norm(ab)) % 0.05 < 0.03)
            col[st] = lin(ap['color']); kind[st] = KINDS.index('thread'); continue
        if 'a' in ap: d = seg2(P[:, :2], ap['a'], ap['b'], ap['r1'], ap['r2']); q = None
        elif ap.get('shape') in ('bolt', 'swirl', 'wave'): d = ribbon_d(P[:, 0], P[:, 1], patch_ribbon(ap['shape'], ap['at'], ap['r']))[0]; q = None
        else: q, scale, ang = outline_q(P[:, :2], ap); d = (q - 1) * scale
        inside = on & (d < 0); col[inside] = lin(ap['color']); kind[inside] = KINDS.index(ap.get('kind', 'felt'))
        seam = np.maximum(seam, on * np.clip(1 - np.abs(d) / 0.008, 0, 1) * 0.8)
        if q is not None and ap.get('stitch'):                     # 둘레 홈질: 0.87 배 안쪽, 0.05 마다 0.03 땀(dolls.js 와 같다)
            al = ang * np.mean(ap['r']) * 0.87
            st = on & (np.abs(q - 0.87) * scale < 0.0055) & (al % 0.05 < 0.03); col[st] = lin(ap['stitch']); kind[st] = KINDS.index('thread')
        if ap.get('shape') == 'label':                             # 상표: 흰 천 + 가운데 짙은 실 한 줄
            ln = on & (np.abs(P[:, 0] - ap['at'][0]) < 0.045) & (np.abs(P[:, 1] - ap['at'][1]) < 0.015); col[ln] = lin('#3a1b4d'); kind[ln] = KINDS.index('thread')
    return name, seam, pucker, col, kind, gap + (1 - pair) * 0.07         # 얕은 봉제선은 덜 오므라든다

# ── 얼굴 자수: 머리 곡면을 감싸는 투영 ────────────────────
class Decal:
    """머리를 세로축으로 감싼 (u, v) 평면의 그림. u = 반지름 × 각도(정면에서 x 와 거의 같음), v = y.
    옆에서 봐도 눈이 머리를 따라 돌아간다. 색(선형)·덮임·높이·자수 여부. 공단수는 나란한 실 결, 박음질은 땀마다 끊김."""
    def __init__(self, cz=0.07, radius=0.4, x0=-0.6, y0=-0.3, size=1.2, n=1200):
        self.cz, self.radius = cz, radius
        self.x0, self.y0, self.size, self.n, self.px = x0, y0, size, n, size / n
        self.X, self.Y = np.meshgrid(x0 + (np.arange(n) + 0.5) * self.px, y0 + (np.arange(n) + 0.5) * self.px)
        self.col = np.ones((n, n, 3)); self.cov = np.zeros((n, n)); self.h = np.zeros((n, n)); self.thread = np.zeros((n, n))
    def uv(self, P):
        """코드 좌표 → 그림 좌표(u, v)."""
        return np.stack([self.radius * np.arctan2(P[:, 0], P[:, 2] - self.cz), P[:, 1]], 1)
    def facing(self, P, N):
        """그림이 붙는 머리 앞쪽 반구(법선이 바깥을 향하고 정면에서 100° 안)."""
        a = np.arctan2(P[:, 0], P[:, 2] - self.cz); out = N[:, 0] * np.sin(a) + N[:, 2] * np.cos(a)
        return (np.abs(a) < 1.75) & (out > 0.05)
    # 거리 도형
    def ell(self, cx, cy, rx, ry, rot=0.0):
        c, s = math.cos(rot), math.sin(rot); X, Y = self.X - cx, self.Y - cy
        return (np.hypot((X * c + Y * s) / rx, (-X * s + Y * c) / ry) - 1) * min(rx, ry)
    def path(self, pts, w):
        """굵기 w(한 값 또는 점마다) 선까지의 거리와 선을 따라 간 길이."""
        pts = np.array(pts, float); ws = np.broadcast_to(np.array(w, float), (len(pts),))
        best = np.full(self.X.shape, 9.0); along = np.zeros(self.X.shape); acc = 0
        for (a, b), wa, wb in zip(zip(pts[:-1], pts[1:]), ws[:-1], ws[1:]):
            ab = b - a; L = np.linalg.norm(ab); t = np.clip(((self.X - a[0]) * ab[0] + (self.Y - a[1]) * ab[1]) / (L * L), 0, 1)
            d = np.hypot(self.X - a[0] - t * ab[0], self.Y - a[1] - t * ab[1]) - (wa + (wb - wa) * t); m = d < best
            best = np.where(m, d, best); along = np.where(m, acc + t * L, along); acc += L
        return best, along
    def put(self, d, hexcol, angle=0.0, period=0.0042, emb=True, lift=1.0, along=None):
        """d<0 인 곳을 칠한다. emb=True 자수(털 없음, 도톰), False 무늬 천(털 있음, 아래 자수를 지운다)."""
        cov = np.clip(0.5 - d / self.px, 0, 1); c = lin(hexcol)[None, None] * np.ones((self.n, self.n, 1))
        if emb:
            ridge = 0.5 + 0.5 * np.cos(2 * math.pi * (self.X * math.cos(angle) + self.Y * math.sin(angle)) / period)
            if along is not None: ridge = np.abs(np.sin(math.pi * along / 0.011)) ** 0.6
            edge = np.clip(-d / 0.0035, 0, 1) ** 0.7
            self.h[:] = self.h * (1 - cov) + lift * (0.45 + 0.35 * ridge) * edge * cov
            self.thread[:] = np.maximum(self.thread, cov); c = c * (0.86 + 0.2 * ridge[..., None])
        else:
            self.h[:] *= 1 - cov; self.thread[:] *= 1 - cov
        self.col[:] = self.col * (1 - cov[..., None]) + c * cov[..., None]; self.cov[:] = np.maximum(self.cov, cov)
    # 얼굴 부품: 종마다 성격(눈꺼풀·눈썹·입)을 바꾼다
    def eye(self, cx, cy, w=0.112, h=0.126, tilt=0.0, sx=1, ink='#1c2040', iris=('#2a78bf', '#4aaee3', '#7fd4f2'),
            pupil='#141629', shine='#fbfcff', lash=1, lid=0.0, lid_angle=0.0, skin=None, lid_ink=None):
        """큰 자수 눈. lid: 위 눈꺼풀이 덮는 비율(0~0.6, 졸린·새침), lid_angle: 눈꺼풀 선 기울기(라디안, +면 바깥 끝이 내려감).
        skin: 눈꺼풀 천 색(얼굴 색). lash: 바깥 끝 속눈썹 가닥 수(0~2)."""
        self.put(self.ell(cx, cy, w, h, tilt), ink, angle=0.2 * sx)
        for k in range(lash):
            s, al = self.path([(cx + sx * w * 0.9, cy + h * (0.4 - 0.25 * k)), (cx + sx * (w * 0.9 + 0.028), cy + h * (0.58 - 0.3 * k))], [0.0048, 0.0022])
            self.put(s, ink, angle=1.2 * sx)
        n = len(iris)
        for i, hx in enumerate(iris):                               # 홍채: 아래로 밝게
            r = 1 - 0.45 * i / max(1, n - 1)
            self.put(self.ell(cx, cy - 0.013 - 0.034 * (1 - r), w * 0.82 * (0.72 + 0.28 * r), h * 0.825 * r, tilt), hx, angle=1.45 + 0.1 * sx, lift=1.05)
        self.put(self.ell(cx, cy - 0.013, w * 0.5, h * 0.56, tilt), pupil, angle=1.5, lift=1.1)
        self.put(self.ell(cx + sx * w * 0.28, cy + h * 0.27, w * 0.26, h * 0.2), shine, angle=0.4, lift=1.25)
        self.put(self.ell(cx - sx * w * 0.3, cy - h * 0.44, w * 0.11, h * 0.09), shine, angle=0.4, lift=1.2)
        if lid > 0:                                                 # 눈꺼풀: 얼굴 천이 위를 덮고, 경계는 굵은 선
            a = lid_angle * sx; nx, ny = math.sin(a), math.cos(a)   # 선의 법선(위쪽)
            y0 = cy + h * (1 - 2 * lid); line = (self.X - cx) * nx + (self.Y - y0) * ny
            outer = self.ell(cx, cy, w + 0.008, h + 0.008, tilt)
            self.put(np.maximum(-line, outer), skin or '#ffffff', emb=False)
            self.put(np.maximum(np.abs(line) - 0.007, outer - 0.002), lid_ink or ink, angle=1.5)
    def brow(self, cx, cy, w=0.07, angle=0.0, arch=0.012, thick=0.006, color='#1c2040', sx=1):
        """눈썹: 가늘어지는 활 모양 실. angle +면 안쪽이 내려감(화남), −면 올라감(걱정)."""
        c, s = math.cos(angle * sx), math.sin(angle * sx)
        pts = [(cx + sx * (t * w / 2) * c - 0, cy - sx * (t * w / 2) * s + arch * (1 - t * t)) for t in np.linspace(-1, 1, 7)]
        d, _ = self.path(pts, [thick * (0.5 + 0.5 * (1 - abs(t))) for t in np.linspace(-1, 1, 7)])
        self.put(d, color, angle=angle + 1.4)
    def nose(self, cx, cy, w=0.044, h=0.03, color='#5561a8'):
        """둥근 역삼각형 코."""
        vee = (0.75 * np.abs(self.X - cx) - (self.Y - (cy - h * 1.07))) / 1.25
        self.put(np.maximum(self.ell(cx, cy, w, h), vee) - 0.003, color, lift=1.1)
    def mouth(self, kind='cat', cx=0.0, cy=0.034, w=0.024, color='#353a6c', inside='#a8445e', tongue='#f08aa0', fang=0, thick=0.0042):
        """입: cat(ω), smile(호), flat(일자), pout(작은 o), open(벌린 입, 혀). 박음질. fang: 송곳니 수."""
        if kind == 'cat':
            for s in (1, -1):
                arc = [(cx + s * w * (1 - math.cos(t)), cy - 0.02 - 0.016 * math.sin(t)) for t in np.linspace(0, math.pi, 9)]
                d, al = self.path([(cx, cy), (cx, cy - 0.018)] + arc, thick); self.put(d, color, along=al, lift=0.9)
        elif kind in ('smile', 'flat'):
            bend = 0.02 if kind == 'smile' else 0.0
            pts = [(cx + t * w * 1.6, cy - 0.03 - bend * (1 - t * t)) for t in np.linspace(-1, 1, 11)]
            d, al = self.path(pts, thick); self.put(d, color, along=al, lift=0.9)
        elif kind == 'pout':
            self.put(np.abs(self.ell(cx, cy - 0.035, w * 0.5, w * 0.45)) - thick * 0.9, color, angle=1.5, lift=0.9)
        elif kind == 'open':
            m = np.maximum(self.ell(cx, cy - 0.03, w * 1.5, 0.03), self.Y - (cy - 0.026))
            self.put(m, inside, angle=0.0); self.put(np.maximum(m, self.ell(cx, cy - 0.058, w * 0.9, 0.02)), tongue, angle=0.3)
            self.put(np.abs(m) - thick * 0.8, color, angle=1.5, lift=0.9)
        for k in range(fang):
            s = 1 if k == 0 else -1
            tip = (cx + s * w * 0.9, cy - 0.052); d, _ = self.path([(tip[0] - 0.006, cy - 0.028), tip, (tip[0] + 0.006, cy - 0.028)], 0.003)
            self.put(d, '#fbfcff', angle=1.5, lift=1.1)
    def grown(self, r):
        """자수 자리를 r 만큼 넓힌 것: 그 안은 털을 심지 않는다(자수 둘레 털이 눌린 자리, 털끝이 자수 색을 묻히지 않게)."""
        g = self.thread > 0.5
        for _ in range(max(1, int(r / self.px))):
            g = g | np.roll(g, 1, 0) | np.roll(g, -1, 0) | np.roll(g, 1, 1) | np.roll(g, -1, 1)
        return g.astype(float)
    def sample(self, P, field):
        Q = self.uv(P)
        i = np.clip(((Q[:, 0] - self.x0) / self.px).astype(int), 0, self.n - 1); j = np.clip(((Q[:, 1] - self.y0) / self.px).astype(int), 0, self.n - 1)
        return field[j, i]

INK = '#2a1530'                                                      # dolls.js 의 INK

def dolls_face(D, f, skin='#ffffff'):
    """js/dolls.js 의 face 값을 그대로 자수로 옮긴다(plush.js addFace 와 같은 크기·자리). 기존 종의 표정을 바꾸지 않을 때 쓴다.
    skin: 눈꺼풀을 덮을 얼굴 천 색. 지원: eyes(보통·wide·closed·wink·star·glow·lid·lash), brows, cheeks, nose, nostrils, mouth 의 모든 type."""
    def rib(pts, color, lift=1.0, angle=1.5):
        d, al = ribbon_d(D.X, D.Y, pts); D.put(d, color, angle=angle, lift=lift)
    def radial(cx, cy, R):                                          # 별꼴 윤곽 R(각) 까지의 대략 거리
        X, Y = D.X - cx, D.Y - cy; a = np.arctan2(Y, X); r = R(a); return (np.hypot(X, Y) - r) * 0.9
    ell = lambda x, y, rx, ry: D.ell(x, y, rx, ry)
    e, br, ck, ns, nt, m = (f.get(k) for k in ('eyes', 'brows', 'cheeks', 'nose', 'nostrils', 'mouth'))
    for sx in (1, -1):
        if ck: D.put(ell(sx * ck['x'], ck['y'], ck['r'] * 1.15, ck['r'] * 0.8), ck['color'], emb=False)
        if e:
            if e.get('tall'): raise ValueError('tall 눈은 아직 옮기지 않았다')
            x, y, r = e['x'] * sx, e['y'], e['r']; w, h = r * 0.88, r * 1.08
            if e.get('closed') or (e.get('wink') and sx > 0):
                up = -1 if e.get('closed') else 1
                rib([(x + t * r * 0.95, y + up * ((1 - t * t) * 0.62 - 0.2) * r, 0.007 if t * t == 1 else 0.02) for t in (-1, -0.55, 0, 0.55, 1)], INK, lift=1.2)
            else:
                D.put(ell(x, y, w * 1.2 + 0.0035, h * 1.17 + 0.0035), '#9aa6b4', angle=0.2 * sx)   # 흰 천 둘레 옅은 한 땀(흰 얼굴에서도 눈이 보이게)
                D.put(ell(x, y, w * 1.2, h * 1.17), '#1b1a4d' if e.get('glow') else '#ffffff', angle=1.4, lift=0.9)
                if e.get('wide'):
                    D.put(ell(x, y, w * 0.72, h * 0.72), e['iris'], angle=1.45, lift=1.05)
                    D.put(ell(x, y, w * 0.46, h * 0.46), INK, angle=1.5, lift=1.1)
                    D.put(ell(x - w * 0.18, y + h * 0.24, w * 0.2, h * 0.2), '#ffffff', angle=0.4, lift=1.25)
                else:
                    D.put(ell(x, y, w, h), e['iris'] if e.get('glow') else INK, angle=1.45, lift=1.0)
                    if not e.get('glow'): D.put(ell(x, y - h * 0.24, w * 0.78, h * 0.66), e['iris'], angle=1.45, lift=1.05)
                    D.put(ell(x, y, w * (0.34 if e.get('glow') else 0.5), h * (0.7 if e.get('glow') else 0.56)), INK, angle=1.5, lift=1.1)
                    if e.get('star'):
                        def star(a):
                            t = np.abs((((a - math.pi / 2) / (math.pi * 0.4)) % 1) - 0.5) * 2; return (0.5 + 0.55 * t ** 1.3) * w * 0.5
                        D.put(radial(x, y + h * 0.05, star), '#fff3b0', angle=0.4, lift=1.2)
                    D.put(ell(x - w * 0.34, y + h * 0.42, w * 0.27, h * 0.25), '#ffffff', angle=0.4, lift=1.25)
                    D.put(ell(x + w * 0.36, y - h * 0.4, w * 0.13, h * 0.13), '#ffffff', angle=0.4, lift=1.25)
                if e.get('lid'):
                    W, H, slope = w * 1.3, h * 1.28, e.get('tilt', 0) * -sx
                    line = D.Y - (y + h * (1 - 2 * e['lid']) - slope * (D.X - x)); outer = ell(x, y, W, H)
                    D.put(np.maximum(-line, outer), e.get('lidColor', skin), emb=False)
                    D.put(np.maximum(np.abs(line) - 0.0065, outer - 0.002), INK, angle=1.5, lift=1.3)
            if e.get('lash'):
                for k in (0, 1): rib([(x + sx * w * 1.1, y + h * (0.25 - k * 0.35), 0.012), (x + sx * w * 1.5, y + h * (0.5 - k * 0.45), 0.008), (x + sx * w * 1.8, y + h * (0.85 - k * 0.5), 0.003)], INK)
        if br:
            rib([(sx * (e['x'] + t * br['w']), br['y'] - t * br['tilt'] * br['w'] + (1 - t * t) * 0.012, br['thick'] * (0.55 if t else 1)) for t in (-1, 0, 1)], br['color'], angle=1.4)
        if nt: D.put(ell(sx * nt['x'], nt['y'], nt['r'], nt['r'] * 1.3), nt['color'], lift=1.1)
    if ns:
        tall = ns.get('tall', 1)
        D.put(radial(0, ns['y'], lambda a: np.hypot(np.cos(a) * ns['r'] * 1.25 * (1 - 0.22 * np.maximum(0, -np.sin(a))), np.sin(a) * ns['r'] * 0.85 * tall)), ns['color'], lift=1.1)
    if m: dolls_mouth(D, m, rib)

def dolls_mouth(D, m, rib):
    t, y, w, c = m['type'], m['y'], m['w'], m.get('color', INK)
    MOUTH, TONGUE, TEETH = '#6b1f3a', '#ff858c', '#ffffff'
    line = lambda pts, th=0.0125: rib([(a * w, y + b * w, th * 0.55 if i in (0, len(pts) - 1) else th) for i, (a, b) in enumerate(pts)], c, lift=0.9)
    def half(rx, top, bottom, cy=0.0):                              # 위·아래 반지름이 다른 타원(단위: w)
        X, Y = D.X / w, (D.Y - y) / w - cy; ry = np.where(Y > 0, top, bottom); return (np.hypot(X / rx, Y / ry) - 1) * min(rx, top, bottom) * w
    ellw = lambda a, b, rx, ry: D.ell(a * w, y + b * w, rx * w, ry * w)
    def blob(d, col, lift, rim=False):
        D.put(d, col, angle=0.0 if col == MOUTH else 0.3, lift=lift)
        if rim: D.put(np.abs(d) - 0.0032, '#3a1b2e', angle=1.5, lift=lift + 0.05)
    if t in ('smile', 'smirk', 'cat', 'frown', 'wide'):
        line({'smile': [(-1, 0.4), (-0.5, 0), (0, -0.14), (0.5, 0), (1, 0.4)], 'smirk': [(-0.8, 0), (-0.3, -0.12), (0.3, 0), (1, 0.55)],
              'cat': [(-1.1, 0.3), (-0.85, -0.2), (-0.45, -0.3), (0, 0.25), (0.45, -0.3), (0.85, -0.2), (1.1, 0.3)],
              'frown': [(-1, -0.35), (-0.5, 0.05), (0, 0.18), (0.5, 0.05), (1, -0.35)],
              'wide': [(-1.1, 0.26), (-0.85, 0.05), (-0.4, -0.04), (0, -0.06), (0.4, -0.04), (0.85, 0.05), (1.1, 0.26)]}[t])
        if t == 'frown' and m.get('fang'): D.put(D.ell(0.5 * w, y - 0.12 * w, 0.14 * w, 0.2 * w), TEETH, lift=1.0)
    elif t == 'oh':
        o = ellw(0, 0, 0.95, 1.2); blob(o, MOUTH, 0.8, True); blob(np.maximum(o, ellw(0, -0.45, 0.6, 0.5)), TONGUE, 0.85)
    elif t == 'yawn':
        o = ellw(0, 0, 1.15, 0.72); blob(o, MOUTH, 0.8, True); blob(np.maximum(o, ellw(0, -0.3, 0.75, 0.34)), TONGUE, 0.85)
        for s_ in (-1, 1): blob(np.maximum(o, ellw(s_ * 0.55, 0.42, 0.2, 0.2)), TEETH, 0.9)
    elif t == 'open':
        o = half(1, 0.14, 0.85); blob(o, MOUTH, 0.8, True); blob(np.maximum(o, ellw(0, -0.48, 0.5, 0.26)), TONGUE, 0.85)
    elif t == 'grin':
        o = half(1, 0.12, 0.72); blob(o, MOUTH, 0.8, True); blob(np.maximum(o, half(0.8, 0.09, 0.2, -0.02)), TEETH, 0.9)
    elif t == 'shout':
        o = half(1, 0.22, 0.95); blob(o, MOUTH, 0.8, True); blob(np.maximum(o, half(0.78, 0.13, 0.16, 0.02)), TEETH, 0.9)
        blob(np.maximum(o, ellw(0, -0.58, 0.52, 0.27)), TONGUE, 0.85)
    elif t == 'corners':
        for s_ in (-1, 1): rib([(s_ * a * w, y + b * w, k) for a, b, k in ((1, -0.1, 0.007), (1.25, 0.02, 0.0135), (1.45, 0.3, 0.006))], c, lift=0.9)
    else: raise ValueError(t)
    if m.get('fang') and t != 'frown':
        for s_ in (-1, 1):
            ox, oy = s_ * (0.62 if t == 'cat' else 0.55), -(0.22 if t == 'cat' else 0)
            D.put(D.ell((ox) * w, y + (oy - 0.15) * w, 0.13 * w, 0.24 * w), TEETH, lift=1.0)

# ── Blender 도우미 ──────────────────────────────────────
def link(obj): bpy.context.scene.collection.objects.link(obj); return obj
def mesh_obj(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    return link(bpy.data.objects.new(name, me))
def select_only(*objs):
    for o in bpy.context.scene.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
def verts_np(obj):
    a = np.empty(len(obj.data.vertices) * 3); obj.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def set_verts(obj, P): obj.data.vertices.foreach_set('co', np.asarray(P, float).ravel()); obj.data.update()
def normals_np(obj):
    a = np.empty(len(obj.data.vertices) * 3); obj.data.vertices.foreach_get('normal', a); return a.reshape(-1, 3)
def edges_np(obj):
    E = np.empty(len(obj.data.edges) * 2, int); obj.data.edges.foreach_get('vertices', E); return E.reshape(-1, 2)
def apply(obj, kind, **kw):
    select_only(obj); m = obj.modifiers.new('m', kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)
def vgroup(obj, name, w):
    g = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
    for i, x in enumerate(w):
        if x > 1e-3: g.add([i], float(min(1, x)), 'REPLACE')
def group_np(obj, name):
    gi = obj.vertex_groups[name].index; w = np.zeros(len(obj.data.vertices))
    for v in obj.data.vertices:
        for g in v.groups:
            if g.group == gi: w[v.index] = g.weight
    return w
def set_attr(obj, name, data, kind='FLOAT'):
    me = obj.data
    if me.attributes.get(name): me.attributes.remove(me.attributes[name])
    if kind == 'COLOR': me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.asarray(data, float).ravel())
    elif kind == 'FLOAT_VECTOR': me.attributes.new(name, kind, 'POINT').data.foreach_set('vector', np.asarray(data, float).ravel())
    else: me.attributes.new(name, kind, 'POINT').data.foreach_set('value', np.asarray(data))
def rgba(col): return np.c_[col, np.ones(len(col))]
def smooth_field(E, f, n=2):
    """메시 이웃 평균 n 번(조각 경계 색 얼룩 등을 고르게)."""
    for _ in range(n):
        acc = np.zeros_like(f); cnt = np.zeros(len(f))
        np.add.at(acc, E[:, 0], f[E[:, 1]]); np.add.at(acc, E[:, 1], f[E[:, 0]]); np.add.at(cnt, E.ravel(), 1)
        f = (f + acc) / (1 + cnt).reshape((-1,) + (1,) * (f.ndim - 1))
    return f

def save(S):
    """마지막 저장 이후 누가 .blend 를 고쳤으면 덮어쓰지 않고 새 이름으로. .blend1 백업은 남기지 않는다."""
    bpy.context.preferences.filepaths.save_version = 0
    path = S['blend']
    stamp = os.path.join(os.path.dirname(path), '.' + os.path.basename(path).replace('.blend', '.stamp'))
    sig = lambda: f'{os.path.getmtime(path):.3f} {os.path.getsize(path)}'
    target = path
    if os.path.exists(path) and (not os.path.exists(stamp) or open(stamp).read().strip() != sig()):
        target = path.replace('.blend', time.strftime('_%Y%m%d_%H%M%S.blend')); log(os.path.basename(path), '이(가) 마지막 저장 뒤 바뀌어 덮어쓰지 않음')
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=True)
    if target == path: open(stamp, 'w').write(sig())
    log('saved', os.path.relpath(target, ROOT) if target.startswith(ROOT) else os.path.basename(target))

def open_blend(S): bpy.ops.wm.open_mainfile(filepath=S['blend'])

# ── 1. shape: 천 조각 합치기 ─────────────────────────────
def prim_mesh(prim, name):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=1)
    V = np.array([v.co[:] for v in bm.verts]); F = [[v.index for v in f.verts] for f in bm.faces]; bm.free()
    if prim[0] == 'E': P = np.array(prim[1]) + V * np.array(prim[2])
    elif prim[0] == 'B':                                            # 구를 상자 겉면으로 펴고 둥글기만큼 부풀린다
        half, rnd = np.array(prim[2], float), prim[3]; Vc = V / np.abs(V).max(1)[:, None]
        P = np.array(prim[1]) + (Vc * (half - rnd) + V * rnd) @ rot3(prim[4]).T
    elif prim[0] == 'Y':
        _, c, r, h, rnd, e = prim; rho = np.hypot(V[:, 0], V[:, 1]); s_ = np.maximum(rho, np.abs(V[:, 2])); dirn = V[:, :2] / np.maximum(rho, 1e-9)[:, None]
        rad = (rho / s_) * (r - rnd) + rho * rnd; z = (V[:, 2] / s_) * (h - rnd) + V[:, 2] * rnd
        P = np.array(c) + np.c_[dirn * rad[:, None], z] @ rot3(e).T
    else:
        _, a, b, r1, r2, flat = prim; a, u, v, w, L = frame(a, b)
        top = V[:, 2] >= 0; loc = V * np.where(top, r2, r1)[:, None]; loc[:, 2] += np.where(top, L, 0)
        P = a + loc[:, :1] * w + (loc[:, 1:2] * flat) * v + loc[:, 2:3] * u
    if prim[0] in ('B', 'Y'):                                       # 거리장 표면으로 당겨 붙인다(봉제선 판정과 겉모양이 맞게)
        for _ in range(6):
            g = np.stack([(sdf(prim, P + e) - sdf(prim, P - e)) / 2e-4 for e in np.eye(3) * 1e-4], 1)
            P = P - sdf(prim, P)[:, None] * g / np.maximum((g * g).sum(1), 1e-9)[:, None]
    return mesh_obj(name, blender(P), F)

def stage_shape(S):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = [prim_mesh(p, f'{k}{i}') for k, pan in S['panels'].items() for i, p in enumerate(pan['prims'])]
    select_only(*parts); bpy.ops.object.join(); doll = bpy.context.active_object; doll.name = 'shell_raw'
    apply(doll, 'REMESH', mode='VOXEL', voxel_size=S.get('voxel', 0.013), adaptivity=0)
    log('union', len(doll.data.vertices), 'verts')
    P = code(verts_np(doll)); N = code(normals_np(doll))
    name, seam, pucker, col, _, _ = regions(S, P, N)
    vgroup(doll, 'seam', seam); vgroup(doll, 'pucker', pucker); set_attr(doll, 'Col', rgba(col), 'COLOR')
    c = S.get('cloth', {})
    if c.get('frames', 0) > 1:
        # 실험용(기본 꺼짐): cloth 압력으로 솜 넣기. 오목한 곳에 잔구김이 남아 쓰지 않는다(README)
        vgroup(doll, 'pin', np.array([S['panels'][n].get('pin', 0) for n in name]))
        bpy.context.scene.gravity = (0, 0, 0); cl = doll.modifiers.new('stuff', 'CLOTH'); s = cl.settings
        s.quality = 5; s.mass = 0.3; s.air_damping = 2
        s.tension_stiffness = s.compression_stiffness = 15; s.shear_stiffness = 10; s.bending_stiffness = c.get('bend', 1.0)
        s.use_pressure = True; s.uniform_pressure_force = c.get('pressure', 5); s.pressure_factor = 1
        s.vertex_group_shrink = 'seam'; s.shrink_min = 0; s.shrink_max = c.get('shrink', 0.12)
        s.vertex_group_mass = 'pin'; s.pin_stiffness = 2; s.effector_weights.gravity = 0
        cl.collision_settings.use_collision = False; cl.collision_settings.use_self_collision = False
        cl.point_cache.frame_start, cl.point_cache.frame_end = 1, c['frames']
        for f in range(1, c['frames'] + 1): bpy.context.scene.frame_set(f)
        select_only(doll); bpy.ops.object.modifier_apply(modifier='stuff')
    save(S)

# ── 2. detail: 하이폴리 ─────────────────────────────────
def to_image(name, arr, data=False):
    """numpy RGBA → .blend 에 포함되는 이미지(EXR 로 써서 pack)."""
    H, W = arr.shape[:2]; old = bpy.data.images.get(name)
    if old: bpy.data.images.remove(old)
    img = bpy.data.images.new(name, W, H, alpha=True, float_buffer=True)
    px = np.ones((H, W, 4), np.float32); px[..., :arr.shape[2]] = arr; img.pixels.foreach_set(px.ravel())
    img.filepath_raw = os.path.join(bpy.app.tempdir, name + '.exr'); img.file_format = 'OPEN_EXR'; img.save(); img.pack()
    img.colorspace_settings.is_data = data; return img

def node(nt, kind, **kw):
    n = nt.nodes.new(kind)
    for k, v in kw.items(): setattr(n, k, v)
    return n

def high_material(D):
    """하이폴리 재질: 조각 색(Col) 위에 자수 그림(정점 속성 duv 로 감싼 투영), 자수 높이는 범프.
    굽기용 발광 노드 'bake_aux' = (봉제선, 거칠기, 0)."""
    col = fill_missed(D.col, D.cov > 0.02, 8)                       # 그림 밖 바탕(흰색)이 경계에서 번지지 않게 가장자리 색을 바깥으로 민다
    dc = to_image('decal_color', np.dstack([col, D.cov])); da = to_image('decal_aux', np.dstack([D.h, D.thread, np.zeros_like(D.h)]), True)
    m = bpy.data.materials.get('plush_high') or bpy.data.materials.new('plush_high'); nt = m.node_tree; L = nt.links.new
    for n in list(nt.nodes):
        if n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL'): nt.nodes.remove(n)
    bsdf = nt.nodes['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 0.85
    duv = node(nt, 'ShaderNodeAttribute', attribute_name='duv')
    ti = node(nt, 'ShaderNodeTexImage', image=dc, extension='CLIP', interpolation='Cubic'); ta = node(nt, 'ShaderNodeTexImage', image=da, extension='CLIP', interpolation='Cubic')
    L(duv.outputs['Vector'], ti.inputs[0]); L(duv.outputs['Vector'], ta.inputs[0])
    face = node(nt, 'ShaderNodeAttribute', attribute_name='face'); ca = node(nt, 'ShaderNodeAttribute', attribute_name='Col')
    k = node(nt, 'ShaderNodeMath', operation='MULTIPLY'); L(ti.outputs['Alpha'], k.inputs[0]); L(face.outputs['Fac'], k.inputs[1])
    mix = node(nt, 'ShaderNodeMix', data_type='RGBA'); L(k.outputs[0], mix.inputs['Factor']); L(ca.outputs['Color'], mix.inputs[6]); L(ti.outputs['Color'], mix.inputs[7])
    L(mix.outputs[2], bsdf.inputs['Base Color'])
    sp = node(nt, 'ShaderNodeSeparateColor'); L(ta.outputs['Color'], sp.inputs[0])
    hh = node(nt, 'ShaderNodeMath', operation='MULTIPLY'); L(sp.outputs[0], hh.inputs[0]); L(face.outputs['Fac'], hh.inputs[1])
    bump = node(nt, 'ShaderNodeBump'); bump.inputs['Strength'].default_value = 1.0; bump.inputs['Distance'].default_value = 0.0035
    L(hh.outputs[0], bump.inputs['Height']); L(bump.outputs[0], bsdf.inputs['Normal'])
    sw = node(nt, 'ShaderNodeAttribute', attribute_name='seamw'); rg = node(nt, 'ShaderNodeAttribute', attribute_name='rough')
    cc = node(nt, 'ShaderNodeCombineColor'); L(sw.outputs['Fac'], cc.inputs[0]); L(rg.outputs['Fac'], cc.inputs[1])
    cc.inputs[2].default_value = 1.0                                # B = 1: 광선이 하이폴리에 맞았다(굽기에서 빗나간 텍셀 찾기)
    em = node(nt, 'ShaderNodeEmission', name='bake_aux'); L(cc.outputs[0], em.inputs['Color'])
    return m

# 딱딱한 장식 모양: 지역 좌표(x 가로, y 깊이, z 길이 방향)의 (정점, 면, crease 줄 모서리 판정)
def _rings(rings, sides, twist=0.0, bend=0.0, flat=1.0):
    """고리들을 이은 기둥. rings = [(z, 반지름)], bend: 끝으로 갈수록 x 쪽으로 휨(뿔)."""
    V = []
    for z, r in rings:
        for j in range(sides):
            a = j / sides * 2 * math.pi + twist; V.append((math.cos(a) * r + bend * z * z, math.sin(a) * r * flat, z))
    F = [[q * sides + j, q * sides + (j + 1) % sides, (q + 1) * sides + (j + 1) % sides, (q + 1) * sides + j] for q in range(len(rings) - 1) for j in range(sides)]
    top = len(V); V.append((bend * rings[-1][0] ** 2, 0, rings[-1][0] + 0.01)); bot = len(V); V.append((0, 0, rings[0][0] - 0.01))
    last = (len(rings) - 1) * sides
    for j in range(sides): F += [[last + j, last + (j + 1) % sides, top], [(j + 1) % sides, j, bot]]
    return V, F

def hard_shape(kind, L, r, twist=0.0, bend=0.0, sides=6, points=5, inner=0.45, span=0.75):
    """kind: crystal(육각 결정) / horn(굽은 뿔) / leaf(잎) / star(별) / ring(고리) / moon(초승달) / pebble(돌) / candy(별사탕 돌기).
    L: 길이(별·고리·초승달은 바깥 반지름), r: 굵기(별·고리·초승달은 두께의 반). 반환 (정점, 면, 각진 모서리 함수)."""
    if kind == 'crystal':
        V, F = _rings([(-0.05 * L, 0.85 * r), (0, r), (0.62 * L, r), (0.86 * L, 0.62 * r), (L, 0.22 * r)], sides, twist)
        crease = lambda p, q: 0.8 if (q - p == sides and sides <= p < 3 * sides) else 0.7 if (p // sides == 2 == q // sides) else 0
        return V, F, crease
    if kind == 'horn':
        rings = [(-0.06 * L, r)] + [(t * L, r * (1 - t) ** 0.9 + 0.08 * r) for t in np.linspace(0, 1, 9)]
        V, F = _rings(rings, 10, twist, bend / max(L, 1e-6)); return V, F, lambda p, q: 0
    if kind == 'leaf':
        rings = [(t * L, r * math.sin(math.pi * min(1, max(0.04, t))) ** 0.8 + 0.01) for t in np.linspace(0, 1, 10)]
        V, F = _rings(rings, 12, 0, bend / max(L, 1e-6), flat=0.28); return V, F, lambda p, q: 0
    if kind == 'star':
        ring = [((L if j % 2 == 0 else L * inner) * math.sin(j * math.pi / points + twist), (L if j % 2 == 0 else L * inner) * math.cos(j * math.pi / points + twist)) for j in range(2 * points)]
        n = len(ring); V = [(x, -r, y) for x, y in ring] + [(x * 0.92, 0, y * 0.92) for x, y in ring] + [(x, r, y) for x, y in ring]
        V = [(x, y, z) for x, y, z in V]; F = [[k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j] for k in range(2) for j in range(n)]
        c0 = len(V); V += [(0, -r * 1.2, 0), (0, r * 1.2, 0)]
        for j in range(n): F += [[(j + 1) % n, j, c0], [2 * n + j, 2 * n + (j + 1) % n, c0 + 1]]
        V = [(x, z, y) for x, y, z in V]                             # 별 면이 dir 를 보게(길이 축 = 두께)
        return V, F, lambda p, q: 0.6 if (p < n and q < n) or (2 * n <= p < 3 * n and 2 * n <= q < 3 * n) else 0
    if kind in ('ring', 'moon'):
        seg, tub = 28, 10; a0, a1 = ((0, 2 * math.pi) if kind == 'ring' else (-math.pi * span, math.pi * span)); closed = kind == 'ring'
        V = []
        cnt = seg if closed else seg + 1
        for i in range(cnt):
            a = a0 + (a1 - a0) * i / seg; t = i / seg
            rr = r if closed else r * (0.25 + 0.75 * math.sin(math.pi * t) ** 0.7)
            for j in range(tub):
                b = j / tub * 2 * math.pi; R = L + rr * math.cos(b); V.append((R * math.cos(a), R * math.sin(a), rr * math.sin(b)))
        F = [[i * tub + j, i * tub + (j + 1) % tub, ((i + 1) % cnt) * tub + (j + 1) % tub, ((i + 1) % cnt) * tub + j] for i in range(cnt if closed else cnt - 1) for j in range(tub)]
        if not closed:
            for end, flip in ((0, True), (cnt - 1, False)):
                c = len(V); ca = a0 if end == 0 else a1; V.append((L * math.cos(ca), L * math.sin(ca), 0))
                for j in range(tub):
                    f = [end * tub + j, end * tub + (j + 1) % tub, c]; F.append(f[::-1] if flip else f)
        return V, F, lambda p, q: 0
    if kind == 'pebble':                                           # 조금 찌그러진 납작한 돌(털 없는 펠트). L = 길이 방향 지름, inner = 세로/가로 비
        h = L / 2 * 1.04; zs = [h * math.sin(i / 8 * math.pi - math.pi / 2) for i in range(1, 8)]
        rings = [(z, r * 1.06 * math.sqrt(max(0.0, 1 - (z / h) ** 2)) * (1 + 0.05 * math.sin(3 * z / h + twist))) for z in zs]
        V, F = _rings(rings, 12, twist, 0.0, inner); return V, F, lambda p, q: 0
    if kind == 'candy':                                            # 별사탕 돌기: 곧은 원뿔 + 둥근 끝. L = 뿌리에서 끝까지, inner = 끝/뿌리 굵기 비
        rt = r * inner; top = L - rt
        rings = [(-0.08 * L, r)] + [(t * top, r + (rt - r) * t) for t in np.linspace(0, 1, 6)] + [(top + rt * math.sin(a), rt * math.cos(a)) for a in np.linspace(0.3, 1.45, 4)]
        V, F = _rings(rings, 12, twist, 0.0); return V, F, lambda p, q: 0
    raise ValueError(f'모르는 장식 모양 {kind}')

def pebble(c, r, color, deep=None, tilt=(0, 0, -1), twist=0.0, kind='felt'):
    """hard 항목 하나: 코드 버전 타원체(c, r=(x, y, z))와 같은 자리·크기의 돌. 충돌체가 그 타원체다. tilt = 납작한 축(지름 2·r[2]) 방향."""
    return dict(shape='pebble', kind=kind, color=color, deep=deep or color, at=(c, tilt, 2 * r[2], r[0], twist), inner=r[1] / r[0])

def hard_part(S, i, h, level, tag):
    """딱딱한 장식(털 없음, 새틴). h = dict(shape, at=(뿌리/중심, 방향, 길이, 굵기, 비틀기), color, deep, bend 등)."""
    root, dirn, length, r, twist = h['at']; kind = h.get('shape', 'crystal')
    a = np.array(root, float); u = np.array(dirn, float); u /= np.linalg.norm(u)
    w = np.cross(u, [0.0, 0, 1]); w = w / np.linalg.norm(w) if np.linalg.norm(w) > 1e-6 else np.array([1.0, 0, 0]); v = np.cross(u, w)
    V, F, crease = hard_shape(kind, length, r, twist, h.get('bend', 0.0), h.get('sides', 6), h.get('points', 5), h.get('inner', 0.45), h.get('span', 0.75))
    V = np.array(V); P = a + V[:, :1] * w + V[:, 1:2] * v + V[:, 2:3] * u
    o = mesh_obj(f'{tag}{i}', blender(P), F)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()   # 별(축 바꿈)·초승달 등은 감김이 뒤집혀 AO 가 안쪽을 보고 검게 구워졌다
    cr = o.data.attributes.new('crease_edge', 'FLOAT', 'EDGE')
    for e in o.data.edges: p, q = sorted(e.vertices); cr.data[e.index].value = crease(p, q)
    if level: apply(o, 'SUBSURF', levels=level, render_levels=level)   # 0 이면 나누지 않는다(적용할 것이 없어 Blender 가 거부한다)
    Q = code(verts_np(o)); t = np.clip(((Q - a) @ u) / max(length, 1e-6), 0, 1)[:, None] if kind in ('crystal', 'horn', 'leaf', 'candy') else np.full((len(Q), 1), 0.6)
    set_attr(o, 'Col', rgba(lin(h.get('deep', h['color'])) * (1 - t) * 0.55 + lin(h['color']) * (0.45 + 0.55 * t)), 'COLOR')
    set_attr(o, 'face', np.zeros(len(Q))); set_attr(o, 'duv', np.zeros((len(Q), 3)), 'FLOAT_VECTOR')
    set_attr(o, 'seamw', np.zeros(len(Q))); set_attr(o, 'rough', np.full(len(Q), ROUGH[h.get('kind', 'satin')]))
    for p in o.data.polygons: p.use_smooth = True
    return o

def stage_detail(S):
    open_blend(S)
    for o in list(bpy.data.objects):
        if o.name != 'shell_raw': bpy.data.objects.remove(o)
    raw = bpy.data.objects['shell_raw']; shell = link(raw.copy()); shell.data = raw.data.copy(); shell.name = 'shell'   # 다시 돌려도 같은 결과
    shell.hide_render = False; raw.hide_set(True); raw.hide_render = True
    apply(shell, 'SMOOTH', factor=0.6, iterations=S.get('smooth', 10))          # voxel 계단만 걷어 낸다
    # 한 조각 안의 도형이 만나 생긴 골(볼과 머리 등)은 메운다: 같은 천 한 장이라 골이 없어야 한다
    Pd = code(verts_np(shell)); inner = np.zeros(len(Pd))
    for pan in S['panels'].values():
        if len(pan['prims']) < 2 or pan['prims'][0][0] == 'C' and all(p[0] == 'C' for p in pan['prims']): continue   # 관은 원래 매끈하다
        M = np.sort(np.stack([sdf(p, Pd) for p in pan['prims']], 1), 1)
        inner = np.maximum(inner, (np.abs(M[:, 0]) < 0.03) * np.clip(1 - (M[:, 1] - M[:, 0]) / 0.06, 0, 1))
    vgroup(shell, 'crease', smooth_field(edges_np(shell), inner, 3))
    apply(shell, 'SMOOTH', factor=0.8, iterations=S.get('crease_fill', 25), vertex_group='crease')
    P = code(verts_np(shell)); lo, hi_ = S['height']; s = (hi_ - lo) / (P[:, 1].max() - P[:, 1].min()); off = lo - P[:, 1].min() * s
    P = P * s; P[:, 1] += off; set_verts(shell, blender(P)); shell['scale'], shell['off'] = s, off
    log('normalized scale', round(s, 3))
    for p in shell.data.polygons: p.use_smooth = True
    hi = shell.copy(); hi.data = shell.data.copy(); hi.name = 'high'; link(hi)
    apply(hi, 'SUBSURF', levels=1)
    P = code(verts_np(hi)); N = code(normals_np(hi)); Pd = (P - [0, off, 0]) / s
    name, seam, pucker, col, kind, gap = regions(S, Pd, N)
    # 솜 부풀림(봉제선에서 멀수록) − 실에 눌린 좁은 골 + 골 옆 잔주름 + 넓은 솜 뭉침
    rng = np.random.default_rng(3); dirs = rng.normal(size=(6, 3)); dirs /= np.linalg.norm(dirs, axis=1)[:, None]
    wav = sum(np.sin(P @ d * f + ph) for d, f, ph in zip(dirs, rng.uniform(80, 150, 6), rng.uniform(0, 6, 6))) / 6
    lump = sum(np.sin(P @ d * f + ph) for d, f, ph in zip(dirs, rng.uniform(9, 16, 6), rng.uniform(0, 6, 6))) / 6
    pillow = S.get('pillow', 0.014) * np.clip(gap / 0.07, 0, 1) ** 0.5
    disp = pillow - S.get('groove', 0.011) * seam ** 1.2 + 0.0024 * pucker * (1 - seam) * np.abs(wav) ** 0.7 + S.get('lumps', 0.0025) * lump
    P = P + N * disp[:, None]; set_verts(hi, blender(P))
    D = S['face_decal']()
    face = (np.isin(name, S['face_panels']) & D.facing(Pd, N)).astype(float)
    kind = np.where((face > 0) & (D.sample(Pd, D.thread) > 0.5), KINDS.index('thread'), kind)
    E = edges_np(hi); col = smooth_field(E, col, 2)                  # 조각 경계의 색 얼룩을 고르게
    Q = D.uv(Pd); duv = np.c_[(Q[:, 0] - D.x0) / D.size, (Q[:, 1] - D.y0) / D.size, np.zeros(len(Q))]
    set_attr(hi, 'Col', rgba(col), 'COLOR'); set_attr(hi, 'face', face); set_attr(hi, 'duv', duv, 'FLOAT_VECTOR')
    set_attr(hi, 'seamw', smooth_field(E, seam, 1)); set_attr(hi, 'rough', np.array([ROUGH[KINDS[k]] for k in kind]))
    m = high_material(D); hi.data.materials.append(m)
    log('high', len(hi.data.vertices), 'verts')
    for i, h in enumerate(S.get('hard', [])):
        h = dict(h, at=(np.array(h['at'][0]) * s + [0, off, 0], h['at'][1], h['at'][2] * s, h['at'][3] * s, h['at'][4]))
        hard_part(S, i, h, 3, 'hard_hi').data.materials.append(m); hard_part(S, i, h, h.get('lo_level', 1), 'hard_lo')   # lo_level 0: 장식이 많은 종(삼각형 예산)
    save(S)

# ── 3. bake: 로우폴리 두 단계 → 텍스처 → GLB ─────────────
def islands(bm, uvl):
    """UV 섬(같은 UV를 공유하는 면 묶음)."""
    parent = list(range(len(bm.faces)))
    def find(i):
        while parent[i] != i: parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for e in bm.edges:
        if len(e.link_faces) != 2: continue
        f1, f2 = e.link_faces
        def uvs(f): return {l.vert.index: l[uvl].uv.copy() for l in f.loops}
        a, b = uvs(f1), uvs(f2)
        if all((a[v.index] - b[v.index]).length < 1e-5 for v in e.verts): parent[find(f1.index)] = find(f2.index)
    groups = {}
    for f in bm.faces: groups.setdefault(find(f.index), []).append(f)
    return list(groups.values())

def fill_missed(img, hit, rounds=24):
    """빗나간 텍셀을 맞은 이웃의 평균으로 채운다(바깥쪽으로 한 칸씩)."""
    img = img.copy(); ok = hit.copy()
    for _ in range(rounds):
        if ok.all(): break
        acc = np.zeros_like(img); n = np.zeros(ok.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            m = np.roll(ok, (dy, dx), (0, 1)); acc += np.roll(img, (dy, dx), (0, 1)) * m[..., None]; n += m
        grow = ~ok & (n > 0); img[grow] = acc[grow] / n[grow][:, None]; ok |= grow
    return img

def bake_image(name, size, data):
    old = bpy.data.images.get(name)
    if old: bpy.data.images.remove(old)
    img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True); img.colorspace_settings.is_data = data; return img

def curvature(obj):
    """정점마다 굽은 정도(이웃 법선이 꺾인 각 ÷ 모서리 길이). 윤곽이 각져 보일 곳에 삼각형을 더 준다."""
    P = verts_np(obj); N = normals_np(obj); E = edges_np(obj)
    k = np.arccos(np.clip(np.sum(N[E[:, 0]] * N[E[:, 1]], 1), -1, 1)) / np.maximum(np.linalg.norm(P[E[:, 0]] - P[E[:, 1]], axis=1), 1e-6)
    c = np.zeros(len(P)); np.maximum.at(c, E[:, 0], k); np.maximum.at(c, E[:, 1], k)
    return smooth_field(E, c, 3)

def build_low(S, name, tris, shell, high, hard_lo, classify):
    """shell 을 tris 예산으로 줄이고(굽은 곳·얼굴은 덜), 재질 경계를 잘게 나눈 뒤 하이폴리에 붙이고 장식과 합친다."""
    low = shell.copy(); low.data = shell.data.copy(); low.name = low.data.name = name; link(low); low.hide_render = False
    low.vertex_groups.clear()
    for n in [a.name for a in low.data.attributes if not a.name.startswith('.') and a.name != 'position']:
        try: low.data.attributes.remove(low.data.attributes[n])
        except Exception: pass
    Pd = (code(verts_np(low)) - [0, shell['off'], 0]) / shell['scale']
    keep = np.clip((Pd[:, 2] - 0.2) / 0.15, 0, 1) * (Pd[:, 1] > -0.15)
    c = curvature(low); c = np.clip(c / np.percentile(c, 90), 0, 1)
    vgroup(low, 'decim', 1 - S.get('curve_keep', 0.75) * np.maximum(c, 0.8 * keep))   # 무게가 낮을수록 덜 줄어든다
    budget = tris - sum(len(o.data.polygons) * 2 for o in hard_lo); share = S.get('decimate_share', 0.8); base = low.data.copy()
    for attempt in range(3):                                        # 경계를 잘게 나눈 뒤 예산을 넘으면 더 줄여 다시(털 없는 조각이 많은 종)
        if attempt: old = low.data; low.data = base.copy(); bpy.data.meshes.remove(old)
        apply(low, 'DECIMATE', decimate_type='COLLAPSE', ratio=min(1.0, budget * share / (len(low.data.polygons) * 2)), vertex_group='decim', vertex_group_factor=1, use_collapse_triangulate=True)
        for _ in range(2):                                          # 털/털 없음 경계를 지나는 삼각형만 잘게
            bm = bmesh.new(); bm.from_mesh(low.data); bm.verts.ensure_lookup_table()
            cls = classify(code(np.array([v.co[:] for v in bm.verts])), code(np.array([v.normal[:] for v in bm.verts]))) > 0
            edges = [e for e in bm.edges if cls[e.verts[0].index] != cls[e.verts[1].index]]
            edges = list({e for e2 in edges for f in e2.link_faces for e in f.edges})
            bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1, use_grid_fill=False); bmesh.ops.triangulate(bm, faces=bm.faces)
            bm.to_mesh(low.data); bm.free()
        got = len(low.data.polygons)
        if got <= budget * 1.01: break
        share *= budget / got * 0.98; log('over budget', got, '>', budget, '→ share', round(share, 3))
    bpy.data.meshes.remove(base)
    apply(low, 'SHRINKWRAP', target=high, wrap_method='NEAREST_SURFACEPOINT')
    for p in low.data.polygons: p.use_smooth = True
    tag = bpy.data.materials.get('tag_hard') or bpy.data.materials.new('tag_hard')   # join 뒤 장식 면을 찾는 표시
    low.data.materials.clear(); low.data.materials.append(bpy.data.materials.get('tag_soft') or bpy.data.materials.new('tag_soft'))
    parts = [link(o.copy()) for o in hard_lo]                       # 원본은 남겨 bake 를 다시 돌릴 수 있게
    for o in parts: o.data = o.data.copy(); o.data.materials.clear(); o.data.materials.append(tag); o.hide_render = False
    select_only(low, *parts); bpy.ops.object.join(); low = bpy.context.active_object; low.name = name
    bm = bmesh.new(); bm.from_mesh(low.data); bm.faces.ensure_lookup_table()
    C = code(np.array([f.calc_center_median()[:] for f in bm.faces])); Nf = code(np.array([f.normal[:] for f in bm.faces])); bm.free()
    fm = (classify(C, Nf) > 0).astype(int); ti = low.data.materials.find('tag_hard')
    for i, p in enumerate(low.data.polygons):
        if p.material_index == ti: fm[i] = 1
    hard = np.zeros(len(low.data.vertices), bool)
    for p in low.data.polygons:
        if p.material_index == ti: hard[list(p.vertices)] = True
    for n in [a.name for a in low.data.attributes if a.name in ('face', 'Col', 'crease_edge', 'duv', 'seamw', 'rough')]: low.data.attributes.remove(low.data.attributes[n])
    # 털 길이 _FUR(0~1): 봉제선·발가락 홈에서 짧다(게임이 읽으면 골이 털에 묻히지 않는다)
    Pv = code(verts_np(low)); Pdv = (Pv - [0, shell['off'], 0]) / shell['scale']
    seam = regions(S, Pdv, code(normals_np(low)))[1]
    for i, p in enumerate(low.data.polygons):
        if fm[i]: hard[list(p.vertices)] = True                    # 털 없는 면에 닿는 정점은 0: 게임이 이 면들의 털 껍질을 버린다
    set_attr(low, '_FUR', np.where(hard, 0.0, 1 - S.get('seam_fur', 0.7) * np.clip(seam, 0, 1)))
    return low, fm

def bake_textures(S, low, high, hard_hi, size, tag, out_size=None):
    """하이폴리(+장식) → 로우폴리: 색(AO·봉제선 그늘 곱함), 노멀, ORM(거칠기)."""
    sc = bpy.context.scene
    select_only(low); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(S.get('uv_angle', 72)), island_margin=0.01)   # 섬이 적을수록 털끝에 이웃 섬 색이 덜 묻는다
    bm = bmesh.from_edit_mesh(low.data); uvl = bm.loops.layers.uv.active; bm.faces.ensure_lookup_table()
    for isl in islands(bm, uvl):                                    # 얼굴 섬은 크게(자수 해상도)
        c = np.mean([code(np.array([f.calc_center_median()[:]]))[0] for f in isl], 0)
        if c[2] > 0.1 and c[1] > -0.12 and abs(c[0]) < 0.45:
            loops = [l for f in isl for l in f.loops]; mid = sum((l[uvl].uv for l in loops), Vector((0, 0))) / len(loops)
            for l in loops: l[uvl].uv = mid + (l[uvl].uv - mid) * S.get('face_texel', 2.2)
    bmesh.update_edit_mesh(low.data)
    bpy.ops.uv.pack_islands(rotate=True, margin=0.012); bpy.ops.object.mode_set(mode='OBJECT')   # 섬 사이 12px: 굽기 여백(6px)이 겹치지 않게
    sc.render.engine = 'CYCLES'; gpu(sc)
    tmp = bpy.data.materials.new('bake_tmp'); tnode = tmp.node_tree.nodes.new('ShaderNodeTexImage')
    low.data.materials.clear(); low.data.materials.append(tmp)
    for p in low.data.polygons: p.material_index = 0
    sc.render.bake.use_selected_to_active = True; sc.render.bake.cage_extrusion = 0.03; sc.render.bake.max_ray_distance = 0.1; sc.render.bake.margin = 6
    hm = bpy.data.materials['plush_high']; out_node = hm.node_tree.nodes['Material Output']; bsdf = hm.node_tree.nodes['Principled BSDF']; aux = hm.node_tree.nodes['bake_aux']
    aux.inputs['Color'].links[0].from_node.inputs[2].default_value = 1.0   # 예전 .blend 에도 '맞음' 표시(B)를 켠다
    out = {}
    keep = [low, high] + hard_hi; hidden = [o for o in sc.objects if o not in keep and not o.hide_render]
    for o in hidden: o.hide_render = True                           # shell·다른 단계 로우폴리가 하이폴리 골을 덮어 AO 가 톱니처럼 까맣게 빠지던 원인
    for k in ('visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow'):
        setattr(low, k, False)                                      # 굽는 대상 자신도 광선을 막지 않게
    for key, kind, samples, data in (('normal', 'NORMAL', 4, True), ('color', 'DIFFUSE', 4, False), ('ao', 'AO', 64, True), ('aux', 'EMIT', 1, True)):
        img = bake_image(f'bake_{key}{tag}', size, data); tnode.image = img; tmp.node_tree.nodes.active = tnode; sc.cycles.samples = samples
        hm.node_tree.links.new((aux if key == 'aux' else bsdf).outputs[0], out_node.inputs['Surface'])
        select_only(low); [o.select_set(True) for o in [high] + hard_hi]; bpy.context.view_layer.objects.active = low
        bpy.ops.object.bake(type=kind, **(dict(pass_filter={'COLOR'}) if kind == 'DIFFUSE' else {}))
        out[key] = np.array(img.pixels[:], np.float32).reshape(size, size, 4)
        if os.environ.get('PLUSH_DEBUG'): img.filepath_raw = os.path.join(os.environ['PLUSH_DEBUG'], f'{key}{tag}.png'); img.file_format = 'PNG'; img.save()   # 원본 굽기 결과 점검용
        bpy.data.images.remove(img); log('baked', key + tag)
    # 광선이 골 건너편 조각에 맞은 곳 찾기: 맞은 점(하이폴리 위치)과 굽는 점(로우폴리 위치)이 멀면 '못 닿음'으로 본다
    def pos_emit(nt):
        g = node(nt, 'ShaderNodeNewGeometry'); add = node(nt, 'ShaderNodeVectorMath', operation='ADD'); add.inputs[1].default_value = (8, 8, 8)
        em = node(nt, 'ShaderNodeEmission'); nt.links.new(g.outputs['Position'], add.inputs[0]); nt.links.new(add.outputs[0], em.inputs['Color']); return em
    hem = pos_emit(hm.node_tree); hm.node_tree.links.new(hem.outputs[0], out_node.inputs['Surface'])
    tout = tmp.node_tree.nodes['Material Output']; tem = pos_emit(tmp.node_tree)
    for key, s2a in (('hitpos', True), ('lowpos', False)):
        img = bake_image(f'bake_{key}{tag}', size, True); tnode.image = img; tmp.node_tree.nodes.active = tnode; sc.cycles.samples = 1
        sc.render.bake.use_selected_to_active = s2a
        if not s2a: tmp.node_tree.links.new(tem.outputs[0], tout.inputs['Surface'])
        select_only(low)
        if s2a: [o.select_set(True) for o in [high] + hard_hi]
        bpy.context.view_layer.objects.active = low; bpy.ops.object.bake(type='EMIT')
        out[key] = np.array(img.pixels[:], np.float32).reshape(size, size, 4); bpy.data.images.remove(img)
    sc.render.bake.use_selected_to_active = True
    for n in [x for x in hm.node_tree.nodes if x.type in ('NEW_GEOMETRY', 'VECT_MATH') or (x.type == 'EMISSION' and x.name != 'bake_aux')]: hm.node_tree.nodes.remove(n)
    far_hit = np.linalg.norm(out.pop('hitpos')[..., :3] - out.pop('lowpos')[..., :3], axis=2) > S.get('hit_dist', 0.025)   # Blender 단위. 보통은 0.01 안
    hm.node_tree.links.new(bsdf.outputs[0], out_node.inputs['Surface'])
    for o in hidden: o.hide_render = False
    for k in ('visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow'): setattr(low, k, True)
    hit = (out['aux'][..., 2] > 0.5) & ~far_hit                    # 귀 뿌리처럼 로우폴리가 하이폴리에서 멀어진 곳은 광선이 빗나가 검게 남는다
    log('missed texels', int((~hit & (out['aux'][..., 3] > 0)).sum()), 'of which far hits', int(far_hit.sum()))
    for k in out: out[k] = fill_missed(out[k], hit)
    f = S.get('ao_floor', 0.42); ao = out['ao'][..., :1]
    for _ in range(2):                                             # 좁은 골의 AO 가 털끝에서 회색 긁힘처럼 보여 살짝 퍼뜨린다(섬 여백 6px 안)
        ao = (ao + np.roll(ao, 1, 0) + np.roll(ao, -1, 0) + np.roll(ao, 1, 1) + np.roll(ao, -1, 1)) / 5
    alb = out['color'][..., :3] * (f + (1 - f) * ao) * (1 - S.get('seam_dark', 0.22) * np.clip(out['aux'][..., :1], 0, 1))
    orm = np.dstack([np.ones((size, size)), np.clip(out['aux'][..., 1], 0.3, 1), np.zeros((size, size))])
    bpy.data.materials.remove(tmp)
    o = out_size or size                                          # 1024 로 굽고 줄인다(기계 안은 512 면 충분)
    return save_png('albedo' + tag, srgb(alb), size, False, o), save_png('normal' + tag, out['normal'][..., :3], size, True, o), save_png('orm' + tag, orm, size, True, o)

def stage_bake(S):
    open_blend(S)
    shell, high = bpy.data.objects['shell'], bpy.data.objects['high']
    hard_hi = [o for o in bpy.data.objects if o.name.startswith('hard_hi')]; hard_lo = [o for o in bpy.data.objects if o.name.startswith('hard_lo')]
    for o in hard_hi + [high]: o.hide_render = False
    D = S['face_decal'](); bare = D.grown(S.get('bare_ring', 0.012))
    def classify(Pc, Nc):                                          # 0 털, 1 털 없음
        Pd = (Pc - [0, shell['off'], 0]) / shell['scale']; name, _, _, _, kind, _ = regions(S, Pd, Nc)
        face = np.isin(name, S['face_panels']) & D.facing(Pd, Nc)
        return ((face & (D.sample(Pd, bare) > 0.5)) | (kind > 0)).astype(int)
    lods = (('', S.get('tris', 15000)), ('_near', S.get('tris_near', 22000)))
    if os.environ.get('PLUSH_LOD'): lods = [l for l in lods if (l[0].lstrip('_') or 'far') == os.environ['PLUSH_LOD'].lstrip('_')]   # 실험: far 또는 near 만
    for suffix, tris in lods:
        name = S['id'] + suffix
        for o in list(bpy.data.objects):
            if o.name in (name, S['id'] + '_far'): bpy.data.objects.remove(o)
        for me in list(bpy.data.meshes):
            if not me.users: bpy.data.meshes.remove(me)
        low, fm = build_low(S, name, tris, shell, high, hard_lo, classify)
        log('low', name, len(low.data.polygons), 'tris')
        tc, tn, to = bake_textures(S, low, high, hard_hi, S.get('tex', 1024), suffix, S.get('tex_near', 1024) if suffix else S.get('tex_far', 512))
        low.data.materials.clear(); low.data.materials.append(export_material('fur' + suffix, 'fur', tc, tn, to))
        for p in low.data.polygons: p.material_index = 0
        far = bpy.data.objects.get(S['id']) if suffix else None
        if far: far.name = S['id'] + '_far'                         # GLB 노드 이름은 둘 다 <id>
        low.name = S['id']; export(S, low, S['glb'].replace('.glb', suffix + '.glb')); low.name = name
        if far: far.name = S['id']
    save(S)

def gpu(sc):
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices()
        for d in pr.devices: d.use = True
        sc.cycles.device = 'GPU'
        sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ.get('PLUSH_THREADS', 4))   # 다른 작업과 함께 돌 때 CPU 를 다 쓰지 않게
    except Exception as e: log('cpu', e)

def save_png(name, rgb, size, data, out=None):
    old = bpy.data.images.get('tex_' + name)
    if old: bpy.data.images.remove(old)
    img = bpy.data.images.new('tex_' + name, size, size, alpha=False); img.colorspace_settings.is_data = data
    px = np.ones((size, size, 4), np.float32); px[..., :3] = rgb; img.pixels.foreach_set(px.ravel())
    if out and out != size: img.scale(out, out)
    img.filepath_raw = os.path.join(bpy.app.tempdir, name + '.png'); img.file_format = 'PNG'; img.save(); img.pack(); return img

def export_material(blend_name, gltf_name, tc, tn, to):
    """GLB 재질: 이름이 곧 천 종류(fur/bare). 색·노멀·ORM(G 거칠기) 텍스처를 모두 같이 쓴다."""
    m = bpy.data.materials.get(blend_name) or bpy.data.materials.new(blend_name); nt = m.node_tree; L = nt.links.new
    for n in list(nt.nodes):
        if n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL'): nt.nodes.remove(n)
    bsdf = nt.nodes['Principled BSDF']; bsdf.inputs['Metallic'].default_value = 0
    a = node(nt, 'ShaderNodeTexImage', image=tc); b = node(nt, 'ShaderNodeTexImage', image=tn); nm = node(nt, 'ShaderNodeNormalMap')
    o = node(nt, 'ShaderNodeTexImage', image=to); sp = node(nt, 'ShaderNodeSeparateColor')
    L(a.outputs['Color'], bsdf.inputs['Base Color']); L(b.outputs['Color'], nm.inputs['Color']); L(nm.outputs[0], bsdf.inputs['Normal'])
    L(o.outputs['Color'], sp.inputs[0]); L(sp.outputs['Green'], bsdf.inputs['Roughness']); L(sp.outputs['Blue'], bsdf.inputs['Metallic'])
    m['gltf_name'] = gltf_name; m.use_backface_culling = True        # glTF doubleSided=false: 뒷면을 그리지 않는다
    return m

LIMIT_KB = {'': 400, '_near': 700}                                 # build.py check 와 같은 한도(1000 바이트 단위로 맞춰 ls 로 봐도 넘지 않게)

def export(S, low, path):
    """GLB 를 쓰고, 한도를 넘으면 WebP 품질을 8씩 낮춰(최저 50) 다시 쓴다. 기하가 커서 넘으면 tris 를 줄여야 한다."""
    limit = LIMIT_KB['_near' if path.endswith('_near.glb') else ''] * 1000 - 4000; q = S.get('webp', 86); shrink = 0
    while True:
        export_once(S, low, path, q)
        if os.path.getsize(path) <= limit: break
        if q > 58: q = max(58, q - 8); log('over size → webp', q); continue
        if shrink == 3: log('still over size: lower tris'); break
        shrink += 1; q = S.get('webp', 86) - 8                     # 품질만으로 안 되면 텍스처를 7/8 로 줄이고 다시
        for n in low.data.materials[0].node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image: n.image.scale(int(n.image.size[0] * 7 / 8), int(n.image.size[1] * 7 / 8))
        log('over size → textures', low.data.materials[0].node_tree.nodes[0].name, 'x7/8, webp', q)

def export_once(S, low, path, quality):
    os.makedirs(os.path.dirname(path), exist_ok=True); select_only(low)
    names = {m: m.name for m in low.data.materials}
    for m in low.data.materials: m.name = '__tmp_' + m.name       # glTF 재질 이름을 fur/bare 로(LOD 마다 같은 이름)
    for m in low.data.materials:
        clash = bpy.data.materials.get(m['gltf_name'])
        if clash and clash != m: clash.name = clash.name + '_keep'
        m.name = m['gltf_name']
    try:
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=quality,
                                  export_texcoords=True, export_normals=True, export_tangents=False, export_attributes=True, export_vertex_color='NONE',
                                  export_yup=True, export_apply=True, export_animations=False, export_extras=False)
    finally:
        for m, n in names.items(): m.name = n
        for m in bpy.data.materials:
            if m.name.endswith('_keep'): m.name = m.name[:-5]
    quantize(path)
    log('glb', os.path.relpath(path, ROOT) if path.startswith(ROOT) else os.path.basename(path), os.path.getsize(path) // 1024, 'KB')

def quantize(path):
    """KHR_mesh_quantization(디코더 없이 three 가 바로 읽음): 위치 int16(중심·크기는 노드 translation·scale), 노멀 int8, UV uint16, _FUR uint8.
    게임 models.js 의 partsOf 는 applyMatrix4 전에 위치를 Float32 로 푼다(정규화 int16 은 ±1 밖이 잘리므로)."""
    import struct
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bin0 = 20 + n + 8; blob = b[bin0:]
    acc, views = j['accessors'], j['bufferViews']
    def read(a):
        v = views[a['bufferView']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        return np.frombuffer(blob, np.float32, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], k)
    new = {}                                                       # 바꿀 bufferView → (바이트, stride)
    for prim in j['meshes'][0]['primitives']:
        a = acc[prim['attributes']['POSITION']]
        if a['componentType'] == 5126:                              # 위치: 가운데로 옮겨 ±1 로 줄인 int16, 되돌리기는 노드에
            x = read(a).astype(np.float64); c = (x.max(0) + x.min(0)) / 2; h = float(np.abs(x - c).max())
            q = np.round((x - c) / h * 32767).astype(np.int16)
            new[a['bufferView']] = (np.concatenate([q, np.zeros((len(q), 1), np.int16)], 1).tobytes(), 8)
            a.update(componentType=5122, normalized=True, byteOffset=0, min=q.min(0).tolist(), max=q.max(0).tolist())
            for nd in j['nodes']:
                if nd.get('mesh') == 0:
                    assert not any(k in nd for k in ('matrix', 'rotation', 'scale', 'translation')), '노드 변환이 이미 있다'
                    nd['translation'] = c.tolist(); nd['scale'] = [h] * 3
        for name, ct, dt, scale in (('NORMAL', 5120, np.int8, 127), ('TEXCOORD_0', 5123, np.uint16, 65535), ('_FUR', 5121, np.uint8, 255)):
            if name not in prim['attributes']: continue
            a = acc[prim['attributes'][name]]
            if a['componentType'] != 5126: continue
            x = read(a); q = np.round(np.clip(x, -1 if dt == np.int8 else 0, 1) * scale).astype(dt)
            w = q.shape[1] * q.itemsize; pad = (-w) % 4
            if pad: q = np.concatenate([q.view(np.uint8).reshape(len(q), w), np.zeros((len(q), pad), np.uint8)], 1)
            new[a['bufferView']] = (q.tobytes(), w + pad if pad else None)
            a.update(componentType=ct, normalized=True, byteOffset=0); a.pop('min', None); a.pop('max', None)
    out = bytearray()
    for i, v in enumerate(views):
        data, stride = new.get(i, (blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']], v.get('byteStride')))
        out += b'\0' * ((-len(out)) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(data); out += data
        if stride: v['byteStride'] = stride
    out += b'\0' * ((-len(out)) % 4); j['buffers'][0]['byteLength'] = len(out)
    for k in ('extensionsUsed', 'extensionsRequired'): j[k] = sorted(set(j.get(k, [])) | {'KHR_mesh_quantization'})
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out))

# ── 미리보기 ─────────────────────────────────────────────
def stage_preview(S, which='high', out=None):
    open_blend(S); sc = bpy.context.scene; out = out or os.path.join(tempfile.gettempdir(), 'plush', S['id'], 'preview')   # 종별로 나뉜다
    keep = {'high': ('high', 'hard_hi'), 'low': (S['id'],), 'near': (S['id'] + '_near',), 'shell': ('shell_raw',)}.get(which, (which,))
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True; gpu(sc)
    sc.render.resolution_x = sc.render.resolution_y = 520; sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w'); sc.world = w
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.36, 0.55, 0.52, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    sun = link(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))); sun.data.energy = 3.2; sun.data.angle = 0.3
    sun.rotation_euler = (math.radians(50), 0, math.radians(-25))
    cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))); sc.camera = cam; cam.data.type = 'ORTHO'
    for o in sc.objects:
        if o.type == 'MESH':
            o.hide_render = not (o.name in keep or (which == 'high' and o.name.startswith('hard_hi')))
            if not o.data.materials and o.data.color_attributes.get('Col'):
                m = bpy.data.materials.new('clay'); ca = node(m.node_tree, 'ShaderNodeVertexColor', layer_name='Col')
                m.node_tree.links.new(ca.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs['Base Color']); o.data.materials.append(m)
    vis = np.concatenate([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in sc.objects if o.type == 'MESH' and not o.hide_render])
    lo, hi_ = vis.min(0), vis.max(0); fit = max(2.2, 1.12 * max(hi_[2] - lo[2], hi_[0] - lo[0], hi_[1] - lo[1])); zc = (lo[2] + hi_[2]) / 2 + 10 * math.tan(math.radians(6.8))   # 키 큰 종도 잘리지 않게(카메라가 10 떨어져 6.8° 내려다본다)
    views = [('front', 0, fit, zc, 6.8), ('side', 90, fit, zc, 6.8), ('back', 180, fit, zc, 6.8), ('face', 0, 1.0, 0.3, 1), ('face_side', 60, 1.0, 0.3, 1)]
    for k, yaw, scale, z, tilt in views:
        a = math.radians(yaw); cam.data.ortho_scale = scale
        cam.location = (10 * math.sin(a), -10 * math.cos(a), z); cam.rotation_euler = (math.radians(90 - tilt), 0, a)
        sc.render.filepath = os.path.join(out, f'{which}_{k}.png'); bpy.ops.render.render(write_still=True)
    log('preview', out)

def run(S):
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    stage = argv[0] if argv else 'shape'
    S['cloth'] = {**S.get('cloth', {}), **json.loads(os.environ.get('PLUSH_CLOTH', '{}'))}   # 실험용 덮어쓰기
    if os.environ.get('PLUSH_BLEND'): S['blend'] = os.path.abspath(os.environ['PLUSH_BLEND'])
    if os.environ.get('PLUSH_GLB'): S['glb'] = os.path.abspath(os.environ['PLUSH_GLB'])
    S.setdefault('blend', os.path.join(HERE, S['id'] + '.blend')); S.setdefault('glb', os.path.join(ROOT, 'models', 'dolls', S['id'] + '.glb'))
    lock = None
    if stage in ('bake', 'preview'):                               # GPU 굽기·렌더는 한 번에 하나: 여러 에이전트가 동시에 돌려도 줄을 선다
        import fcntl
        lock = open(os.path.join(HERE, '.gpu.lock'), 'w'); t = time.time()
        fcntl.flock(lock, fcntl.LOCK_EX)                           # 프로세스가 죽으면 OS 가 풀어 준다
        if time.time() - t > 1: log('waited for lock', round(time.time() - t), 's')
    {'shape': stage_shape, 'detail': stage_detail, 'bake': stage_bake}.get(stage, lambda S: stage_preview(S, *argv[1:3]))(S)
    log('done', stage)

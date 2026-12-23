"""몬스터 뽑기 기계 3종(Blender 버전). 사용법·노드 규칙은 MACHINE.md.

blender -b --factory-startup --python tools/blender/machine.py -- <small|mid|big>   # 한 종: 짓기 + AO 굽기 + GLB
blender -b --factory-startup --python tools/blender/machine.py -- preview <id> <출력폴더>

치수·간판 글자·색은 data/machines.json, 집게·구멍 치수는 js/sim.js 에서 읽는다. 여기 적힌 숫자는 충돌체와 상관없는 겉모양뿐이다.
모든 모양은 코드 좌표(x 오른쪽, y 위, z 앞)로 짓고, 오브젝트로 만들 때 Blender 좌표(x, -z, y)로 돌린다.
glTF 내보내기가 다시 Y-up 으로 돌리므로 GLB 는 js/scene.js 와 같은 좌표가 된다.
"""
import bpy, bmesh, glob, json, math, os, re, sys, time
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
BLEND = os.path.join(HERE, 'machine.blend')
OUT = os.path.join(ROOT, 'models', 'machine')
ATLAS = 2048
C = Matrix.Rotation(math.pi / 2, 4, 'X')  # 코드 좌표 → Blender 좌표
CI = C.inverted()
T0 = time.time()


def log(*a):
    print(f'[machine {time.time() - T0:5.1f}s]', *a, flush=True)


# ---------------------------------------------------------------- 값 읽기
def js(path):
    return open(os.path.join(ROOT, path), encoding='utf8').read()


def nums(src, pat):
    m = re.search(pat, src, re.S)
    assert m, f'js 에서 못 찾음: {pat}'
    return [float(g) for g in m.groups()]


def read_values():
    cfg, sim = json.loads(js('data/machines.json')), js('js/sim.js')
    machines = {m['id']: m for m in cfg['machines']}
    blk = re.sub(r'//[^\n]*', '', re.search(r'CLAW_SHAPE = \{(.*?)\n\};', sim, re.S).group(1))
    get = lambda k: eval(re.search(k + r':\s*(.+?),\s*$', blk, re.M).group(1).replace('Math.PI', 'math.pi'))
    claw = {k: get(k) for k in ('points', 'radius', 'tip', 'angles', 'open', 'cableTop')}
    claw['hub'] = nums(sim, r'roundCylinder\(([\d.]+) \* s, ([\d.]+) \* s, ([\d.]+) \* s\)')
    claw['limits'] = [nums(sim, r'setLimits\((-?[\d.]+),')[0], claw['open'] + nums(sim, r'S\.open \+ ([\d.]+)\)')[0]]
    claw['topLen'] = nums(sim, r'this\.topLen = ([\d.]+) \* s')[0]
    chute = dict(zip(('size', 'wall', 'deep'), nums(sim, r'size = ([\d.]+) \* m\.s.*?wall: ([\d.]+) \* m\.s, deep: ([\d.]+) \* m\.s')))
    chute['th'] = nums(sim, r'const th = ([\d.]+) \* s')[0]
    assert {'small', 'mid', 'big'} <= set(machines) and len(claw['points']) == 4, (machines, claw)
    return machines, claw, chute


# ---------------------------------------------------------------- 모양 도구 (코드 좌표)
def M(x=0, y=0, z=0, rx=0, ry=0, rz=0):
    return Matrix.Translation((x, y, z)) @ Euler((rx, ry, rz), 'XYZ').to_matrix().to_4x4()


def rbox(sx, sy, sz, r=0.0, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    r = min(r, sx / 2.05, sy / 2.05, sz / 2.05)
    if r > 1e-4:
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=r, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    return bm


def lathe(profile, n=24, axis='y', cap=True):
    """profile: 위에서 아래로 (r, y). r=0 인 끝점은 뚜껑 꼭지점."""
    bm, rings = bmesh.new(), []
    for r, y in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, y, 0))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * k / n), y, -r * math.sin(2 * math.pi * k / n))) for k in range(n)])
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            if len(a) == 1:
                bm.faces.new((a[0], b[(k + 1) % n], b[k]))
            elif len(b) == 1:
                bm.faces.new((a[k], a[(k + 1) % n], b[0]))
            else:
                bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    if cap and len(rings[0]) > 1:
        bm.faces.new(rings[0][::-1])
    if cap and len(rings[-1]) > 1:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if axis == 'z':
        bm.transform(M(rx=math.pi / 2))
    elif axis == 'x':
        bm.transform(M(rz=-math.pi / 2))
    return bm


def cyl(r, hgt, n=20, r2=None, bevel=0.0, axis='y'):
    """축 방향 길이 hgt, 가운데가 원점."""
    r2 = r if r2 is None else r2
    b = min(bevel, r * 0.45, hgt * 0.45)
    if b > 0:
        prof = [(0, hgt / 2), (r2 - b, hgt / 2), (r2 - b * 0.3, hgt / 2 - b * 0.3), (r2, hgt / 2 - b),
                (r, -hgt / 2 + b), (r - b * 0.3, -hgt / 2 + b * 0.3), (r - b, -hgt / 2), (0, -hgt / 2)]
    else:
        prof = [(0, hgt / 2), (r2, hgt / 2), (r, -hgt / 2), (0, -hgt / 2)]
    return lathe(prof, n, axis)


def sphere(r, n=16, rings=10):
    return lathe([(r * math.sin(math.pi * i / rings), r * math.cos(math.pi * i / rings)) for i in range(rings + 1)], n)


def ring(r_in, r_out, hgt, n=24, axis='y'):
    bm = lathe([(r_in, hgt / 2), (r_out, hgt / 2), (r_out, -hgt / 2), (r_in, -hgt / 2), (r_in, hgt / 2)], n, axis, cap=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    return bm


def prism(poly, depth):
    """poly: (z, y) 꼭지점, x 방향으로 depth 만큼 밀어낸다(가운데가 0)."""
    bm = bmesh.new()
    a = [bm.verts.new((-depth / 2, y, z)) for z, y in poly]
    b = [bm.verts.new((depth / 2, y, z)) for z, y in poly]
    bm.faces.new(a)
    bm.faces.new(b[::-1])
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def sweep(path, section, axis):
    """평면 곡선 path 를 따라 단면(sx: 곡선 평면 안, sy: axis 방향)을 민다. 양 끝을 막는다."""
    bm, rings = bmesh.new(), []
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        n = axis.cross(t).normalized()
        rings.append([bm.verts.new(p + n * sx + axis * sy) for sx, sy in section])
    k = len(section)
    for a, b in zip(rings, rings[1:]):
        for j in range(k):
            bm.faces.new((a[j], a[(j + 1) % k], b[(j + 1) % k], b[j]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def rounded_rect(hw, hh, r, n=3):
    pts = []
    for cx, cy, a0 in ((hw - r, hh - r, 0), (-hw + r, hh - r, 90), (-hw + r, -hh + r, 180), (hw - r, -hh + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def flat(poly, z):
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((x, y, z)) for x, y in poly])
    return bm


def catmull(points, per=10):
    """three.js CatmullRomCurve3(centripetal, 열린 곡선)과 같은 곡선."""
    P = [Vector(p) for p in points]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        d = lambda a, b: max((b - a).length ** 0.5, 1e-4)
        t01, t12, t23 = d(p0, p1), d(p1, p2), d(p2, p3)
        m1 = ((p1 - p0) / t01 - (p2 - p0) / (t01 + t12) + (p2 - p1) / t12) * t12
        m2 = ((p2 - p1) / t12 - (p3 - p1) / (t12 + t23) + (p3 - p2) / t23) * t12
        for k in range(per + (i == len(P) - 3)):
            t = k / per
            h00, h10, h01, h11 = 2 * t ** 3 - 3 * t * t + 1, t ** 3 - 2 * t * t + t, -2 * t ** 3 + 3 * t * t, t ** 3 - t * t
            out.append(p1 * h00 + m1 * h10 + p2 * h01 + m2 * h11)
    return out


FONT = None


def text(body, size, extrude=0.0, offset=0.0):
    """xy 평면, +z 를 보는 글자. 가운데 정렬."""
    cu = bpy.data.curves.new('txt', 'FONT')
    cu.font, cu.body, cu.size = FONT, body, size
    cu.align_x, cu.align_y = 'CENTER', 'CENTER'
    cu.extrude, cu.offset, cu.resolution_u = extrude, offset, 2
    ob = bpy.data.objects.new('txt', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=size * 1e-4)
    return bm


def boolean_diff(bm, cutters):
    """cutters: bmesh 목록. EXACT 불리언 결과를 새 bmesh 로."""
    objs = []
    for b in [bm] + cutters:
        me = bpy.data.meshes.new('bool')
        b.to_mesh(me)
        ob = bpy.data.objects.new('bool', me)
        bpy.context.scene.collection.objects.link(ob)
        objs.append(ob)
    for ob in objs[1:]:
        mod = objs[0].modifiers.new('b', 'BOOLEAN')
        mod.operation, mod.object, mod.solver = 'DIFFERENCE', ob, 'EXACT'
    me = bpy.data.meshes.new_from_object(objs[0].evaluated_get(bpy.context.evaluated_depsgraph_get()))
    out = bmesh.new()
    out.from_mesh(me)
    for ob in objs:
        m = ob.data
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(m)
    bpy.data.meshes.remove(me)
    return out


# ---------------------------------------------------------------- 재질
def lin(hexs):
    c = [int(hexs[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c) + (1.0,)


GRAPE = '#3a1b4d'


def tint(hexs, k):
    """흰색 쪽으로 k 만큼."""
    return '#' + ''.join(f'{round(int(hexs[i:i + 2], 16) * (1 - k) + 255 * k):02x}' for i in (1, 3, 5))


class Mat:
    """atlas=True 면 굽기용 노드(색×AO×사용감 → Emission)와 내보내기용 값(거칠기·금속성)을 함께 들고 있다."""
    all = {}

    def __init__(self, key, color, rough=0.5, metal=0.0, atlas=True, wear=0.0, grime=1.0, ao=1.0, pattern=None,
                 alpha=1.0, emit=0.0, name=None, paint=False, floor=0.2, tile=False):
        self.tile = tile
        self.floor = floor  # AO 가 아무리 깊어도 이 밝기 아래로는 안 내려간다
        self.paint = paint  # True: 굽기 그림엔 음영·사용감만, 색은 GLB 재질 색(게임이 바꾼다)
        self.key, self.color, self.rough, self.metal, self.atlas = key, color, rough, metal, atlas
        self.wear, self.grime, self.ao, self.pattern, self.alpha, self.emit = wear, grime, ao, pattern, alpha, emit
        self.name = name or key
        Mat.all[key] = self


def define_materials(colors):
    """colors: machines.json 의 body(본체)·roof(지붕·포인트)·panel(조작대)."""
    LEMON, TOMATO, PAPER = colors['body'], colors['roof'], colors['panel']
    Mat.all.clear()
    Mat('body', LEMON, 0.38, wear=1.0, paint=True)
    Mat('roof', TOMATO, 0.36, wear=1.0, paint=True)
    Mat('panel', PAPER, 0.5, wear=0.5, grime=1.6, paint=True)
    Mat('steel', '#d5dae2', 0.22, 1.0)
    Mat('chrome', '#eef1f5', 0.1, 1.0)
    Mat('dark', '#3d2c45', 0.65)
    Mat('rubber', '#2e2a33', 0.85, grime=0.3)
    Mat('well', '#7a5a86', 0.85, grime=0.3, floor=0.7)
    Mat('mint', '#8fd0c3', 0.8, floor=0.8)
    Mat('white', '#fbfbf7', 0.4)
    Mat('sticker', '#ffffff', 0.45, grime=0.3)
    Mat('sticker_red', TOMATO, 0.45, grime=0.3)
    Mat('sticker_lemon', LEMON, 0.45, grime=0.3)
    Mat('floor', '#ffffff', 0.85, atlas=False, tile=True)  # 모눈 256px 타일 반복(아틀라스에 넣으면 흐려진다)
    Mat('back', '#bfe8de', 0.9, pattern='rays', grime=0.2)
    Mat('claw_steel', '#d9dde4', 0.2, 1.0, ao=0.6)
    Mat('claw_dark', '#5b616b', 0.3, 1.0, ao=0.6)
    Mat('claw_rubber', '#c8422b', 0.7, ao=0.6)
    # 아틀라스를 쓰지 않는 재질(이름이 그대로 GLB 재질 이름)
    Mat('glass', '#f2fffd', 0.04, atlas=False, alpha=0.08)
    Mat('glass_acrylic', '#f2fffd', 0.06, atlas=False, alpha=0.14)
    Mat('glass_flap', '#d8ecef', 0.08, atlas=False, alpha=0.35)
    Mat('light', '#fffdf4', 0.3, atlas=False, emit=2.2)
    Mat('bulb', '#fff2c2', 0.25, atlas=False, emit=1.4)
    Mat('ink', GRAPE, 0.6, atlas=False)
    for k, c in ART.items():  # 뒷판 문구 그림: 단색 평면이라 텍스처 없이 또렷하다
        Mat('art_' + k, pale(c), 0.9, atlas=False)
    Mat('sign', TOMATO, 0.45, atlas=False)  # 게임이 간판 그림(글자)을 map 으로 넣는다. UV 0~1 = 간판 면 전체


# 뒷판 그림 색(코드 버전 backTexture 와 같은 색). pale() 로 바탕색 쪽으로 옅게 해 인형보다 튀지 않게
ART = {'lemon': '#ffcf26', 'pink': '#f4a79a', 'wood': '#f6dcb2', 'lead': '#5a3d60', 'white': '#ffffff',
       'tomato': '#f26b4f', 'blue': '#4f7fd1', 'rose': '#f58aa6', 'shadow': '#7fb8ad'}


def pale(c, k=0.35):
    a, b = lin(c), lin('#bfe8de')
    return '#' + ''.join(f'{round(v * 255):02x}' for v in srgb(tuple(x + (y - x) * k for x, y in zip(a[:3], b[:3]))))


def stroke(pts, wd):
    """꺾은선을 폭 wd 띠(z = 0 평면)로."""
    bm = bmesh.new()
    P = [Vector((x, y, 0)) for x, y in pts]
    vs = []
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        nrm = Vector((-t.y, t.x, 0)) * wd / 2
        vs.append((bm.verts.new(p + nrm), bm.verts.new(p - nrm)))
    for (a, b), (c, d) in zip(vs, vs[1:]):
        bm.faces.new((b, d, c, a))
    return bm


def arc(cx, cy, r, a0, a1, n=10):
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def back_art(cab, w, h, zb):
    """코드 버전 backTexture 의 문구 그림(연필·삼각자·지우개·클립·수첩) + 별·동그라미.
    좌표는 그 캔버스(세로 1216px = h) 기준 px. 그림자는 같은 모양을 조금 아래에 옅게."""
    px = h / 1216
    def put(fx, fy, rot, parts):
        for sh in (True, False):
            for k, bm in parts():
                at = M((fx - 0.5) * w, h * (1 - fy) - (7 * px if sh else 0), zb + (0 if sh else 0.0015), rz=-rot)
                for v in bm.verts:
                    v.co.x *= px; v.co.y *= -px  # 캔버스 y 는 아래로
                bm.normal_update()
                bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0])  # 모두 앞(+z)으로
                cab.add(bm, 'art_shadow' if sh else 'art_' + k, at)
    R = lambda x, y, ww, hh, r=0: [(a + x + ww / 2, b + y + hh / 2) for a, b in (rounded_rect(ww / 2, hh / 2, r, 3) if r else [(ww / 2, hh / 2), (-ww / 2, hh / 2), (-ww / 2, -hh / 2), (ww / 2, -hh / 2)])]
    F = lambda poly: flat(poly, 0)
    put(0.2, 0.17, -0.5, lambda: [('lemon', F(R(-34, -120, 68, 200))), ('pink', F(R(-34, -156, 68, 40, 12))),
                                  ('wood', F([(34, 80), (-34, 80), (0, 150)])), ('lead', F([(12, 125), (-12, 125), (0, 150)]))])
    put(0.78, 0.2, 0.32, lambda: [('white', F([(-130, 100), (130, 100), (22, 58), (-88, 58)])),
                                  ('white', F([(-130, 100), (-88, 58), (-88, -44), (-130, -140)])),
                                  ('white', F([(130, 100), (-130, -140), (-88, -44), (22, 58)]))])
    put(0.5, 0.11, 0.08, lambda: [('tomato', F(R(-80, -42, 160, 84, 14))), ('white', F(R(-30, -42, 110, 84, 12)))])
    clip = arc(0, -44, 34, math.pi, 2 * math.pi, 10) + arc(8, 60, 26, 0, math.pi, 10) + [(-18, -18)]
    put(0.86, 0.47, -0.2, lambda: [('blue', stroke(clip, 15))])
    put(0.12, 0.45, 0.25, lambda: [('rose', F(R(-58, -72, 116, 144, 10))), ('white', F(R(-34, -44, 68, 40, 6)))])
    # 번진 점 대신 또렷한 별·동그라미
    star = [(math.cos(math.pi / 2 + i * math.pi / 5) * (48 if i % 2 == 0 else 21), -math.sin(math.pi / 2 + i * math.pi / 5) * (48 if i % 2 == 0 else 21)) for i in range(10)]
    dot = lambda r: [(1.6 * r * math.cos(i * math.pi / 8), 1.6 * r * math.sin(i * math.pi / 8)) for i in range(16)]
    for fx, fy, k, shape in ((0.34, 0.3, 'lemon', star), (0.64, 0.36, 'white', star), (0.93, 0.12, 'pink', star),
                             (0.07, 0.25, 'white', dot(16)), (0.42, 0.52, 'lemon', dot(12)), (0.62, 0.08, 'rose', dot(14)),
                             (0.3, 0.62, 'pink', dot(10)), (0.7, 0.6, 'lemon', dot(11))):
        put(fx, fy, 0.3, lambda shape=shape, k=k: [(k, F(shape))])


def shared_material(key, suffix):
    """atlas 재질은 기계마다(굽기 그림이 다르다), 나머지는 파일 전체에서 하나."""
    m = Mat.all[key]
    name = f'{m.name}@{suffix}' if m.atlas else m.name
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        if not m.atlas:
            final_material(mat, m, None)
    return mat


def grid_image():
    """모눈종이 타일(코드 버전 gridTexture 와 같은 그림): 한 칸 = 1.6u, 굵은 줄 하나 + 가는 줄 셋."""
    img = bpy.data.images.get('grid')
    if img:
        return img
    n = 256
    img = bpy.data.images.new('grid', n, n)
    bg, thin, bold = (lin(c)[:3] for c in ('#fffdf6', '#cfe9e2', '#8fd0c3'))
    px = []
    for y in range(n):
        for x in range(n):
            k = None
            for v in (x, y):
                i, r = divmod(v, 64)
                if i == 0 and r < 4:
                    k = bold
                elif r < 2 and k is None:
                    k = thin
            px.extend(srgb(k or bg) + (1.0,))
    img.pixels = px
    img.pack()
    return img


def srgb(c):
    return tuple(1.055 * v ** (1 / 2.4) - 0.055 if v > 0.0031308 else v * 12.92 for v in c)


def final_material(mat, m, img):
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(p.outputs[0], out.inputs['Surface'])
    p.inputs['Roughness'].default_value = m.rough
    p.inputs['Metallic'].default_value = m.metal
    if m.tile:
        img = grid_image()
    if img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        if m.paint:  # glTF baseColorFactor = 칠 색, baseColorTexture = 음영
            mx = nt.nodes.new('ShaderNodeMix')
            mx.data_type, mx.blend_type = 'RGBA', 'MULTIPLY'
            mx.inputs[0].default_value = 1
            mx.inputs[7].default_value = lin(m.color)
            nt.links.new(t.outputs['Color'], mx.inputs[6])
            nt.links.new(mx.outputs[2], p.inputs['Base Color'])
        else:
            nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
    else:
        p.inputs['Base Color'].default_value = lin(m.color)
    if m.alpha < 1:
        p.inputs['Alpha'].default_value = m.alpha
        mat.surface_render_method = 'BLENDED'
        mat.use_backface_culling = False
    if m.emit:
        p.inputs['Emission Color'].default_value = lin(m.color)
        p.inputs['Emission Strength'].default_value = m.emit
    mat.diffuse_color = lin(m.color)


def bake_material(mat, m, img, u, hotspots):
    """색 × AO × 사용감을 Emission 으로 내보내는 굽기용 노드."""
    nt = mat.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new

    def math_(op, a, b=None, c=None):
        n = N('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                L(v, n.inputs[i])
        return n.outputs[0]

    def mix(a, b, fac):
        n = N('ShaderNodeMix')
        n.data_type = 'RGBA'
        for sock, v in ((6, a), (7, b), (0, fac)):
            if isinstance(v, tuple):
                n.inputs[sock].default_value = v
            elif isinstance(v, (int, float)):
                n.inputs[sock].default_value = v
            else:
                L(v, n.inputs[sock])
        return n.outputs[2]

    geo = N('ShaderNodeNewGeometry')
    sep = N('ShaderNodeSeparateXYZ')
    L(geo.outputs['Position'], sep.inputs[0])
    X, Y, Z = sep.outputs  # Blender 좌표: Y = -코드 z, Z = 코드 y
    color = lin(m.color)
    if m.paint:
        color = (1.0, 1.0, 1.0, 1.0)
    if m.pattern == 'grid':  # 모눈종이
        def lines(spacing, width):
            out = None
            for a in (X, Y):
                d = math_('MULTIPLY', math_('ABSOLUTE', math_('SUBTRACT', math_('FRACT', math_('MULTIPLY_ADD', a, 1 / spacing, 0.5)), 0.5)), spacing)
                o = math_('LESS_THAN', d, width / 2)
                out = o if out is None else math_('MAXIMUM', out, o)
            return out
        color = mix(mix(lin('#fffdf6'), lin('#cfe9e2'), lines(0.4 * u, 0.022 * u)), lin('#8fd0c3'), lines(1.6 * u, 0.045 * u))
    elif m.pattern == 'rays':  # 오린 종이 햇살(문구 그림은 따로 평면 메시)
        ang = math_('ARCTAN2', math_('SUBTRACT', Z, hotspots['ray_center']), X)
        sector = math_('FLOORED_MODULO', math_('FLOOR', math_('DIVIDE', ang, math.pi / 16)), 2)
        color = mix(lin('#bfe8de'), lin('#d3f1e8'), sector)
    # 모서리 벗겨짐: 베벨 법선과 실제 법선이 어긋나는 곳 × 잡음, 아래쪽일수록 많이
    if m.wear:
        bev = N('ShaderNodeBevel')
        bev.samples = 6
        bev.inputs['Radius'].default_value = 0.03 * u
        dot = N('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        L(bev.outputs[0], dot.inputs[0])
        L(geo.outputs['Normal'], dot.inputs[1])
        edge = math_('MULTIPLY', math_('SUBTRACT', 1, dot.outputs['Value']), 9, )
        noise = N('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 9 / u
        noise.inputs['Detail'].default_value = 8
        noise.inputs['Roughness'].default_value = 0.7
        L(geo.outputs['Position'], noise.inputs['Vector'])
        low = math_('MULTIPLY_ADD', math_('MINIMUM', math_('MAXIMUM', math_('DIVIDE', math_('SUBTRACT', -2.0 * u, Z), 2.5 * u), 0), 1), 0.7, 0.3)
        score = math_('MULTIPLY', math_('MULTIPLY', math_('MINIMUM', edge, 1), noise.outputs['Fac']), math_('MULTIPLY', low, m.wear))
        chip = math_('MINIMUM', math_('MAXIMUM', math_('MULTIPLY', math_('SUBTRACT', score, 0.24), 25), 0), 1)
        color = mix(color, (0.42, 0.42, 0.42, 1) if m.paint else lin('#c9c2b4'), chip)  # 칠 재질은 색을 모르니 어둡게만
    # 손때·먼지: 잔잔한 얼룩, 땅에 가까울수록, 손이 닿는 곳
    nz = N('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 1.6 / u
    nz.inputs['Detail'].default_value = 4
    L(geo.outputs['Position'], nz.inputs['Vector'])
    shade = math_('MULTIPLY_ADD', nz.outputs['Fac'], 0.09 * m.grime, 1 - 0.06 * m.grime)
    ground = math_('MINIMUM', math_('MAXIMUM', math_('DIVIDE', math_('SUBTRACT', hotspots['ground'] + 1.4, Z), 1.4), 0), 1)
    shade = math_('MULTIPLY', shade, math_('MULTIPLY_ADD', ground, -0.16 * m.grime, 1))
    for (px, py, pz), rad, k in hotspots['hands']:
        dv = N('ShaderNodeVectorMath')
        dv.operation = 'DISTANCE'
        L(geo.outputs['Position'], dv.inputs[0])
        dv.inputs[1].default_value = (px, py, pz)
        near = math_('MAXIMUM', math_('SUBTRACT', 1, math_('DIVIDE', dv.outputs['Value'], rad)), 0)
        shade = math_('MULTIPLY', shade, math_('MULTIPLY_ADD', math_('MULTIPLY', near, near), -k * m.grime, 1))
    ao = N('ShaderNodeAmbientOcclusion')
    ao.samples = 12
    ao.inputs['Distance'].default_value = 0.8 * u * m.ao
    aot = math_('MULTIPLY_ADD', math_('POWER', ao.outputs['AO'], 1.4), 1 - m.floor, m.floor)
    k = math_('MULTIPLY', aot, shade)
    rgb = N('ShaderNodeMix')
    rgb.data_type, rgb.blend_type = 'RGBA', 'MULTIPLY'
    rgb.inputs[0].default_value = 1
    if isinstance(color, tuple):
        rgb.inputs[6].default_value = color
    else:
        L(color, rgb.inputs[6])
    comb = N('ShaderNodeCombineColor')
    for i in range(3):
        L(k, comb.inputs[i])
    L(comb.outputs[0], rgb.inputs[7])
    em = N('ShaderNodeEmission')
    L(rgb.outputs[2], em.inputs['Color'])
    out = N('ShaderNodeOutputMaterial')
    L(em.outputs[0], out.inputs['Surface'])
    t = N('ShaderNodeTexImage')
    t.image = img
    nt.nodes.active = t


# ---------------------------------------------------------------- 노드(오브젝트)
SHARP = math.radians(50)  # 베벨 2단(45°)까지는 매끈하게. 넓은 면은 아래 가중 법선이 평평하게 지킨다


class Node:
    def __init__(self, name, at=Matrix(), parent=None):
        self.name, self.at, self.parent = name, at, parent  # at: 부모 기준 변환(코드 좌표)
        self.bm, self.mats = bmesh.new(), []

    def world(self):
        return (self.parent.world() if self.parent else Matrix()) @ self.at

    def add(self, bm, mat, at=Matrix(), world=False):
        """at: 이 노드 기준(world=True 면 기계 기준) 배치."""
        if world:
            at = self.world().inverted() @ at
        idx = self.mats.index(mat) if mat in self.mats else len(self.mats)
        if idx == len(self.mats):
            self.mats.append(mat)
        bm.transform(at)
        for f in bm.faces:
            f.material_index = idx
        me = bpy.data.meshes.new('tmp')
        bm.to_mesh(me)
        bm.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)

    def build(self, coll, suffix, parent_obj):
        bm = self.bm
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            if e.is_manifold and e.calc_face_angle(0) > SHARP:
                e.smooth = False
        bm.transform(C)
        me = bpy.data.meshes.new(f'{self.name}@{suffix}')
        bm.to_mesh(me)
        bm.free()
        for key in self.mats:
            me.materials.append(shared_material(key, suffix))
        ob = bpy.data.objects.new(f'{self.name}@{suffix}', me)
        coll.objects.link(ob)
        ob.parent = parent_obj
        ob.matrix_basis = C @ self.at @ CI
        mod = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
        mod.mode, mod.keep_sharp, mod.weight = 'FACE_AREA', True, 100
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='wn')
        return ob


# ---------------------------------------------------------------- 기계
def screw(node, x, y, z, u, normal='z', world=True):
    """둥근 머리 나사. normal: 머리가 보는 축."""
    bm = lathe([(0, 0.016 * u), (0.026 * u, 0.01 * u), (0.034 * u, 0.0)], 6)
    rot = {'z': M(rx=math.pi / 2), 'y': M(), 'x': M(rz=-math.pi / 2), '-x': M(rz=math.pi / 2)}[normal]
    node.add(bm, 'chrome', M(x, y, z) @ rot, world)


def build_machine(mid, m, claw, chute):
    w, d, h, s = m['w'], m['d'], m['h'], m['s']
    u = w / 8.3  # 코드 버전과 같은 부속 배율(보통 기계 = 1)
    post, bottom = 0.34 * u, -5.6
    W, D = w + 2 * post, d + 2 * post
    zF = d / 2 + post  # 몸통 앞면
    size, wall, deep, th = chute['size'] * s, chute['wall'] * s, chute['deep'] * s, chute['th'] * s
    cx, cz = -w / 2 + size / 2, d / 2 - size / 2
    nodes = {}

    def node(name, at=Matrix(), parent=None):
        nodes[name] = Node(name, at, parent)
        return nodes[name]

    cab = node('cabinet')
    # --- 유리 상자 기둥과 테
    for sx in (-1, 1):
        for sz in (-1, 1):
            cab.add(rbox(post, h + 0.44 * u, post, 0.05 * u, 3), 'body', M(sx * (w / 2 + post / 2), h / 2 - 0.02 * u, sz * (d / 2 + post / 2)))
    for y0, hh in ((-0.24 * u, 0.24 * u), (h, 0.2 * u)):
        for sz in (-1, 1):
            cab.add(rbox(W - 0.02, hh, post, 0.04 * u), 'body', M(0, y0 + hh / 2, sz * (d / 2 + post / 2)))
        for sx in (-1, 1):
            cab.add(rbox(post, hh, D - 0.02, 0.04 * u), 'body', M(sx * (w / 2 + post / 2), y0 + hh / 2, 0))
    # 유리 고무 몰딩(유리 바깥쪽에만 붙는다: 안쪽 면은 충돌체와 같은 자리)
    gt = 0.03  # 유리 두께
    rub = 0.055 * u
    for sx in (-1, 1):
        cab.add(rbox(rub, h, 0.025, 0.008), 'rubber', M(sx * w / 2, h / 2, d / 2 + gt + 0.012))
        for sz in (-1, 1):
            cab.add(rbox(0.025, h, rub, 0.008), 'rubber', M(sx * (w / 2 + gt + 0.012), h / 2, sz * d / 2))
        cab.add(rbox(0.025, rub, d, 0.008), 'rubber', M(sx * (w / 2 + gt + 0.012), rub / 2, 0))
        cab.add(rbox(0.025, rub, d, 0.008), 'rubber', M(sx * (w / 2 + gt + 0.012), h - rub / 2, 0))
    for y in (rub / 2, h - rub / 2):
        cab.add(rbox(w, rub, 0.025, 0.008), 'rubber', M(0, y, d / 2 + gt + 0.012))
    # 기둥 위 경첩(앞 유리를 여는 문)과 기둥 나사
    for k in range(2):
        y = h * (0.2 + 0.6 * k)
        cab.add(cyl(0.045 * u, 0.32 * u, 12, bevel=0.01), 'chrome', M(-w / 2 - 0.02, y, d / 2 + gt + 0.05))
        cab.add(rbox(0.16 * u, 0.28 * u, 0.012, 0.004), 'chrome', M(-w / 2 - 0.1 * u, y, d / 2 + post + 0.002))
        for dy in (-0.08 * u, 0.08 * u):
            screw(cab, -w / 2 - 0.12 * u, y + dy, d / 2 + post + 0.008, u)
    # 앞 유리 자물쇠
    cab.add(cyl(0.07 * u, 0.06, 16, bevel=0.01, axis='z'), 'chrome', M(w / 2 + post / 2, h * 0.5, zF + 0.02))
    cab.add(rbox(0.018 * u, 0.08 * u, 0.02), 'dark', M(w / 2 + post / 2, h * 0.5, zF + 0.05))

    # --- 뒷판(안쪽 그림)과 천장
    cab.add(rbox(w + 0.04, h + 0.04, 0.05), 'back', M(0, h / 2, -d / 2 - 0.028))  # 그림 두께만큼 물려 안쪽 면 = 충돌체 면
    back_art(cab, w, h, -d / 2 - 0.003)
    cab.add(rbox(W, h + 0.2 * u, 0.12, 0.04 * u), 'body', M(0, h / 2, -d / 2 - 0.11))

    # --- 바닥 두 판(구멍 자리만 빈다)과 구멍
    flo = node('floor')
    flo.add(rbox(w - size, 0.05, d), 'floor', M(size / 2, -0.025, 0))
    flo.add(rbox(size, 0.05, d - size), 'floor', M(cx, -0.025, -size / 2))
    # 구멍 벽: 안쪽 면이 충돌체 면과 같다
    gap = 0.24 * u + 0.02  # 바닥판과 몸통 윗면 사이(몸통 안 구멍 벽은 아래 불리언이 만든다)
    cab.add(rbox(0.04, gap, size), 'well', M(-w / 2 + size + 0.02, -gap / 2, cz))
    cab.add(rbox(size, gap, 0.04), 'well', M(cx, -gap / 2, d / 2 - size - 0.02))
    cab.add(rbox(size + 0.04, 0.05, size + post), 'mint', M(cx, -deep - 0.025, cz + post / 2))
    # 투명 칸막이(두께 = 충돌체 두께)와 흰 테
    part = node('glass_partition')
    part.add(rbox(2 * th, wall, size, 0.004), 'glass_acrylic', M(-w / 2 + size, wall / 2, cz))
    part.add(rbox(size - th, wall, 2 * th, 0.004), 'glass_acrylic', M(cx - th / 2, wall / 2, d / 2 - size))
    cap = 0.05 * u
    cab.add(rbox(2 * th + 0.02, cap, size, 0.01), 'white', M(-w / 2 + size, wall - cap / 2 + 0.005, cz))
    cab.add(rbox(size, cap, 2 * th + 0.02, 0.01), 'white', M(cx, wall - cap / 2 + 0.005, d / 2 - size))
    cab.add(rbox(2 * th + 0.03, wall, 2 * th + 0.03, 0.012), 'white', M(-w / 2 + size, wall / 2, d / 2 - size))

    # --- 몸통: 구멍과 나오는 곳 터널을 파낸 상자
    body_top = -0.24 * u
    winT, winB = -1.45 * u - 0.1, -deep
    winL, winR = -w / 2 + 0.1 * s, -w / 2 + size - 0.1 * s
    core = rbox(W, body_top - (bottom + 0.5), D, 0.06 * u, 3)
    core.transform(M(0, (body_top + bottom + 0.5) / 2, 0))
    pit = rbox(size, deep + 0.4, size)
    pit.transform(M(cx, -deep / 2 + 0.1, cz))
    tunnel = rbox(winR - winL, winT - winB + 0.05, post + 0.4)
    tunnel.transform(M((winL + winR) / 2, (winT + winB - 0.05) / 2, d / 2 + post / 2 + 0.1))
    core = boolean_diff(core, [pit, tunnel])
    e_ = 1e-3

    def inside(p):  # 불리언이 새로 만든 면(구멍·터널 안쪽)
        pit_ = -w / 2 - e_ < p.x < -w / 2 + size + e_ and d / 2 - size - e_ < p.z < d / 2 + e_
        tun_ = winL - e_ < p.x < winR + e_ and d / 2 - e_ < p.z < zF + e_ and p.y < winT + e_
        return (pit_ or tun_) and abs(p.z - zF) > e_ and abs(p.y - body_top) > e_
    keys = ['body', 'well']
    for f in core.faces:
        f.material_index = 1 if inside(f.calc_center_median()) else 0
    me = bpy.data.meshes.new('tmp')
    core.to_mesh(me)
    core.free()
    for key in keys:
        if key not in cab.mats:
            cab.mats.append(key)
    remap = [cab.mats.index(k) for k in keys]
    for p in me.polygons:
        p.material_index = remap[p.material_index]
    cab.bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    # 받침(토마토)과 발
    cab.add(rbox(W + 0.2 * u, 0.5, D + 0.2 * u, 0.08 * u, 3), 'roof', M(0, bottom + 0.25, 0))
    cab.add(rbox(W + 0.06 * u, 0.06, D + 0.06 * u, 0.02), 'rubber', M(0, bottom + 0.03, 0))
    # 위 테 아래 이음새 띠
    for sz in (-1, 1):  # 바깥 둘레에만(가운데는 구멍이 지나간다)
        cab.add(rbox(W + 0.01, 0.025, 0.04, 0.008), 'rubber', M(0, body_top, sz * (D / 2 - 0.015)))
    for sx in (-1, 1):
        cab.add(rbox(0.04, 0.025, D + 0.01, 0.008), 'rubber', M(sx * (W / 2 - 0.015), body_top, 0))

    # 나오는 곳 크롬 테와 덮개
    t = 0.12 * u
    fx, fy, fw, fh = (winL + winR) / 2, (winT + winB) / 2, winR - winL, winT - winB
    for yy in (winT + t / 2, winB - t / 2):
        cab.add(rbox(fw + 2 * t, t, 0.07, 0.025 * u), 'chrome', M(fx, yy, zF + 0.025))
    for xx in (winL - t / 2, winR + t / 2):
        cab.add(rbox(t, fh, 0.07, 0.025 * u), 'chrome', M(xx, fy, zF + 0.025))
    for xx in (winL - t / 2, winR + t / 2):
        for yy in (winT + t / 2, winB - t / 2):
            screw(cab, xx, yy, zF + 0.062, u)
    flap = node('chute_flap', M(fx, winT, d / 2 + gt + 0.03))
    flap.add(cyl(0.03 * u, fw - 0.02, 12, axis='x'), 'chrome', M())
    flap.add(rbox(fw - 0.04, fh - 0.04, 0.025, 0.012), 'glass_flap', M(0, -(fh - 0.04) / 2 - 0.01, 0))
    flap.add(rbox(0.16 * u, 0.05 * u, 0.04, 0.01), 'chrome', M(0, -fh + 0.06 * u, 0.02))
    if winB - bottom > 1.1:
        cab.add(text('인형 나오는 곳', 0.27 * u), 'ink', M(fx, winB - 0.36 * u, zF + 0.004))

    # 관리 문(눌린 철판, 경첩, 자물쇠, 나사)
    coinX, coinY = w * 0.3, -2.7 * u
    dx0, dx1 = winR + 0.35 * u, coinX - 0.85 * u
    dy0, dy1 = bottom + 1.25, winT - 0.15 * u
    dw, dh = dx1 - dx0, dy1 - dy0
    dcx, dcy = (dx0 + dx1) / 2, (dy0 + dy1) / 2
    cab.add(rbox(dw, dh, 0.05, 0.03 * u, 2), 'body', M(dcx, dcy, zF + 0.02))
    cab.add(rbox(dw - 0.4 * u, dh - 0.4 * u, 0.04, 0.09 * u, 3), 'body', M(dcx, dcy, zF + 0.035))
    for yy in (dy0 + dh * 0.18, dy1 - dh * 0.18):
        cab.add(cyl(0.05 * u, 0.36 * u, 12, bevel=0.01), 'chrome', M(dx0 - 0.02, yy, zF + 0.05))
        cab.add(rbox(0.18 * u, 0.32 * u, 0.015, 0.006), 'chrome', M(dx0 + 0.09 * u, yy, zF + 0.05))
        for dy in (-0.09 * u, 0.09 * u):
            screw(cab, dx0 + 0.12 * u, yy + dy, zF + 0.058, u)
    cab.add(cyl(0.09 * u, 0.06, 18, bevel=0.012, axis='z'), 'chrome', M(dx1 - 0.25 * u, dcy, zF + 0.06))
    cab.add(rbox(0.022 * u, 0.1 * u, 0.02), 'dark', M(dx1 - 0.25 * u, dcy, zF + 0.09))
    for xx in (dx0 + 0.1 * u, dx1 - 0.1 * u):
        for yy in (dy0 + 0.1 * u, dy1 - 0.1 * u):
            screw(cab, xx, yy, zF + 0.046, u)
    # 스티커: 별, 몬스터 얼굴
    star = [(math.cos(math.pi / 2 + i * math.pi / 5) * (0.2 if i % 2 == 0 else 0.085) * u, math.sin(math.pi / 2 + i * math.pi / 5) * (0.2 if i % 2 == 0 else 0.085) * u) for i in range(10)]
    big_star = [(x * 1.25, y * 1.25) for x, y in star]
    cab.add(flat(big_star, 0), 'sticker', M(dx0 + 0.55 * u, dy1 - 0.55 * u, zF + 0.057, rz=0.2))
    cab.add(flat(star, 0.002), 'sticker_lemon', M(dx0 + 0.55 * u, dy1 - 0.55 * u, zF + 0.057, rz=0.2))
    face = cyl(0.21 * u, 0.004, 24, axis='z')
    cab.add(face, 'sticker', M(-w / 2 - post / 2, 0.75 * u, zF + 0.004, rz=-0.15))
    cab.add(cyl(0.17 * u, 0.004, 24, axis='z'), 'sticker_red', M(-w / 2 - post / 2, 0.75 * u, zF + 0.007))
    for ex in (-0.06 * u, 0.06 * u):
        cab.add(cyl(0.028 * u, 0.004, 10, axis='z'), 'dark', M(-w / 2 - post / 2 + ex, 0.78 * u, zF + 0.01))
    cab.add(rbox(0.09 * u, 0.02 * u, 0.004), 'dark', M(-w / 2 - post / 2, 0.69 * u, zF + 0.01))

    # 동전 넣는 곳: 크롬 판, 투입구, 반환 단추, 반환구
    cab.add(rbox(1.15 * u, 2.0 * u, 0.06, 0.07 * u, 3), 'steel', M(coinX, coinY - 0.05 * u, zF + 0.03))
    for xx in (coinX - 0.46 * u, coinX + 0.46 * u):
        for yy in (coinY + 0.82 * u, coinY - 0.92 * u):
            screw(cab, xx, yy, zF + 0.062, u)
    sy = coinY + 0.5 * u
    cab.add(rbox(0.3 * u, 0.66 * u, 0.06, 0.05 * u, 3), 'chrome', M(coinX - 0.15 * u, sy, zF + 0.075))
    cab.add(rbox(0.06 * u, 0.46 * u, 0.02, 0.01), 'dark', M(coinX - 0.15 * u, sy, zF + 0.1))
    cab.add(cyl(0.1 * u, 0.05, 18, bevel=0.012, axis='z'), 'chrome', M(coinX + 0.28 * u, sy + 0.12 * u, zF + 0.075))
    cab.add(cyl(0.07 * u, 0.04, 16, bevel=0.012, axis='z'), 'roof', M(coinX + 0.28 * u, sy + 0.12 * u, zF + 0.1))
    cab.add(rbox(0.86 * u, 0.3 * u, 0.012, 0.04 * u), 'panel', M(coinX, coinY - 0.06 * u, zF + 0.066))
    cab.add(text('100원', 0.22 * u), 'ink', M(coinX, coinY - 0.06 * u, zF + 0.074))
    ry = coinY - 0.6 * u
    for yy in (ry + 0.2 * u, ry - 0.2 * u):
        cab.add(rbox(0.7 * u, 0.07 * u, 0.09, 0.025 * u), 'chrome', M(coinX, yy, zF + 0.08))
    for xx in (coinX - 0.315 * u, coinX + 0.315 * u):
        cab.add(rbox(0.07 * u, 0.33 * u, 0.09, 0.025 * u), 'chrome', M(xx, ry, zF + 0.08))
    cab.add(rbox(0.56 * u, 0.33 * u, 0.02), 'dark', M(coinX, ry, zF + 0.062))
    # 발 차는 판
    kt = min(bottom + 0.95, winB - 0.15 * u)
    if kt - (bottom + 0.5) > 0.2:
        kh = kt - (bottom + 0.5)
        cab.add(rbox(W - 0.3 * u, kh, 0.03, 0.02 * u), 'steel', M(0, bottom + 0.5 + kh / 2, zF + 0.012))
        for xx in (-W / 2 + 0.3 * u, W / 2 - 0.3 * u):
            screw(cab, xx, bottom + 0.5 + kh / 2, zF + 0.03, u)
    # 옆면: 눌린 판, 환기구, 경고 딱지
    for sx in (-1, 1):
        xs = sx * W / 2
        ph = body_top - (bottom + 0.5) - 0.7 * u
        cab.add(rbox(0.05, ph, D - 0.7 * u, 0.1 * u, 3), 'body', M(xs, (body_top + bottom + 0.5) / 2, 0))
        for i in range(5):
            cab.add(rbox(0.03, 0.07 * u, 0.9 * u, 0.03 * u, 2), 'dark', M(xs + sx * 0.02, body_top - 0.55 * u - i * 0.17 * u, -D / 4))
        for yy in (body_top - 0.2 * u, bottom + 0.75):
            for zz in (-D / 2 + 0.2 * u, D / 2 - 0.2 * u):
                screw(cab, xs + sx * 0.004, yy, zz, u, 'x' if sx > 0 else '-x')
    cab.add(rbox(0.006, 0.42 * u, 0.62 * u, 0.03 * u), 'panel', M(W / 2 + 0.03, -2.2 * u, D / 4))
    cab.add(rbox(0.008, 0.08 * u, 0.62 * u, 0.0), 'sticker_red', M(W / 2 + 0.032, -2.0 * u, D / 4))

    # --- 조작대
    deck_at = M(0, -0.66 * u, zF + 0.95 * u, rx=0.2)
    deck = node('deck', deck_at)
    deck.add(rbox(W + 0.5 * u, 0.42 * u, 2.1 * u, 0.12 * u, 3), 'panel')
    deck.add(rbox(W + 0.56 * u, 0.13 * u, 2.16 * u, 0.06 * u, 2), 'steel', M(0, -0.17 * u, 0))
    deck.add(rbox(W + 0.58 * u, 0.05 * u, 0.06 * u, 0.02 * u), 'rubber', M(0, -0.05 * u, 1.08 * u))
    # 조작대 아래 경사판
    dl, dr = deck_at @ Vector((0, -0.21 * u, 1.0 * u)), deck_at @ Vector((0, -0.21 * u, -1.0 * u))
    cab.add(prism([(zF - 0.05, dr.y), (dl.z - 0.06 * u, dl.y - 0.02), (zF - 0.05, winT + 0.3 * u)], W + 0.3 * u), 'body')
    lx, bx = 0.35 * u, 2.05 * u
    top = 0.21 * u
    deck.add(cyl(0.5 * u, 0.1 * u, 32, r2=0.47 * u, bevel=0.03 * u), 'chrome', M(lx, top + 0.03 * u, 0))
    deck.add(cyl(0.36 * u, 0.04 * u, 28), 'dark', M(lx, top + 0.075 * u, 0))
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        screw(deck, lx + math.cos(a) * 0.42 * u, top + 0.08 * u, math.sin(a) * 0.42 * u, u, 'y', world=False)
    deck.add(ring(0.43 * u, 0.56 * u, 0.12 * u, 32), 'chrome', M(bx, top + 0.04 * u, 0))
    deck.add(cyl(0.43 * u, 0.04 * u, 28), 'dark', M(bx, top + 0.03 * u, 0))
    # 스피커: 구멍 뚫린 판
    spx, spz = -2.35 * u, -0.1 * u
    deck.add(ring(0.42 * u, 0.5 * u, 0.06 * u, 32), 'chrome', M(spx, top + 0.02 * u, spz))
    deck.add(cyl(0.43 * u, 0.02 * u, 32), 'steel', M(spx, top + 0.01 * u, spz))
    hole = 0.07 * u
    for i in range(-3, 4):
        for j in range(-3, 4):
            x, z = (j + (i % 2) * 0.5) * hole * 1.6, i * hole * 1.4
            if math.hypot(x, z) < 0.36 * u:
                deck.add(flat(rounded_rect(0.022 * u, 0.022 * u, 0.021 * u, 1), 0), 'rubber', M(spx + x, top + 0.02 * u + 0.002, spz + z, rx=-math.pi / 2))
    # 이름판: 앞으로 기운 작은 쐐기(판에 눕힌 글자는 기본 시점에서 위아래로 눌려 안 읽힌다)
    z0, z1, ph = 0.64 * u, 0.9 * u, 0.26 * u  # 뒤 끝, 앞 끝, 높이
    slope = math.atan2(ph, z1 - z0 - 0.02 * u)  # 앞면이 판과 이루는 각
    for xx, t_, pw in ((lx, '이동', 0.64 * u), (bx, '내리기', 0.86 * u)):
        deck.add(prism([(z0, top - 0.01), (z1, top - 0.01), (z0 + 0.02 * u, top + ph)], pw), 'white', M(xx, 0, 0))
        mid = Vector((0, top + ph / 2, (z0 + 0.02 * u + z1) / 2)) + Vector((0, math.cos(slope), math.sin(slope))) * 0.004
        deck.add(text(t_, 0.2 * u), 'ink', M(xx, mid.y, mid.z, rx=-(math.pi / 2 - slope)))
    # 레버: 원점 = 기울기 축
    lever = node('lever', M(lx, top + 0.03 * u, 0), deck)
    lever.add(cyl(0.3 * u, 0.03 * u, 24, bevel=0.01), 'rubber', M(0, 0.04 * u, 0))
    lever.add(lathe([(0, 0.26 * u), (0.12 * u, 0.2 * u), (0.2 * u, 0.12 * u), (0.22 * u, 0.06 * u), (0.26 * u, 0.04 * u), (0, 0.04 * u)], 20), 'rubber')
    lever.add(cyl(0.075 * u, 0.85 * u, 14, r2=0.065 * u), 'chrome', M(0, 0.62 * u, 0))
    lever.add(cyl(0.1 * u, 0.07 * u, 16, bevel=0.015), 'chrome', M(0, 0.82 * u, 0))
    lever.add(sphere(0.29 * u, 24, 14), 'roof', M(0, 1.05 * u, 0))
    # 내리기 단추: 원점 = 코드 버전 button.position
    button = node('button', M(bx, 0.4 * u, 0), deck)
    button.add(lathe([(0, 0.17 * u), (0.22 * u, 0.162 * u), (0.33 * u, 0.14 * u), (0.39 * u, 0.1 * u), (0.405 * u, 0.06 * u), (0.41 * u, -0.15 * u), (0, -0.15 * u)], 32), 'roof')

    # --- 지붕·간판·조명 (위에서 볼 때 숨기는 묶음)
    roof = node('roof')
    roof.add(rbox(w + 0.04, 0.03, d + 0.04), 'white', M(0, h + 0.19 * u, 0))  # 천장판: 위에서 볼 때 숨도록 roof 에
    roofY = h + 0.2 * u
    roof.add(rbox(W + 0.24 * u, 0.42 * u, D + 0.24 * u, 0.09 * u, 3), 'roof', M(0, roofY + 0.21 * u, 0))
    roof.add(rbox(W + 0.36 * u, 0.1 * u, D + 0.36 * u, 0.045 * u, 2), 'roof', M(0, roofY + 0.46 * u, 0))
    signH, signW = 1.5 * u, W + 0.1 * u
    signY, signZ = roofY + 0.5 * u + signH / 2, d / 2 + post - 0.5 * u
    sf = signZ + 0.55 * u  # 간판 앞면
    roof.add(rbox(signW, signH, 1.1 * u, 0.06 * u, 3), 'body', M(0, signY, signZ))
    fw2, fh2 = signW - 0.4 * u, signH - 0.36 * u
    roof.add(rbox(fw2 + 0.06 * u, fh2 + 0.06 * u, 0.04, 0.03 * u), 'chrome', M(0, signY, sf + 0.01))
    roof.add(rbox(fw2, fh2, 0.05, 0.02 * u), 'dark', M(0, signY, sf + 0.02))
    sign = node('sign', M(0, signY, sf + 0.046), roof)  # 글자 면: 평면 하나, 게임이 그림을 넣는다
    sign.add(flat(rounded_rect(fw2 / 2 - 0.005, fh2 / 2 - 0.005, 0.02 * u, 2), 0), 'sign')
    sign.size = (fw2 - 0.01, fh2 - 0.01)
    # 간판 테두리 전구
    bx0, by0 = signW / 2 - 0.1 * u, signH / 2 - 0.09 * u
    per = 2 * (2 * bx0 + 2 * by0)
    nb = int(per / (0.42 * u)) // 2 * 2
    for i in range(nb):
        t_ = i / nb * per
        if t_ < 2 * bx0:
            x, y = -bx0 + t_, by0
        elif t_ < 2 * bx0 + 2 * by0:
            x, y = bx0, by0 - (t_ - 2 * bx0)
        elif t_ < 4 * bx0 + 2 * by0:
            x, y = bx0 - (t_ - 2 * bx0 - 2 * by0), -by0
        else:
            x, y = -bx0, -by0 + (t_ - 4 * bx0 - 2 * by0)
        roof.add(sphere(0.045 * u, 6, 3), 'bulb', M(x, signY + y, sf + 0.02))
    # 형광등 두 줄
    for sz in (-1, 1):
        z = sz * (d / 2 - 0.16 * u)
        roof.add(cyl(0.045 * u, w - 0.7 * u, 12, axis='x'), 'light', M(0, h + 0.09 * u, z))
        for sx in (-1, 1):
            roof.add(cyl(0.06 * u, 0.08 * u, 12, axis='x', bevel=0.01), 'chrome', M(sx * (w / 2 - 0.35 * u), h + 0.09 * u, z))
            roof.add(rbox(0.1 * u, 0.11 * u, 0.14 * u, 0.02 * u), 'steel', M(sx * (w / 2 - 0.35 * u), h + 0.15 * u, z))
        roof.add(rbox(w - 0.6 * u, 0.03, 0.2 * u, 0.01), 'white', M(0, h + 0.175 * u, z))

    # --- 레일·가로대·이동대
    rails = node('rails')
    for sx in (-1, 1):
        x = sx * (w / 2 - 0.12 * u)
        rails.add(rbox(0.16 * u, 0.03 * u, d, 0.01), 'steel', M(x, h + 0.105 * u, 0))
        rails.add(rbox(0.03 * u, 0.2 * u, d, 0.008), 'steel', M(x + sx * 0.065 * u, h + 0.02 * u, 0))
        rails.add(rbox(0.16 * u, 0.03 * u, d, 0.01), 'steel', M(x, h - 0.065 * u, 0))
        for z in (-d / 2 + 0.3 * u, d / 2 - 0.3 * u):
            rails.add(rbox(0.14 * u, 0.24 * u, 0.12 * u, 0.02 * u), 'dark', M(x + sx * 0.07 * u, h + 0.06 * u, z))
    bridge = node('bridge', M(0, h + 0.14 * u, 0))
    bridge.add(rbox(w - 0.42 * u, 0.13 * u, 0.2 * u, 0.03 * u, 2), 'steel')
    bridge.add(rbox(w - 0.5 * u, 0.03 * u, 0.24 * u, 0.01), 'steel', M(0, -0.08 * u, 0))
    for sx in (-1, 1):
        bridge.add(rbox(0.22 * u, 0.2 * u, 0.36 * u, 0.04 * u, 2), 'dark', M(sx * (w / 2 - 0.25 * u), 0, 0))
        for sz in (-1, 1):
            bridge.add(cyl(0.05 * u, 0.04 * u, 12, axis='x'), 'chrome', M(sx * (w / 2 - 0.12 * u), -0.06 * u, sz * 0.12 * u))
    trolley = node('trolley', M(0, h, 0))  # 원점 = 케이블 위 끝
    trolley.add(rbox(0.95 * u, 0.3 * u, 0.62 * u, 0.08 * u, 3), 'panel', M(0, 0.17 * u, 0))
    trolley.add(rbox(1.0 * u, 0.06 * u, 0.7 * u, 0.03 * u, 2), 'steel', M(0, 0.025 * u, 0))
    trolley.add(cyl(0.14 * u, 0.42 * u, 16, axis='x', bevel=0.02), 'dark', M(0.05 * u, 0.25 * u, -0.38 * u))
    trolley.add(cyl(0.09 * u, 0.06 * u, 16, axis='x', bevel=0.01), 'chrome', M(-0.2 * u, 0.25 * u, -0.38 * u))
    trolley.add(cyl(0.06 * u, 0.06 * u, 14, bevel=0.01), 'chrome', M(0, -0.01 * u, 0))
    for sx in (-1, 1):
        for sz in (-1, 1):
            trolley.add(cyl(0.05 * u, 0.04 * u, 12, axis='z'), 'chrome', M(sx * 0.32 * u, 0.33 * u, sz * 0.12 * u))
    for sx in (-0.3, 0.3):
        screw(trolley, sx * u, 0.32 * u, 0.312 * u, u, world=False)

    # --- 집게 (s 배율, 충돌체와 같은 자리)
    S = claw
    hr, hy = S['points'][0]
    y0 = h - S['topLen'] * s - S['cableTop'] * s
    hub = node('claw_body', M(0, y0, 0))
    hh, hrad, hround = S['hub']
    top = S['cableTop']
    prof = [(0, 0.27), (0.055, 0.27), (0.07, 0.255), (0.09, 0.238), (0.19, 0.226), (0.25, 0.214), (0.283, 0.194), (hrad + hround, 0.16),
            (hrad + hround, -0.13), (0.292, -0.178), (0.268, -0.208), (0.225, -0.224), (0, -0.226)]
    body = lathe([(r * s, y * s) for r, y in prof], 32)
    slots = []
    for a in S['angles']:
        sl = rbox(0.3 * s, 0.2 * s, 0.145 * s)
        sl.transform(M(rz=0) @ Matrix.Rotation(a, 4, 'Y') @ M(0.31 * s, -0.24 * s, 0))
        slots.append(sl)
    hub.add(boolean_diff(body, slots), 'claw_steel')
    hub.add(ring(0.292 * s, 0.306 * s, 0.11 * s, 40), 'roof', M(0, 0.04 * s, 0))
    hub.add(ring(0.296 * s, 0.304 * s, 0.012 * s, 40), 'claw_dark', M(0, -0.06 * s, 0))
    hub.add(ring(0.296 * s, 0.304 * s, 0.012 * s, 40), 'claw_dark', M(0, 0.135 * s, 0))
    hub.add(cyl(0.032 * s, 0.08 * s, 12, bevel=0.006 * s), 'claw_dark', M(0, (top - 0.035) * s, 0))
    for k in range(3):
        a = S['angles'][k] + math.pi / 3
        x, z = math.cos(a) * 0.2 * s, -math.sin(a) * 0.2 * s
        hub.add(lathe([(0, 0.012 * s), (0.016 * s, 0.008 * s), (0.02 * s, 0)], 8), 'claw_dark', M(x, 0.228 * s, z))
    for a in S['angles']:  # 경첩 핀과 너트(핀 = 관절 축)
        ax = Vector((math.sin(a), 0, math.cos(a)))
        c = Vector((math.cos(a) * hr * s, hy * s, -math.sin(a) * hr * s))
        rot = Matrix.Rotation(a, 4, 'Y') @ M(rx=math.pi / 2)
        hub.add(cyl(0.024 * s, 0.2 * s, 12), 'claw_dark', Matrix.Translation(c) @ rot)
        for k in (-1, 1):
            hub.add(cyl(0.038 * s, 0.022 * s, 6, bevel=0.004 * s), 'claw_dark', Matrix.Translation(c + ax * k * 0.1 * s) @ rot)
    fingers = []
    for i, a in enumerate(S['angles']):
        e, ax = Vector((math.cos(a), 0, -math.sin(a))), Vector((math.sin(a), 0, math.cos(a)))
        hinge = Vector((math.cos(a) * hr * s, y0 + hy * s, -math.sin(a) * hr * s))
        f = node(f'claw_finger_{i}', Matrix.Translation(hinge))
        pts = [e * (r - hr) * s + Vector((0, (y - hy) * s, 0)) for r, y in S['points']]
        path = catmull(pts, 9)
        rad = S['radius'] * s
        sec = rounded_rect(0.9 * rad, 1.05 * rad, 0.55 * rad, 3)  # 곡선 평면 안 두께 × 축 방향 폭: 충돌 캡슐(반지름 radius) 안팎 0.1배
        f.add(sweep(path, sec, ax), 'claw_steel')
        f.add(cyl(rad * 1.05, 0.13 * s, 16, bevel=0.01 * s), 'claw_steel', Matrix.Rotation(a, 4, 'Y') @ M(rx=math.pi / 2))
        # 둘째 마디 리벳
        knee = pts[1]
        for k in (-1, 1):
            f.add(cyl(0.03 * s, 0.012 * s, 10, bevel=0.003 * s), 'claw_dark', Matrix.Translation(knee + ax * k * 1.05 * rad) @ Matrix.Rotation(a, 4, 'Y') @ M(rx=math.pi / 2))
        tip = sphere(S['tip'] * s, 14, 8)
        f.add(tip, 'claw_rubber', Matrix.Translation(pts[3]))
        fingers.append(f)

    return nodes, dict(u=u, W=W, D=D, zF=zF, coin=(coinX, sy, zF), deck_at=deck_at, hub_y=y0)


# ---------------------------------------------------------------- UV·굽기·내보내기
# 따로 떼어 굽는 묶음: 움직이는 부품, 그리고 위에서 볼 때 숨는 roof·rails(덮인 자리가 검게 구워지지 않게)
MOVING = ('chute_flap', 'lever', 'button', 'bridge', 'trolley', 'claw', 'roof', 'rails')


def setup_cycles():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for dv in prefs.devices:
            dv.use = True
        sc.cycles.device = 'GPU'
    except Exception as ex:  # GPU 가 없으면 CPU 로 (느릴 뿐 결과는 같다)
        log('GPU 설정 실패, CPU 사용', ex)
    sc.cycles.use_denoising = False
    return sc


def uv_atlas(objs, scale):
    view = bpy.context.view_layer
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
        for p in ob.data.polygons:
            p.select = Mat.all[ob.data.materials[p.material_index].name.split('@')[0]].atlas
        if not ob.data.uv_layers:
            ob.data.uv_layers.new(name='UVMap')
    view.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    for ob in objs:
        k = scale.get(ob.name.split('@')[0].split('_')[0], 1.0)
        if k != 1:
            for d in ob.data.uv_layers.active.data:
                d.uv *= k
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.003, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')


def bake(mid, objs, glass, img, u, hotspots):
    sc = setup_cycles()
    sc.cycles.samples = 16
    sc.render.bake.margin = 6
    sc.render.bake.use_clear = True
    dummy = bpy.data.images.get('bake_dummy') or bpy.data.images.new('bake_dummy', 4, 4)
    used = {}
    for ob in objs:
        for mat in ob.data.materials:
            used[mat.name] = mat
    for mat in used.values():
        m = Mat.all[mat.name.split('@')[0]]
        if m.atlas:
            bake_material(mat, m, img, u, hotspots)
        else:
            t = mat.node_tree.nodes.new('ShaderNodeTexImage')
            t.image, t.name = dummy, 'bake_dummy'
            mat.node_tree.nodes.active = t
    # 움직이는 부품은 서로 멀리 떼어 놓고 구워 제 그림자만 받게 한다
    keep = {}
    for i, ob in enumerate(objs):
        base = ob.name.split('@')[0]
        grp = next((k for k, g in enumerate(MOVING) if base.startswith(g)), None)
        if grp is not None:
            keep[ob] = ob.matrix_world.copy()
            ob.matrix_world = Matrix.Translation((60 + grp * 25, 0, 0)) @ ob.matrix_world
    for ob in glass:
        ob.hide_render = True
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    t = time.time()
    bpy.ops.object.bake(type='EMIT')
    log(f'굽기 {time.time() - t:.1f}s')
    for ob, mw in keep.items():
        ob.matrix_world = mw
    for ob in glass:
        ob.hide_render = False
    for mat in used.values():
        m = Mat.all[mat.name.split('@')[0]]
        if m.atlas:
            final_material(mat, m, img)
        else:
            mat.node_tree.nodes.remove(mat.node_tree.nodes['bake_dummy'])
    img.pack()


def clear(mid):
    coll = bpy.data.collections.get(f'machine@{mid}')
    if coll:
        for ob in list(coll.objects):
            data = ob.data
            bpy.data.objects.remove(ob)
            if data is not None and data.users == 0:
                bpy.data.meshes.remove(data)
        bpy.data.collections.remove(coll)
    for mat in [m for m in bpy.data.materials if m.name.endswith(f'@{mid}')]:
        bpy.data.materials.remove(mat)
    img = bpy.data.images.get(f'atlas@{mid}')
    if img:
        bpy.data.images.remove(img)


def export(mid, coll):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{mid}.glb')
    renamed = []
    for d in list(coll.objects) + [m for m in bpy.data.materials if m.name.endswith(f'@{mid}')]:
        renamed.append((d, d.name))
        d.name = d.name.split('@')[0]
    bpy.ops.object.select_all(action='DESELECT')
    for ob in coll.objects:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                              export_image_format='WEBP', export_image_quality=80,
                              export_cameras=False, export_lights=False, export_extras=False, export_animations=False,
                              export_materials='EXPORT', export_texcoords=True, export_normals=True)
    for d, name in renamed:
        d.name = name
    return path


def save_blend():
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)


def make(mid):
    global FONT
    machines, claw, chute = read_values()
    m = machines[mid]
    if os.path.exists(BLEND):
        bpy.ops.wm.open_mainfile(filepath=BLEND)
    else:
        for ob in list(bpy.data.objects):
            bpy.data.objects.remove(ob)
    clear(mid)
    FONT = bpy.data.fonts.get('Jua Regular') or bpy.data.fonts.load(sorted(glob.glob(os.path.join(ROOT, 'lib', 'font', 'Jua*.woff2')))[0])
    define_materials(m['colors'])
    nodes, info = build_machine(mid, m, claw, chute)
    log('모양', len(nodes), '노드')
    coll = bpy.data.collections.new(f'machine@{mid}')
    bpy.context.scene.collection.children.link(coll)
    for other in bpy.context.scene.collection.children:  # 다른 기계는 렌더·굽기에서 뺀다
        other.hide_render = other is not coll
    root = bpy.data.objects.new(f'machine@{mid}', None)
    coll.objects.link(root)
    obs = {}
    for name, n in nodes.items():
        parent = obs[n.parent.name] if n.parent else root
        obs[name] = n.build(coll, mid, parent)
    bpy.context.view_layer.update()
    sme = obs['sign'].data  # 간판 면 UV(GLB 기준 왼쪽 아래 0,0)
    uvl = sme.uv_layers.new(name='UVMap')
    sw, sh = nodes['sign'].size
    for lp in sme.loops:
        co = sme.vertices[lp.vertex_index].co  # Blender 지역 좌표: x, z 가 간판 면
        uvl.data[lp.index].uv = (co.x / sw + 0.5, 0.5 - co.z / sh)  # glTF 가 v 를 뒤집어 three PlaneGeometry 와 같은 UV 가 된다
    fme = obs['floor'].data  # 바닥 UV: 1 = 모눈 한 칸(1.6u), 기계 원점 기준
    ful = fme.uv_layers.new(name='UVMap')
    for lp in fme.loops:
        co = fme.vertices[lp.vertex_index].co
        ful.data[lp.index].uv = (co.x / (1.6 * info['u']), co.y / (1.6 * info['u']))
    glass = [o for k, o in obs.items() if k.startswith('glass')]
    u = info['u']
    w = m['w']
    d = m['d']
    gt = 0.03
    for name, box in (('glass_front', ((w + 0.12, m['h'] + 0.1, gt), (0, m['h'] / 2, d / 2 + gt / 2))),
                      ('glass_left', ((gt, m['h'] + 0.1, d + 0.12), (-w / 2 - gt / 2, m['h'] / 2, 0))),
                      ('glass_right', ((gt, m['h'] + 0.1, d + 0.12), (w / 2 + gt / 2, m['h'] / 2, 0)))):
        n = Node(name)
        n.add(rbox(*box[0], 0.004), 'glass', M(*box[1]))
        ob = n.build(coll, mid, root)
        obs[name] = ob
        glass.append(ob)
    atlas_objs = [o for o in obs.values() if any(Mat.all[mt.name.split('@')[0]].atlas for mt in o.data.materials)]
    t = time.time()
    uv_atlas(atlas_objs, {'claw': 3.0, 'deck': 1.5, 'lever': 2.0, 'button': 2.0, 'roof': 1.2, 'trolley': 1.5})
    log(f'UV {time.time() - t:.1f}s')
    img = bpy.data.images.new(f'atlas@{mid}', ATLAS, ATLAS)
    da = info['deck_at']
    front_edge = C @ (da @ Vector((0, 0.2 * u, 1.0 * u)))
    hotspots = {
        'ground': -5.6, 'ray_center': m['h'] * 0.22,
        'hands': [(tuple(C @ Vector(info['coin'])), 0.6 * u, 0.22), (tuple(front_edge), 1.0 * u, 0.12),
                  (tuple(C @ (da @ Vector((0.35 * u, 0.25 * u, 0)))), 0.7 * u, 0.15), (tuple(C @ (da @ Vector((2.05 * u, 0.25 * u, 0)))), 0.7 * u, 0.15)],
    }
    bake(mid, atlas_objs, glass, img, u, hotspots)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs.values())
    path = export(mid, coll)
    save_blend()
    log(f'{mid}: 삼각형 {tris}, {os.path.getsize(path) / 1024:.0f} KB → {os.path.relpath(path, ROOT)}')
    log('노드', ', '.join(sorted(k for k in obs)))


def preview(mid, out):
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    sc = setup_cycles()
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 900, 1200
    sc.view_settings.view_transform = 'Standard'
    for c in sc.collection.children:
        c.hide_render = c.name != f'machine@{mid}'
    world = bpy.data.worlds.new('pv')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = lin('#cfe9e4')
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    sc.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.2
    sun.data.angle = 0.2
    sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 70
    os.makedirs(out, exist_ok=True)
    for name, loc, look in (('front', (0, -42, 3.5), (0, 0, 1.6)), ('oblique', (-22, -34, 9), (0, 0, 1.4)), ('claw', (-1.5, -6, 5.8), (0, 0, 4.6))):
        cam.location = loc
        cam.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(out, f'{mid}_{name}.png')
        bpy.ops.render.render(write_still=True)
        log('렌더', sc.render.filepath)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if args and args[0] == 'preview':
        preview(args[1], args[2])
    elif args and args[0] in ('small', 'mid', 'big'):
        make(args[0])
    else:
        print(__doc__)

# Blender 인형 파이프라인

손으로 만들었거나 받은 모델을 넣는 방법은 [doc/GLB_만들기.md](../../doc/GLB_만들기.md).

Blender 버전 게임(`blender/`)의 인형 GLB 를 만든다. 코드 버전(`js/plush.js`)은 그대로 둔다.
첫 인형은 꽁범이(`kkongbeom.py`). 나머지 19종은 종 파일만 쓴다. (같은 폴더의 `machine.py` 는 다른 작업이다.)

## 파일

| 파일 | 내용 |
|---|---|
| `plushlib.py` | 공통 파이프라인: 조각 합치기, 솜 부풀리기, 봉제선, 주름, 자수, 딱딱한 장식, 로우폴리 두 단계, UV, 베이크, GLB, 미리보기 |
| `<id>.py` | 종별 내용만: 조각, 덧댄 천, 장식, 얼굴 자수, 몇 가지 값 |
| `species_template.py` | 빈 틀과 짧은 설명 |
| `from_dolls.mjs` | `js/dolls.js` 의 그 종 parts·patches·face 를 종 파일 초안으로 바꾼다 |
| `build.py` | 여러 종을 한 번에 뽑는다. 실패한 종만 다시 뽑을 수도 있다. 자동 점검도 한다 |
| `<id>.blend` | 작업 파일(커밋 제외, 스크립트로 다시 만든다). 객체: `shell_raw`, `shell`, `high`, `hard_hi*`/`hard_lo*`, `<id>`(기계 안), `<id>_near`(확대) |
| `../../models/dolls/<id>.glb`, `<id>_near.glb` | 결과: 기계 안용(15k), 가챠·도감 확대용(약 20k) |
| `../../test/model.html` | 점검 페이지(게임에서 링크하지 않음): 왼쪽 코드, 오른쪽 GLB. 확대 화면은 `_near` 를 쓴다. `?id=<id>`, `&row=0/1/2`(정면·옆·뒤 중 한 줄), `&pick=code/blender`, `&far`(기계 안 거리), `&col`(충돌체). 콘솔에서 `bench(30)` 은 30마리를 그리는 비용 |
| `../../lib/three/loaders/GLTFLoader.js`, `../../lib/three/utils/{BufferGeometryUtils,SkeletonUtils}.js` | npm `three@0.188.0`(벤더 three r188 과 같은 버전) `examples/jsm` 에서 수정 없이 복사했다 |

## 한 종 만드는 순서

프로젝트 루트에서 실행한다. Blender 는 항상 `-b --factory-startup` 으로 띄운다(`build.py` 가 그렇게 한다).

1. **초안**: `node tools/blender/from_dolls.mjs <id> --write` 를 돌리면 `tools/blender/<id>.py` 가 생긴다. 이미 있으면 멈춘다.
   - 부품 하나가 조각 하나가 된다(`p<번호>_<종류>`).
   - box·cyl 은 타원체로 근사한다. `rot` 은 무시한다.
   - 결정·딱딱한 원뿔은 `hard` 의 crystal 이 된다. 눈·코·입·무늬 천은 `face()` 에 들어간다.
   - `height` 와 `face_panels` 는 어림값이다.
2. **다듬기**(대부분의 시간이 여기에 든다):
   - 같은 천 한 장이어야 할 부품(머리+볼, 몸통 둘 등)은 한 조각으로 묶는다. 한 조각 안의 도형끼리는 매끈하게 이어진다. 조각끼리 만나는 곳은 봉제선이 된다.
   - 굽은 꼬리·뿔은 `L.tube(점들, t0, t1)` 로 바꾼다. 색이 바뀌는 끝은 `L.tube(점들, 0.8, 1)` 로 따로 뺀 조각으로 만든다.
   - 조각마다 `seam`(주둥이·꼬리 끝은 0.4~0.7)과 `toes=1` 을 정한다. 덧댄 천은 `appliques` 로 넣는다.
   - 장식 `shape` 를 고른다. 충돌체가 있는 장식은 `js/dolls.js` 의 a→b 길이·굵기에 맞춘다.
   - 얼굴: `D.eye/brow/nose/mouth`. 아래 "얼굴 도구"를 본다.
   - `height` = 천 조각(panels)의 y 범위. 장식(hard)이 위·아래로 튀어나온 종은 그 부분을 뺀다. 넣으면 몸이 그만큼 부풀어 커진다(돌탑이 새싹, 톡별이 돌기에서 겪음).
3. **뽑기**: `python3 tools/blender/build.py <id>`(shape 약 5초, detail 약 10초, bake 약 1.5~2.5분). 기계로 잴 수 있는 기준(재질 2, 1MB, 삼각형 수)은 여기서 바로 확인한다.
4. **보기**:
   - Blender 미리보기: `$B -b --factory-startup --python tools/blender/<id>.py -- preview high <폴더>`. 정면·옆·뒤·얼굴·얼굴 60° 를 약 20초에 뽑는다. `low`·`near` 로 바꾸면 로우폴리를 본다.
   - 브라우저: `test/model.html?id=<id>` 에서 코드 버전과 함께 보고, `&col` 로 충돌체를 본다.
5. 아래 점검표를 통과할 때까지 2~4를 되풀이한다. 다듬은 것만 다시 뽑으려면 `--from detail` 또는 `--from bake` 를 쓴다.

한 종에 드는 시간: 초안 1초, 다듬기와 비평 몇 차례(한 번에 shape~bake 약 2~3분), 미리보기 20초.

### 합격 기준 점검표

- [ ] 정면·옆·뒤·확대(`_near`)에서 각진 곳이 없다: 발끝, 귀끝, 꼬리, 머리 위
- [ ] 속성이 한눈에 읽힌다: 결정·불꽃·잎 같은 표지가 기계 안 거리(`&far`)에서도 보인다
- [ ] 옆(60°)에서도 눈이 보인다(얼굴 투영이 머리를 감싼다)
- [ ] 충돌체(`&col`)와 겉모양이 0.05 이상 어긋나지 않는다(충돌체는 `js/dolls.js` 값을 그대로 쓴다)
- [ ] 기계 안 `<id>.glb` 400KB 이하(목표 350KB 안팎), 확대 `<id>_near.glb` 700KB 이하(목표 600KB 안팎). `build.py` 가 확인한다
- [ ] 인형당 그리기 호출 2회(몸 1 + 털 껍질 1). GLB 가 메시·재질 하나면 저절로 맞는다. `test/model.html` 아래 글자로 본다
- [ ] 콘솔 오류 0, 흰 털에 회색 긁힘·얼룩이 없다(확대 화면에서 본다)

## 여러 종 한꺼번에, 여러 에이전트 동시에

```sh
python3 tools/blender/build.py kkongbeom sallang     # 지정한 종
python3 tools/blender/build.py --all                 # 종 파일 전부
python3 tools/blender/build.py --failed              # 지난번에 실패한 종만 다시
python3 tools/blender/build.py --from bake <id>      # 앞 단계를 건너뛴다
```

- 상태는 `.build.json` 에 남는다(종별 ok, 실패 단계, 오류 끝부분, 걸린 시간). 로그는 `<시스템 임시폴더>/plush/<id>/build.log` 에 쓴다.
- 종별로 나뉘는 파일: `<id>.blend`, `.<id>.stamp`, `models/dolls/<id>*.glb`, 미리보기 기본 폴더 `<임시폴더>/plush/<id>/preview`. Blender 내부 임시 파일(`bpy.app.tempdir`)은 프로세스마다 따로 생긴다.
- `bake`·`preview` 는 `tools/blender/.gpu.lock` 을 `flock` 으로 잡는다. 그래서 GPU 를 쓰는 단계는 한 번에 하나씩만 돈다. 나머지는 기다린 뒤 이어서 돈다(`waited for lock` 로그). 프로세스가 죽으면 잠금은 OS 가 풀어 준다. shape·detail 은 CPU 만 쓰므로 함께 돌아도 된다.
- 다른 에이전트의 종 파일은 고치지 않는다. 공통 수정은 `plushlib.py` 에서 하고, 하면 모든 종을 `--all` 로 다시 뽑는다.
- 저장 규칙:
  - `.blend1` 백업은 남기지 않는다.
  - 누가 `<id>.blend` 를 Blender 에서 고쳐 저장했으면(`.<id>.stamp` 와 시각·크기가 다르면) 덮어쓰지 않는다. 대신 `<id>_YYYYMMDD_HHMMSS.blend` 로 저장하고 로그에 남긴다.
- 실험용 환경 변수:
  - `PLUSH_BLEND`·`PLUSH_GLB`: 다른 경로에 쓴다.
  - `PLUSH_LOD=far|near`: 그 단계만 굽는다.
  - `PLUSH_FACE=sassy`: 꽁범이의 표정 시안.
  - `PLUSH_CLOTH`: cloth 실험용.
- `PLUSH_DEBUG=<폴더>`: 원본 굽기 결과 PNG 를 남긴다.
- `PLUSH_THREADS`(기본 4): Blender CPU 스레드 수.

## 종 파일 쓰는 법

- 조각: `('E', 중심, 반지름xyz)` 타원체, `('C', a, b, r1, r2, 납작함)` 캡슐, `L.tube([(x,y,z,r)…], t0, t1)` Catmull-Rom 굽은 관(캡슐 여러 개). 좌표는 `js/dolls.js` 와 같다.
- 조각 옵션:
  - `seam` 0~1: 봉제선 깊이 배율. 얕을수록 덜 오므라든다.
  - `toes=1`: 발가락 홈 두 줄. 발 반지름에 비례하고 폭은 0.014.
  - `pin`: cloth 를 켰을 때만 쓴다.
- `appliques`: `dict(panel, a, b, r1, r2, color, kind='felt')` 는 부피 없이 덧댄 천이다. 정면 2D 둥근 원뿔로 그 조각 앞면에만 붙는다.
- `hard`: `dict(shape, at=(뿌리, 방향, 길이, 굵기, 비틀기), color, deep=뿌리 쪽 색, bend, sides, points, inner, span, kind='satin')`. 털 없는 장식이다.
  - `crystal`: 각진 결정
  - `horn`: 둥근 뿔(`bend` 로 휜다)
  - `leaf`: 납작한 잎
  - `star`: `points`, `inner`
  - `ring`: 도넛
  - `moon`: 초승달(`span`)
  - `star`·`ring`·`moon` 은 `at=(중심, 앞 방향, 두께, 반지름, 비틀기)` 로 읽는다.
- `back_seam`: 뒤 가운데 솔기를 넣을 조각. `face_panels`: 얼굴 자수가 찍힐 조각.

### 얼굴 도구 (`L.Decal`)

머리를 감싼 원통 투영이다. 좌표 `u = radius·atan2(x, z−cz)`, `v = y` 이고, 정면 근처에서는 코드 버전의 x, y 와 같다. 그래서 옆으로 돌려도 눈이 머리 곡면을 따라 보인다. `cz`·`radius` 는 머리 중심 z·반지름에 맞춘다.

- `D.eye(cx, cy, w, h, tilt, sx, iris=L.iris('#3fb9e0'), pupil, shine, lash, lid, lid_angle, skin)`: 큰 자수 눈이다.
  - `lid` 0~0.4 는 눈꺼풀이 덮는 정도다.
  - `lid_angle`: −는 안쪽이 내려가 화난 눈, +는 바깥쪽이 내려가 새침하거나 시큰둥한 눈이다.
  - `skin` 은 눈꺼풀 색(몸 색)이다.
  - 꽁범이 새침 시안은 `lid=0.3, lid_angle=0.18` 이다.
- `D.brow(cx, cy, w, angle, arch, thick, sx)`: 눈썹. `D.nose(cx, cy, w, h, color)`: 코.
- `D.mouth(kind, cx, cy, w, fang)`: 입. `kind` 는 `cat`(ω), `smile`, `flat`, `pout`, `open`(속·혀, `fang=1` 이면 송곳니)이다.
- 낮은 단계: `D.ell`, `D.path`, `D.put(d, 색, emb=True 자수 / False 무늬 천)`.

## GLB 규칙 (고정)

- 파일: `models/dolls/<id>.glb`(기계 안), `models/dolls/<id>_near.glb`(가챠·도감 확대). 둘 다 노드·메시 이름은 `<id>` 다.
- 원점·크기·방향: 코드 버전과 같다. 위 +y, 얼굴 +z. 높이는 천 조각의 y 범위에 맞춘다(장식이 튀어나오지 않으면 코드 버전 바운딩 박스와 같다). 코드 (x, y, z) 는 Blender (x, −z, y) 이고, glTF 내보내기가 Y-up 으로 되돌린다.
- 메시 하나, 재질 하나(이름 `fur`). 털을 안 심는 곳(자수·펠트·새틴)은 정점 속성 `_FUR = 0` 으로 가른다. 게임(`js/plush.js` `coatOf`)이 `_fur > 0` 인 면에만 털 껍질을 그린다. 거칠기 차이는 ORM 텍스처의 G 채널에 넣는다.
- 정점 속성 `_FUR`(GLTFLoader 에서는 `_fur`): 털 길이 0~1. 0 은 털 없음, 1 은 최대. 봉제선 위에서는 짧다(`1 − seam_fur·봉제선`). 털 없는 면에 닿는 정점은 0 이다.
- 텍스처 3장: 색(AO 곱함), 탄젠트 노멀(OpenGL), ORM(R=1, G=거칠기, B=0). 1024 로 굽고, 기계 안은 512·확대는 1024 로 줄여 WebP(`EXT_texture_webp`, 품질 75)로 저장한다.
- 정점 양자화 `KHR_mesh_quantization`(디코더 필요 없음, 벤더 GLTFLoader 가 바로 읽음): 노멀 int8, UV uint16, `_FUR` uint8, 위치 int16, 모두 정규화. 위치는 중심·반폭으로 ±1 에 맞추고 그 중심·반폭을 메시 노드의 translation·scale 에 둔다(오차 약 1e-5). `models.js` 의 `partsOf` 가 `applyMatrix4` 전에 Float32 로 푼다. meshopt·Draco 는 쓰지 않는다(디코더 파일이 더 필요). `quantize()` 가 내보낸 뒤 GLB 를 고쳐 쓴다.
- 예산: 기계 안 15k 삼각형 이하, 확대 약 20k.

### 더 줄이려면 (결정 필요)

꽁범이 기계 안 GLB 442KB 의 내역: 위치 123KB, 인덱스 84KB, 노멀·UV·`_FUR` 각 41KB, 텍스처 3장 약 120KB.
- 위치 int16: 적용됨(약 55KB 줄었다).
- `EXT_meshopt_compression`(gltfpack): 디코더 JS 약 20KB 를 한 번 받는다. 기하가 3~4배 줄어 기계 안 약 250KB 로 예상된다.
- Draco: 디코더 wasm+js 약 400KB 를 한 번 받는다. 기하가 약 8배 줄어 약 180KB 로 예상된다.

## 제작 방식과 이유

1. **shape**:
   - 조각마다 타원체·캡슐 메시를 만들어 합친 뒤 voxel remesh(0.013) 한다.
   - Smooth 를 걸고, 같은 조각 안에서 도형끼리 만나 생긴 골은 vertex group Smooth(`crease_fill` 25회)로 메운다. 볼·머리처럼 같은 천인데 골이 지던 문제를 이렇게 막았다.
   - 조각 거리장(numpy)으로 정점마다 조각, 봉제선 무게, 주름 무게, 색을 매긴다.
2. **detail**:
   - 높이를 맞추고 Subdivision 1단(하이폴리 약 19만 정점)을 건다.
   - 법선 방향 변위 하나에 모두 담는다: 솜 부풀림(+`pillow`) − 봉제선 골(`groove`·seam^1.2) + 봉제선 옆 잔주름 + 솜 뭉침.
   - 얼굴 자수는 numpy 로 그린 감싼 투영 그림이다. 셰이더 속성 `duv` 로 읽고, 높이는 범프로 준다.
   - 장식은 crease 를 준 모양에 Subdivision 3단(로우폴리용은 1단)을 건다.
3. **bake**(두 단계 각각):
   - Decimate 무게 = `1 − curve_keep·max(곡률, 얼굴)`. 곡률이 큰 곳(발끝·귀끝·꼬리·머리 위)과 얼굴에 삼각형이 남는다.
   - 재질 경계를 2번 잘게 나누고, Shrinkwrap 한 뒤 장식 로우폴리와 합친다.
   - 면마다 털·털 없음을 판정한다(자수 둘레 `bare_ring` 0.012 는 털 없음).
   - Smart UV(72°) → 얼굴 섬 2.2배 → Pack(여백 0.012).
   - Cycles 로 노멀·색·AO(64샘플)·보조(봉제선·거칠기)를 굽는다.
   - 색 = 색 × (ao_floor + (1−ao_floor)·AO, 5점 평균 2회) × (1 − seam_dark·봉제선).

## 시도했다가 버린 것

- **cloth 압력 시뮬레이션으로 솜 넣기**: 오목한 곳에 복근 같은 잔구김이 남았다(shrink 0 이어도). 해석적 부풀림으로 바꿨다. cloth 는 `cloth.frames>0` 일 때만 돈다.
- **정면 평면 투영 얼굴**: 옆에서 눈이 늘어나거나 사라졌다. 머리를 감싼 원통 투영으로 바꿨다.
- **재질 4개(fur/thread/felt/satin)**: 인형당 그리기 4~5회였다(30마리 140회). 2개(fur/bare)로 줄여도 3회였다. 재질 1개 + `_FUR` 로 바꿔 2회가 됐다.
- **굽는 동안 shell·다른 단계 로우폴리를 켜 둠**: 이것들이 하이폴리의 봉제선 골을 덮어 AO 가 톱니 모양으로 까맣게 빠졌다. 털 끝에서는 때 묻은 회색 얼룩(눈 옆·볼 아래·앞다리·꼬리 끝)으로 보였다. 굽는 동안 `low`·`high`·`hard_hi` 외에는 렌더에서 끄고, `low` 의 광선 가시성도 끈다. 확인은 `PLUSH_DEBUG=<폴더>` 로 원본 굽기 결과(color·ao·aux·normal PNG)를 본다.
- **곡률을 보지 않는 Decimate**: 발끝·귀끝·꼬리·머리 위가 각졌다. 곡률 무게와 확대용 `_near` 단계를 더했다.
- **꼬리를 캡슐 3개로**: 굽은 파이프 같았고 마디가 얼룩졌다. `tube()` 한 줄기 곡선으로 바꾸고 끝만 따로 뺀 조각으로 했다.
- AO 를 0.55·0.1 로 약하게 해서 얼룩을 가리려 했다: 가려지지 않고 골만 흐려졌다. 원인은 위의 가림이었다. 고친 뒤 0.42·0.22.
- **UV Smart 60°, 여백 0.004**: 털 끝에 이웃 섬 색(파랑·하늘색)이 묻었다. 72°·0.012 로 바꿨다.
- 주둥이를 큰 별도 조각으로 만들면 코처럼 튀어나온다. 작게 하고 seam 0.45.
- 몸 흰색 `#e9edf6` 은 털 껍질에서 하얗게 날아간다. `#d3d9e8` 로 바꿨다.
- 생성 이미지를 `pack()` 만 하면 다시 열 때 검게 된다. EXR·PNG 로 저장한 뒤 pack 한다.
- Decimate vertex group 은 "무게 0 = 줄이지 않음" 이다. 지킬 곳의 무게를 낮게 준다.

## 품질을 좌우하는 값

| 값 | 기본 | 범위·영향 |
|---|---|---|
| `voxel` | 0.013 | 0.01~0.016. 작을수록 무겁다 |
| `pillow` | 0.014 | 0.008~0.02. 크면 공처럼 부푼다 |
| `groove` | 0.011 | 0.006~0.014. 봉제선 골 깊이 |
| `seam_width` | 0.026 | 0.015~0.04. 봉제선 골 폭 |
| `crease_fill` | 25 | 0~40. 한 조각 안 도형 사이의 골을 메우는 정도 |
| `lumps` | 0.0025 | 0~0.004. 크면 울퉁불퉁하다 |
| `curve_keep` | 0.75 | 0.5~0.9. 높을수록 곡면에 삼각형을 더 남긴다 |
| `tris`, `tris_near` | 15000, 22000 | 크기를 넘으면 낮춘다(기하가 크기의 대부분) |
| `decimate_share` | 0.7 | 예산 중 몸 몫. 나머지는 재질 경계 세분에 쓴다 |
| `bare_ring` | 0.012 | 0.006~0.02. 작으면 눈 둘레 털에 자수 색이 묻는다 |
| `ao_floor`, `seam_dark` | 0.42, 0.22 | 낮출수록(seam_dark 는 높일수록) 골이 진하다 |
| `seam_fur` | 0.7 | 봉제선 위 `_FUR` 감소량 |
| `face_texel`, `uv_angle` | 2.2, 72 | 얼굴 UV 배율, UV 섬 각도 |
| `tex`, `tex_far`, `tex_near`, `webp` | 1024, 512, 1024, 75 | 굽는 크기, 저장 크기, WebP 품질 |

## 현재 상태

- 꽁범이:
  - `kkongbeom.glb` 14,434 삼각형, 386KB
  - `kkongbeom_near.glb` 20,242 삼각형, 677KB
  - `yeondal.glb` 14,966 삼각형, 368KB / `yeondal_near.glb` 21,242 삼각형, 648KB
  - 둘 다 메시·재질 하나(`fur`), `_FUR`, `KHR_mesh_quantization`, WebP 3장(기계 안 512, 확대 1024)
  - 30마리 그리기 60회(코드 버전과 같다). 프레임 22.9ms(코드 17.2ms, 다른 작업이 도는 중에 잰 값)
- 충돌체와 다른 곳:
  - 등 결정 둘은 충돌체와 맞는다.
  - 꼬리 끝 가운데 결정의 충돌체 위끝이 겉모양보다 약 0.05 위로 나간다.
  - 엉덩이 충돌체가 옆으로 약 0.02~0.03 나온다.
  - 꼬리 끝 양옆 결정은 장식이라 충돌체가 없다(코드 버전과 같다).
- 용량 목표(기계 안 350KB·확대 600KB)에는 아직 못 미친다. 위 "더 줄이려면" 중 하나를 정해야 한다.
- 소유: `plushlib.py`·`build.py`·이 README·`kkongbeom.py` 는 파이프라인 담당만 고친다. 종 담당은 `<id>.py` 만 쓰고, 공통에 필요한 것은 보고한다. 최종 굽기는 파이프라인 담당이 `build.py --all` 로 한다.

## 공통 도구에 더한 것
- 도형 `('B', 중심, 반너비xyz, 둥글기, 회전)` 둥근 상자, `('Y', 중심, 반지름, 반높이, 둥글기, 회전)` 둥근 원통(z축). `dolls.js` 의 box·cyl 값을 그대로 넣는다. 회전은 three.js 와 같은 오일러 xyz. `from_dolls.mjs` 도 이것으로 옮긴다.
- 조각 `kind`: 'felt'·'satin' 이면 그 조각 전체가 털 없는 천(돌탑이의 돌마다 다른 천).
- `appliques`: `shape='diamond'`(at, r=(가로, 세로 반대각선)), `side=-1` 이면 뒷면에 붙는다. 길이 0(`a == b`)이면 점 거리(예전엔 NaN 으로 하이폴리가 사라졌다).
- 장식 `L.pebble(c, r, color, …)`: 털 없는 펠트 조약돌(꾸륵돌에서 가져옴).
- 장식 `candy`(별사탕 돌기·막대): 곧은 원뿔 + 둥근 끝. `at=(뿌리, 방향, 뿌리~끝 길이, 뿌리 굵기, 0)`, `inner` = 끝/뿌리 굵기 비. 코드 버전 원뿔(ra, rb)과 같은 자리.
- 기존 종 표정: `L.dolls_face(D, FACE, skin=얼굴색)` 이 `js/dolls.js` 의 `face` 값(눈 보통·wide·closed·wink·star·glow·lid·lash, 눈썹, 볼, 코, 콧구멍, 입 모든 type)을 같은 자리·크기로 자수한다. 기존 10종은 이것을 써서 표정을 바꾸지 않는다. `tall` 눈은 아직 없다.
- `appliques` 윤곽: `shape` = ellipse(기본, at·r)·diamond·moss·star·label, 줄무늬 bolt·swirl·wave(dolls.js 와 같은 ribbon). `stitch='#색'` 이면 0.87 배 안쪽에 0.05 간격 홈질. `L.label((x, y))` 는 뒷면 상표(흰 천 + 짙은 실, dolls.js `label`, 기본 (0.2, -0.42)).
- 미리보기(`preview`) 정면·옆·뒤는 모델 크기에 맞춰 화각을 넓힌다(키 큰 종의 꼭대기가 잘리지 않게).
- 로우폴리: 털/털 없음 경계를 잘게 나눈 뒤 예산을 넘으면 더 줄여 최대 세 번 다시 한다(털 없는 조각이 많은 종).
- 굽기에서 빛이 고폴리에 닿지 못한 텍셀(aux B=0)은 이웃 평균으로 채운다(`fill_missed`). 귀 뿌리처럼 로우폴리와 고폴리가 멀리 떨어진 곳의 검은 점을 막는다.
- 장식 면 방향은 만든 뒤 `recalc_face_normals` 로 바깥을 보게 한다. 별(축을 바꿔 만듦)·고리·초승달은 감김이 뒤집혀 있어 AO 가 안쪽을 보고 0 에 가깝게 구워졌다. 게임에서 새틴이 어두운 황갈색(노랑 × 약 0.6)으로 나오던 원인이다. 금속 채널(ORM B)은 새틴 텍셀에서 0.003 이라 원인이 아니었다(브라우저에서 metalness 0, normalMap 없음, 털 껍질 숨김을 하나씩 해 봐도 그대로였다).
- 굽기: 광선이 맞은 점(하이폴리 위치)과 굽는 점(로우폴리 위치)이 0.025 보다 멀면 골 건너편 조각에 맞은 것으로 보고 이웃으로 채운다(`hit_dist`). 골을 따라 생기던 검은 톱니 점선 대책.
- 용량: `export` 가 한도(400KB·700KB, 1000 바이트 단위)를 넘으면 WebP 품질을 8씩 58 까지 낮추고, 그래도 넘으면 텍스처를 7/8 로 줄여 다시 쓴다(세 번까지).
- 얼굴 그림 바탕 번짐: 그림 경계 바깥 텍셀에 가장자리 색을 밀어 넣어 흰 바탕이 섞이지 않게 한다(종 파일에서 바탕을 칠할 필요 없음).
- `appliques`: `line=((x0, y0), (x1, y1))` 박음질 한 줄, `above=y` 그 아래는 칠하지 않음(발에 가린 곳). `L.back_stitch(tint)` 는 dolls.js 등 솔기(seam 이 false 가 아닌 종).
- 장식 `lo_level`: 로우폴리 나눔 단계(기본 1). 장식이 많은 종(톡별이 돌기 20개)은 0.

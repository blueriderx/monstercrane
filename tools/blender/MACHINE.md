# Blender 기계 (꼬마·보통·왕)

Blender 버전 게임의 뽑기 기계 GLB 3종을 만든다. 코드 버전(`js/scene.js` 가 코드로 짓는 기계)은 그대로 둔다.
원본은 `tools/blender/machine.py` 하나, 결과는 `models/machine/<id>.glb`.

## 다시 만들기

프로젝트 루트에서. Blender 창은 필요 없다. 항상 `-b --factory-startup`.
다른 작업도 Blender(GPU)를 쓰므로 **한 번에 하나만** 돌린다(같이 돌면 굽기가 1분 → 6분).

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
$B -b --factory-startup --python tools/blender/machine.py -- mid     # 한 종: 짓기 + UV + 굽기 + GLB + .blend 저장, 약 80초
$B -b --factory-startup --python tools/blender/machine.py -- small
$B -b --factory-startup --python tools/blender/machine.py -- big
$B -b --factory-startup --python tools/blender/machine.py -- preview mid <출력폴더>   # Cycles 미리보기(정면·비스듬히·집게)
```

- 읽는 값: `data/machines.json`(id, s, w, d, h, colors, sign) — 기계 치수는 여기만 바꾼다. `js/sim.js`(CLAW_SHAPE, 구멍 `chuteOf`, 칸막이 두께, 허브 충돌체, `topLen`) — 정규식으로 읽으므로 그 줄 모양을 바꾸면 스크립트가 멈추며 어느 값을 못 찾았는지 알려 준다.
- `tools/blender/machine.blend`: 3종이 컬렉션 `machine@small|mid|big` 로 함께 들어 있다. 한 종을 다시 만들면 그 컬렉션만 갈아 끼운다. 이름 충돌을 피하려고 Blender 안에서는 `cabinet@mid` 처럼 `@id` 가 붙고, 내보낼 때만 떼어 낸다.
- 첫 Cycles 굽기는 Metal 커널 컴파일로 몇 분 더 걸린다(한 번뿐).
- 점검: `test/machine.html`(아래).

## GLB 규칙 (게임 연결은 이것만 보면 된다)

좌표는 `js/scene.js` 의 기계 그룹 `G` 와 같다: x 오른쪽, y 위, z 앞(유리 쪽), 유리 상자 바닥 y = 0, 땅 y = −5.6.
루트 노드 `machine` 은 원점·회전 없음. 아래 `u = w / 8.3`(보통 기계 = 1), `post = 0.34u`, `s` 는 인형·집게 배율.

| 노드 | 움직임 | 원점(쉼 자세) | 게임에서 |
|---|---|---|---|
| `cabinet` | 고정 | 0 | 몸통·기둥·뒷판·구멍·나오는 곳 테·관리 문·동전 넣는 곳·스티커. 뒷판 문구 그림(연필·삼각자·지우개·클립·수첩·별·동그라미)은 단색 평면 메시로, 앞면이 충돌체 면(z = −d/2)보다 0.0015 뒤에 있다 |
| `floor` | 고정 | 0 | 바닥 두 판(윗면 y = 0, 구멍 자리만 빔). 크기 = w × d. 재질 `floor` 는 256px 모눈 타일(텍스처 `grid`, 반복, UV 1 = 1.6u). 게임은 조준 표시 셰이더(`withAim`)를 입힌다 |
| `glass_front` `glass_left` `glass_right` | 고정 | 0 | 재질 `glass`. **안쪽 면이 충돌체 면(z = d/2, x = ±w/2)과 같은 자리**, 두께 0.03 은 바깥쪽 |
| `glass_partition` | 고정 | 0 | 구멍 칸막이, 재질 `glass_acrylic`. 두께 = 충돌체 두께(2·0.05s), 높이 = `wall` |
| `chute_flap` | x축 회전 | 경첩: (나오는 곳 가운데 x, 창 위 끝, d/2 + 0.06) | 재질 `glass_flap`. `rotation.x = 0` 닫힘, 음수면 바깥으로 열림(−1.1 까지 부딪힘 없음). 코드 버전에는 없는 부품 |
| `deck` | 고정 | (0, −0.66u, d/2 + post + 0.95u), `rotation.x = 0.2` | 조작대. 코드 버전 `deck` 그룹과 같은 변환 |
| `deck/lever` | 기울기 | deck 기준 (0.35u, 0.24u, 0) = 기울기 축 | 코드와 같게 `rotation.set(z * 0.38, 0, -x * 0.38)` |
| `deck/button` | y 이동 | deck 기준 (2.05u, 0.4u, 0) = 코드 `button.position` | 누르면 `position.y -= 0.13u` |
| `roof` | 고정 | 0 | 지붕·간판 틀·전구·형광등·천장판. **위에서 볼 때 숨긴다** |
| `roof/sign` | 고정 | 간판 글자 면 가운데 | 평면 하나, 재질 `sign`. UV 는 three `PlaneGeometry` 와 같다(왼쪽 아래 0,0) → 기본 `CanvasTexture`(flipY 그대로)를 `map` 에 넣으면 바로 선다. 크기는 아래 표 |
| `rails` | 고정 | 0 | 양옆 레일. 위에서 볼 때 숨긴다 |
| `bridge` | z 이동 | (0, h + 0.14u, 0) | `position.z = car.z`. 위에서 볼 때 숨긴다 |
| `trolley` | x·z 이동 | (0, h, 0) = 케이블 위 끝 | `position.x = car.x`, `position.z = car.z`. 위에서 볼 때 숨긴다 |
| `claw_body` | 물리 | 허브 몸체 중심 (0, h − 0.35s − cableTop·s, 0) | Rapier `hub` 몸체의 위치·회전을 그대로 복사. 케이블 묶는 점은 지역 (0, cableTop·s, 0) |
| `claw_finger_0..2` | 물리 | 경첩(관절 축 위의 점) | Rapier 발가락 몸체의 위치·회전을 그대로 복사. 모양은 각도 0(= `CLAW_SHAPE.points` 자세)으로 구워져 있다. 순서 = `CLAW_SHAPE.angles` 순서(0: 뒤, 1·2: 앞 양옆) |

- 관절 축: 발가락 i 의 각 a = `CLAW_SHAPE.angles[i]` 일 때 축 = (sin a, 0, cos a), +각도가 바깥으로 벌어짐. 열림 0.42, 한계 −0.17 ~ 0.5. 점검 화면은 `quaternion.setFromAxisAngle(축, 각)` 으로 돌린다.
- 케이블은 GLB 에 없다. 게임의 스프링 케이블을 쓴다(trolley 원점 → claw_body 의 cableTop 점).
- 게임이 쓰는 필수 노드: cabinet, floor, roof, rails, bridge, trolley, lever, button, claw_body, claw_finger_0~2. 하나라도 없거나 floor 크기가 설정 w/d 와 3% 넘게 다르면 코드 기계로 대신한다. 나머지(glass_*, glass_partition, chute_flap, deck, sign)는 있으면 쓴다.

### 재질

| 이름 | 뜻 |
|---|---|
| `body` `roof` `panel` | **칠 재질**. 색 = glTF baseColorFactor(= machines.json 의 colors.body/roof/panel), 텍스처 = 음영(AO)·사용감만 담은 회색조. 게임은 `material.color.set(설정 색)` 만 하면 된다. 지붕색은 받침·레버 공·단추·집게 띠·동전 반환 단추에도 쓰인다 |
| `sign` | 간판 글자 면. 게임이 간판 그림(글자·줄무늬)을 `map` 으로 넣는다 |
| `glass` `glass_acrylic` `glass_flap` | 유리·아크릴. 반투명(BLEND). 게임이 바꿔 낄 수 있게 이름만 나눴다. `depthWrite = false`, `renderOrder` 를 올려 쓴다 |
| `light` `bulb` | 형광등·간판 전구(자체 발광) |
| `art_*` | 뒷판 문구 그림 단색(코드 버전 색을 바탕색 쪽으로 35% 옅게). 텍스처 없이 모양이 메시라 어느 해상도에서도 또렷하다. `art_shadow` 는 그림자 |
| `ink` | 작은 글자(이동·내리기·100원·인형 나오는 곳). 글자 자체가 메시라 또렷하다. 이동·내리기는 조작대 앞에 앞으로 기운 흰 이름판(쐐기) 위에 있다(판에 눕히면 기본 시점에서 위아래로 눌려 안 읽혔다) |
| 나머지(`floor` `back` `chrome` `steel` `dark` `rubber` `well` `mint` `white` `sticker*` `claw_*`) | 색까지 구운 아틀라스를 쓴다 |

- 텍스처: 모눈 타일(256px)과 기계마다 2048px WebP 한 장(`EXT_texture_webp`, 벤더 GLTFLoader 가 바로 읽음). 아틀라스 재질이 모두 같은 그림을 나눠 쓴다. 굽기 결과가 기계 치수마다 달라 3종이 나눠 쓸 수 있는 텍스처는 없다(유리·발광·글자 재질은 텍스처 없음).
- 정점 색·morph·사용자 속성 없음. 압축 확장(Draco·meshopt·KTX2) 없음.

### 크기 (현재)

| id | 파일 | 삼각형 |
|---|---|---|
| small | 1377 KB | 31117 |
| mid | 1374 KB | 31117 |
| big | 1329 KB | 29822 |

## 점검 화면 `test/machine.html`

게임에서 링크하지 않는다. 왼쪽 코드 버전(`Stage.setMachine` 그대로), 오른쪽 GLB. 같은 거리·조명(게임 배경).
- 단추: 기계 3종, 나란히/한쪽만, 정면·비스듬히·집게 확대·위에서(roof·rails·bridge·trolley 숨김), 집게 각·케이블 길이·이동대·레버·단추·덮개 슬라이더, 충돌체 선.
- 충돌체 선은 `js/sim.js` 의 `Sim` 을 실제로 만들어 Rapier 충돌체를 그린다(파랑 = 고정, 빨강 = 집게). 집게 것은 각 몸체 노드의 자식이라 슬라이더를 따라 움직인다.
- URL: `?id=mid&mode=side|code|blender&view=front|oblique|claw|top&open=0.42&len=2&col`.
- 자동 캡처: 콘솔에서 `await snap({ view: 'claw', mode: 'blender' })` → PNG data URL. 창이 가려진 브라우저는 requestAnimationFrame 이 거의 멈춰 스크린샷이 안 될 때가 있어 만든 것.

## 만드는 방식

1. **모양**: bmesh 로 둥근 상자(베벨 2~3단)·회전체·밀어낸 단면을 코드 좌표로 짓고 노드별로 합친다. 몸통은 상자에서 구멍과 나오는 곳 터널을 EXACT 불리언으로 파낸다(파낸 면은 `well` 재질). 집게 몸체도 회전체에서 발가락 홈 셋을 불리언으로 판다.
   집게 발은 `CLAW_SHAPE.points` 를 지나는 centripetal Catmull-Rom(코드 버전 three `CatmullRomCurve3` 와 같은 곡선)을 따라 둥근 사각 단면(곡선 평면 안 0.9r × 축 방향 1.05r, r = 충돌 캡슐 반지름)을 민 것, 끝 고무는 충돌 공과 같은 반지름의 구.
   작은 글자는 Jua(`lib/font/Jua*.woff2`)로 만든 평면 글자 메시.
2. **법선**: 50° 넘는 모서리만 날카롭게, 나머지는 Weighted Normal(면적). 넓은 면은 평평하고 베벨은 둥글게, 정점은 적게.
3. **UV**: 아틀라스 재질 면만 Smart UV(66°) → 섬 크기 고르게 → 집게 3배·레버/단추 2배·조작대 1.5배 → Pack(오목 모양).
4. **굽기**: Cycles EMIT 한 번. 재질마다 셰이더가 `색 × AO × 손때` 를 내보낸다. 칠 재질은 색 대신 흰색(음영만).
   - AO: 거리 0.8u, `floor + (1−floor)·AO^1.4`(구멍 안은 floor 를 올려 너무 검지 않게).
   - 모서리 벗겨짐: Bevel 노드 법선과 실제 법선의 차이(모서리) × 잡음, 아래쪽일수록 많이. 칠 재질은 색을 모르므로 어둡게만(0.42).
   - 손때: 잡음 얼룩, 땅 가까운 곳, 동전 넣는 곳·조작대 앞 모서리·레버·단추 둘레.
   - 무늬: 뒷판 햇살 — 셰이더로 그려 굽는다. 바닥 모눈은 따로 타일.
   - 움직이는 부품과 roof·rails 는 굽는 동안 멀리 떼어 놓아 제 그림자만 받게 한다. 유리는 굽기에서 뺀다.
5. **내보내기**: glTF(GLB), Y-up, WebP 80.

## 시도했다가 버린 것

- **간판 글자를 3D 메시로**(Jua 외곽선 굵힌 보라 뒤판 + 크림 앞판): 또렷했지만 관리 화면에서 간판 글자를 바꿀 수 있어야 해서 뺐다. 이제 `sign` 평면에 게임이 그린다.
- **색까지 구운 칠**: 관리 화면에서 색을 바꿀 수 없어 칠 재질은 음영만 굽도록 바꿨다. 그 대가로 벗겨진 곳에 회색 바탕을 못 보이고 어둡게만 한다.
- **스프링 케이블 메시 + morph target(늘어남)**: 게임이 자기 스프링을 쓰기로 해서 용량(약 2k 삼각형)을 아끼려고 뺐다.
- **날카로운 모서리 38°, 법선 보정 없음**: 베벨 한 단(45°)마다 정점이 갈라져 정점 44k, 2.1MB. → 50° + Weighted Normal 로 같은 모양에 1.3MB.
- **지붕을 제자리에 둔 채 굽기**: 지붕에 덮인 유리 상자 윗테가 검게 구워져 "위에서 보기"에서 검은 띠로 보였다 → roof·rails 를 떼어 굽는다.
- **구멍 벽을 따로 얇은 상자로**: 불리언이 판 면과 겹쳐 깜빡임 → 불리언 면을 그대로 쓰고, 바닥판과 몸통 윗면 사이 틈만 띠로 막는다.
- **바닥 모눈을 아틀라스에 굽기**: 바닥이 아틀라스에서 작은 섬이라 줄이 흐릿했다 → 작은 타일을 반복.
- **조작대 글자를 판에 눕히기**: 기본 시점에서 판이 거의 옆으로 보여 받침이 뭉갰다 → 앞으로 기운 이름판.
- **유리 상자 윗테 고무를 통짜 판으로**: 구멍 위까지 덮어 구멍이 검게 보였다 → 둘레 띠 넷.
- **뒷판 색종이 조각을 Voronoi 로 굽기**: 아틀라스 해상도에서 번진 얼룩으로 보였다 → 별·동그라미 평면 메시.
- **천장판을 cabinet 에**: 위에서 볼 때 통째로 가렸다 → roof 로.

## 현재 상태와 남은 일

- 완료: 3종 GLB, `machine.blend`, 점검 화면. 노드 이름은 게임 연결(`js/scene.js` `#wearShell`)과 맞춘 그대로.
- 못 한 것·약한 곳:
  - 집게 발은 둥근 막대에 가깝다. 진짜 납작 철판 모양으로 하면 충돌 캡슐(둥근 막대)과 어긋나서 지금 단면을 골랐다.
  - 노멀 맵 없음. 눌린 철판·이음새는 실제 모양과 AO 로만 낸다. 가까이 보면 나사·글자 외에는 미세한 표면 결이 없다.
  - 벗겨짐·손때는 은은한 편(깨끗한 문방구 기계 느낌을 지키려고). 더 보이게 하려면 `bake_material` 의 `chip` 문턱(0.24)·`grime` 값을 바꾼다.
  - 칠 재질의 사용감은 어두운 얼룩뿐(색을 모르므로).
  - 뒷판 햇살 경계는 아틀라스에 구워져 문구 그림보다 조금 부드럽다.
- 남은 일: 게임에서 `chute_flap` 을 인형이 나올 때 열기(선택), 유리 재질 교체(게임 쪽).

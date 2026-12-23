# 몬스터 뽑기: 코드 안내

결정과 이유, 이어서 할 일은 [doc/인수인계.md](doc/인수인계.md). 실패하고 알아낸 것은 [doc/개발기록.md](doc/개발기록.md). 관리 화면 설계는 [doc/관리화면_설계.md](doc/관리화면_설계.md).

## 명령
```sh
python3 -m http.server 5178                     # 게임 http://localhost:5178/ · 관리 http://localhost:5178/admin/ (빌드 없음)
node admin/test.mjs                             # 관리 화면의 DOM 없는 부분(합치기·깨진 저장값·파일 검사·zip)
node test/sim.mjs                               # 켜진 기계 모두 + 불변 조건
node test/sim.mjs mid 16                        # 기계 하나, 배치 16개(96회)
node test/sim.mjs species [몬스터 id] [배치 수]    # 한 종으로만 채워 난이도 확인. --machine small
node test/sim.mjs rules                         # 불변 조건과 데이터 검사만
#   --data <폴더> 그 폴더의 json으로, --json 결과를 한 줄 JSON으로
```
점검 화면(게임에서 링크하지 않음): `test/dolls.html?from=0&n=5&close`, `test/reveal.html?id=kkongbeom`.

## 데이터 흐름
`data/*.json` → `js/data.js`(검사, `MONSTERS`·`MACHINES`) → `sim.js`(물리) · `scene.js`(그림) · `main.js`(화면).
- 이름·속성·설명·등장 비중·기계·배경은 JSON에만 있다. 기본 몬스터의 **모양과 충돌체**는 `js/dolls.js`에 있다.
- `MACHINES`의 각 기계에는 `species`(나올 몬스터), `look`(배경), `turnSeconds`·`shakes`(한 판 흔들기 횟수, 0이면 단추·키 안내·도움말 문구가 없다)가 붙어 있다. `new Sim(machine, seed)`는 이것만 본다.
- `data/game.json`: 기본 버전 `default`, 처음 열 기계 `machine`, 플레이어의 "기계 바꾸기" 허용 `choose`(지금 false: 단추와 고르기 창이 없다). 파일이 없거나 깨지면 `code`, `mid`, `false`.
- 버전은 주소의 `?version=code|blender` → `default` 순서로 `main.js` 첫머리에서 한 번 정한다. 미리보기도 같은 주소 값을 쓴다.
- `machines[].kinds`: 한 판에 넣는 종류 수(기본 9). 판마다 `sim.js`의 `#choose`가 비중대로 골라, 여러 판을 하면 20종이 고르게 나온다. 희귀 비중은 종류 수와 상관없이 그대로다.
- `parse*`는 관리 화면과 `js/custom.js`도 쓴다. DOM·three·파일 접근을 넣지 않는다.
- 관리 화면(`admin/`, 서버 없음)에서 저장한 설정은 그 브라우저의 IndexedDB에 바꾼 항목만 들어간다. `main.js`는 `localStorage`의 `monstercrane.custom` 표시가 있을 때만 `js/custom.js`를 불러 공개 데이터 위에 덮는다. 검사에 걸리면 원래 설정으로 연다. 표시가 없으면 요청이 늘지 않는다(`rules`의 미리 받기 검사에서 custom.js는 뺀다).
- 숫자 범위는 `LIMITS` 한 곳. 게임·관리 화면 입력칸·테스트가 같이 쓴다.

## 두 언어
- 화면과 3D 글자는 모두 `js/lang.js`의 `TEXT{ko,en}`에 있다. `index.html`은 `data-t`(글자)·`data-label`(aria-label) 키만 적는다. 몬스터·기계 이름은 `data/*.json`의 `en` 칸.
- 언어는 `?lang=ko|en` → 저장값 `monstercrane.lang` → 브라우저 첫 언어(ko면 한국어, 그 밖은 영어) 순서로 한 번 정하고, 바꾸면 새로고침한다.
- Blender 기계는 한국어 글자가 모델에 들어 있다. 영어일 때는 `scene.js`의 `relabel`이 그 메시를 숨기고 판으로 덮는다.

## 처음 불러오는 순서
- 코드 모양으로 먼저 시작하고, 놀 수 있게 된 뒤 `dressUp`이 이 판에 든 종의 GLB만 받는다. 인형은 0.12초에 한 종씩, 기계는 채우는 중이나 조준 전에 한 번에 바뀐다. 코드 모양이 없는 추가 몬스터만 `ready`로 먼저 기다린다.
- `js/`나 `lib/`의 import를 바꾸면 `index.html`의 `modulepreload` 목록도 맞춘다. 빠지면 파일을 차례로 받아 느려진다. `node test/sim.mjs rules`가 어긋난 줄을 알려 준다.
- 새 `models/dolls/<id>.glb`를 넣으면 `js/dolls.js`의 `NO_MODEL`에서 그 id를 뺀다. 남아 있으면 게임이 그 모델을 받지 않는다. 이것도 `rules`가 알린다.
- 셰이더는 `stage.compile`로 그리기 전에 뒤에서 컴파일한다. 작은 창의 `insetTarget`은 화면과 색 형식이 같아야 한다. 다르면 셰이더가 두 벌이 된다.
- `lib/rapier/rapier.mjs`는 원본에서 wasm을 `rapier.wasm`으로 떼어 낸 것이다(파일 머리 주석). 판올림할 때 다시 떼어 낸다.

## 인형 모양을 바꿔 끼우는 곳
`js/plush.js`의 `plushMesh(species, skins, close)` **하나**다. `js/models.js`의 `dollModels`에 그 종의 GLB가 있으면 GLB, 없으면 `dolls.js` 모양을 쓴다.
- 추가 몬스터가 실패하면 그 종만 빠지고, blender 버전의 기본 몬스터가 실패하면 코드 모양으로 남는다.
- GLB에 정점 속성 `_FUR`(0~1)가 있으면 그 값이 털 길이다. 0인 삼각형에는 털 껍질을 만들지 않는다. 메시 하나·재질 하나면 인형당 그리기 2회(바탕 + 털).
- `_FUR`가 없으면 재질 이름이 `fur`인 곳에만 심는다. 그런 이름도 없고 `fur: true`면 전체에 심는다(눈까지 덮으니 재질을 나누는 편이 좋다).
- 확대용 `models/dolls/<id>_near.glb`는 가챠에서만 쓴다. `award`가 뽑은 순간 `loadNear`로 받기 시작하고, `reveal.js`는 기다리지 않고 기계용으로 시작해 오면 바꿔 낀 뒤 닫을 때 버린다. 파일이 없으면 기계용 그대로. 도감 목록은 기계용으로 찍는다.
- GLB는 모두 `loadGlb`를 거친다. 한꺼번에 5개까지, 404가 아닌 실패는 두 번 더. 그래도 못 받은 인형은 코드 모양으로 두고 다음에 필요할 때 다시 받는다. 도감은 뽑은 적 있는 종만 받는다. 404만 "없음"으로 기억한다.
- 기계는 `scene.js`의 `#wearShell`이 바꿔 입힌다. `machines.json`의 `model`이 null이면 버전에 맞춤, `"code"`면 항상 코드 기계, 경로면 그 GLB다. 코드로 기계를 다 지은 뒤 GLB의 노드를 이름으로 찾아 레버·단추·집게로 쓰고, 판정용 공과 스프링 케이블은 코드 것을 남긴다. 노드가 빠지거나 바닥 크기가 다르면 코드 기계로 남는다. 위에서 볼 때 가리는 부품은 GLB의 `roof` 노드에 있어야 한다.
- `blender/index.html`은 `../?version=blender`로 보내는 입구다. 화면은 `index.html` 하나다. 점수·도감은 버전마다 따로 저장한다.
- 코드 버전은 GLB를 쓰는 항목이 없으면 `GLTFLoader`도 받지 않는다.

## 몬스터 추가
- GLB로: 관리 화면에서 넣고 게임 탭의 "설정 파일 내려받기"로 받은 zip을 게임 폴더에 푼다. 손으로 할 때는 `models/custom/<id>.glb`를 넣고 `data/monsters.json`에 `model`과 `colliders`를 적는다.
- 코드로: `js/dolls.js`에 `{ id, tint, ink, parts, patches, face }`를 더하고 `data/monsters.json`에 이름·속성·설명·비중을 적는다. 좌표는 얼굴 +z, 위 +y, 키 약 1.6. 충돌체는 부품에서 저절로 나온다.
- 둘 다 `node test/sim.mjs species <id> 8`로 15% 넘게 뽑히는지 본다.

## 물리 조절
- 성공률은 기계의 `grip`으로 맞춘다. 올리면 오르고, 0이면 거의 못 뽑는다. 보통·왕은 0.55쯤부터 천천히 오른다. 48회는 ±7%p쯤 흔들리니 값을 정할 때는 배치 16개(96회)로 본다. 목표 35~65%.
- 발가락에는 중력을 주지 않는다(`setGravityScale(0)`). 되돌리면 제 무게로 오므라들어 `grip`이 듣지 않는다. `rules`의 "힘 0" 검사가 이것을 지킨다.
- 종 하나만 너무 쉬우면 `heft`(무게 배수)나 돌기 부품의 `firm`(충돌체를 앞부분만)을 쓴다. 마찰은 거의 듣지 않는다.
- 추가 몬스터는 `grab`(0.5~2, 기본 1)으로 맞춘다. 매끈한 모양은 걸릴 데가 없어 기본 몬스터의 두 배 마찰에서 출발한다.
- 인형 수 한계는 `data.js`의 `roomFor`. 더미가 올라간 집게에 닿지 않는 수다.
- 채우는 동안 집게는 인형과 부딪히지 않는다. 되돌리면 시작부터 집게에 인형이 걸려 있는 판이 나온다.
- 말린 귀·고리는 발가락이 걸려 빠지지 않는다. `chain`의 `loose`로 끝마디 충돌을 뺀다.
- 무게·힘은 배율 `s`에 맞춰 `s**3`, `s**4`로 커진다. 새 힘을 넣을 때 이 비례를 지킨다.
- 인형을 집게에 붙이거나 난수로 성공을 정하지 않는다.
- 고정 간격 1/120초. 한 프레임에 0.05초까지만 따라잡는다. 늘리면 느린 기기에서 계산이 밀린다.
- 흔들기(`sim.shake()`)는 기계 가속도의 반대 관성력(질량 비례)을 인형·집게에 주는 것뿐이다. 세기는 `sim.js`의 `SHAKE`(가속도 G 배수 범위). 방향·힘은 판 씨앗의 흔들기 전용 난수열에서 나오고 가속도·`sway`는 `+ - * /`와 `Math.sqrt`로만 계산한다(같은 씨앗이면 어느 브라우저에서나 같은 흔들림). 다른 난수열이나 수학 함수를 섞지 않는다. 세기를 바꾸면 `node test/sim.mjs <기계> 16 --shake`로 성공률을 본다. 화면은 `sim.sway`만큼 기계(`cabinet`)·인형·조준 고리를 옮겨 그리고, 시점 떨림(`stage.jolt`)은 모션 줄이기면 없다.

## 건드리면 깨지기 쉬운 곳
- `plush.js` 털 알파: three 기본 `alphaToCoverage` 식으로 되돌리면 털이 모래처럼 뚫린다. 직접 계산한 식을 유지한다.
- `plush.js` 셰이더 문자열에 `${}`를 쓸 때는 백틱. 따옴표면 컴파일이 실패하고 털이 조용히 사라진다.
- 털은 레이어 2, 지붕·간판은 레이어 1. 위에서 볼 때와 작은 창은 이 레이어를 끈다.
- `aimSpot`(조준 고리)은 모든 인형이 나눠 쓴다. 가챠·도감처럼 기계 밖에서 그릴 때는 `uAimOn`을 0으로.
- `scene.js`의 부속 크기는 `unitOf(m)`(폭 비례)에서 나온다. 숫자를 박으면 다른 기계에서 어긋난다.
- 카메라는 `#mainBox`가 정한 상자를 `#box` 요소 자리에 맞춘다. HUD를 옮기면 CSS의 `#box` 칸만 보면 된다. 화면 높이 480 미만이면 간판을 덜 보인다.
- 세로 태블릿은 비율로 배치가 갈린다(`max-aspect-ratio: 4/5`). 더 길쭉하면 조작이 아래 한 줄, 아니면 기계 양옆. 고치면 768x1024, 656x759, 975x1128에서 인형 나오는 곳이 가리지 않는지 본다.
- 저장 키 `monstercrane.v1`, `monstercrane.blender.v1`과 몬스터 `id`는 바꾸지 않는다. 바꾸면 도감이 끊긴다.

## 확인할 때
- 모듈은 브라우저가 기억한다. 고친 뒤 강력 새로고침.
- 뒤에 있는 탭은 `requestAnimationFrame`이 멈춘다. 게임이 멎은 것처럼 보이면 탭부터 앞으로.
- 콘솔에서 `(await import('/js/main.js')).sim`으로 살아 있는 상태를 볼 수 있다.

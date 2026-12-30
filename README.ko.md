# 몬스터 뽑기

[English](README.md) | **한국어**

**바로 하기: [한국어](https://blueriderx.github.io/monstercrane/?lang=ko) | [English](https://blueriderx.github.io/monstercrane/?lang=en)**

![뜨끔이부터 톡별이까지, 몬스터 뽑기의 봉제 몬스터 20종](doc/monsters.jpg)

브라우저에서 하는 3D 인형뽑기 게임. 봉제 몬스터 20종을 집게로 집어 구멍에 떨어뜨린다. 당첨은 난수가 아니라 집게와 인형의 접촉·마찰로만 정해진다.

## 하는 법
- 이동: 화면 레버, 기계의 빨간 레버, 방향키 또는 WASD
- 내리기: 내리기 버튼, 기계의 빨간 단추, 스페이스
- 흔들기: 흔들기 버튼 또는 `X`, 한 판에 2번(관리 화면에서 정하고 0이면 없음). 방향과 세기는 매번 무작위이고, 흔들면 시간이 흐르기 시작한다.
- 시점: 화면 끌기, 두 손가락 또는 휠로 확대, `C`로 위에서 보기
- 처음 움직인 뒤 30초가 지나면 집게가 저절로 내려간다.

기계는 꼬마·보통·왕 인형 세 가지고 점수가 다르다. 어느 기계로 열지, 플레이어가 기계를 바꿀 수 있는지는 관리 화면에서 정한다(지금은 보통 인형으로 고정). 점수와 도감은 이 브라우저에만 저장된다.

## 실행
설치나 빌드가 필요 없다. 파일을 직접 열면 동작하지 않으니 아무 정적 서버로 폴더를 연다.

```sh
python3 -m http.server 5178
```

- http://localhost:5178/ 게임
- http://localhost:5178/blender/ Blender로 만든 인형과 기계(아직 없는 모델은 코드로 만든 것으로 나온다)
- http://localhost:5178/admin/ 관리 화면(공개 주소 + `admin/` 도 같다). 누구나 몬스터·기계·배경·게임 설정을 바꾸고 GLB 모델·배경 그림을 넣을 수 있다. 저장하면 그 브라우저에만 남고(IndexedDB), 그 브라우저의 게임에 바로 쓰인다. "처음으로"는 원래 설정으로 돌린다(점수·도감은 그대로). 모두에게 반영하려면 게임 탭에서 설정 파일을 내려받아 커밋한다. 직접 만든 모델을 넣는 방법은 [doc/GLB_만들기.md](doc/GLB_만들기.md).

## 테스트
```sh
node test/sim.mjs            # 기계별 성공률과 불변 조건
node test/sim.mjs species    # 몬스터별 성공률
node admin/test.mjs          # 관리 화면: 저장한 변경 합치기, 깨진 저장값, 파일 검사
```

코드 구조와 고칠 때 주의할 점은 [CLAUDE.md](CLAUDE.md)에 있다.

## Claude Code로 만들었다
이 게임은 Anthropic의 코딩 에이전트 [Claude Code](https://claude.com/claude-code)로 만들었다. 사람이 대화로 방향을 정하고 디자인을 결정하고 결과를 확인했으며, 실제 작업은 Claude Code가 했다.

- **코드**: 집게 물리, 화면, 관리 화면, 테스트
- **몬스터와 기계**: 코드로 만들거나, Blender를 백그라운드로 돌리는 파이썬 스크립트로 만들었다([tools/blender](tools/blender)). 이미지·3D 모델 생성 AI는 쓰지 않았다.
- **배경음악**: 코드로 합성했다. 효과음은 Kenney의 것이다.
- **확인**: 만드는 에이전트와 검수하는 에이전트를 나눠, 실제 브라우저에서 해 보고 집기 시뮬레이션을 수백 번 돌려 성공률을 맞췄다.

## 후원
| 카카오페이 | 토스 |
|---|---|
| <img src="doc/support-kakao.jpg" width="180" alt="카카오페이 후원 QR 코드"> | <img src="doc/support-toss.jpg" width="180" alt="토스 후원 QR 코드"> |

휴대폰에서는 [카카오페이 링크](https://qr.kakaopay.com/2810060111426499510029069c402730)를 누르세요.

## 출처와 라이선스
| 대상 | 라이선스 |
|---|---|
| [Three.js](https://threejs.org) 0.188.0 | MIT, `lib/three/LICENSE` |
| [Rapier](https://rapier.rs) 0.21.0 | Apache 2.0, `lib/rapier/LICENSE` |
| [Jua](https://fonts.google.com/specimen/Jua) 글꼴 | SIL OFL 1.1, `lib/font/OFL.txt` |
| [Kenney](https://www.kenney.nl) 효과음 | CC0 1.0, `assets/sfx/CREDITS.md` |

게임 코드는 [0BSD](LICENSE)다. 출처를 밝히지 않아도 어떤 목적으로든 쓰고, 고치고, 팔고, 다시 배포할 수 있다. 위 표의 라이브러리·글꼴·효과음은 각자의 라이선스를 따른다.

몬스터, 기계, 배경, 배경음악은 이 게임을 위해 새로 만들었다. 배경과 배경음악은 [CC0 1.0](LICENSE-ASSETS)이다.

**자유롭게 쓸 수 없는 것:** 몬스터 캐릭터(이름·디자인·설명)와 `models/`의 3D 모델. 모든 권리를 보유한다. 캐릭터의 모양이 코드나 데이터(`js/dolls.js`, `tools/blender/`, `data/monsters.json`)로 적혀 있어도 0BSD에 포함되지 않는다. 이 코드로 만든 것을 공개하려면 캐릭터를 자기 것으로 바꿔야 한다.

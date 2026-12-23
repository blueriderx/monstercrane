// 화면 글자. 언어를 한 번 정하고 두 언어의 문구를 한곳에 둔다. 몬스터·기계 이름은 data/*.json의 en에 있다.
// 정하는 순서: 주소의 ?lang=ko|en → 도움말에서 고른 값 → 브라우저 첫 언어가 한국어면 한국어, 나머지는 영어.
const KEY = 'monstercrane.lang';

/** 두 언어의 키가 같아야 한다(node test/sim.mjs rules가 본다). */
export const TEXT = {
  ko: {
    title: '몬스터 뽑기', points: '점', seconds: '초', timeLeft: '남은 시간', total: '모두',
    boot: '기계에 불 켜는 중', loadingDolls: (n, all) => `인형 가져오는 중 ${n}/${all}`, waiting: '미리보기 값을 기다리는 중',
    canvas: '인형이 쌓인 뽑기 기계. 끌면 돌려 볼 수 있어요.', change: '기계\n바꾸기',
    joystick: '집게 움직이기 레버', dragKey: '끌기', lookAround: '돌려 보기', shake: '흔들기', shakeLeft: (n) => `흔들기, ${n}번 남음`, shakeHelp: '흔들기로 인형을 움직여 봐요. 어느 쪽으로 얼마나 흔들릴지는 매번 달라요.', topView: '위에서 보기', frontView: '앞에서 보기',
    drop: '내리기', move: '움직이기', arrows: '방향키', space: '스페이스',
    soundOff: '소리 끄기', soundOn: '소리 켜기',
    helpBtn: '하는 법 보기', aim: '자리 잡기', aimTouch: '레버를 밀어', aimMouse: '방향키나 기계의 레버로', aimRest: '집게를 옮겨요. 빨간 동그라미가 집게가 닿을 자리예요.',
    dropHelp: '동그라미가 인형 몸통 한가운데에 오면 내리기를 눌러요. 30초가 지나면 저절로 내려가요.', keep: '챙기기', keepHelp: '구멍까지 떨어뜨리지 않고 가면 내 인형! 화면을 끌면 기계를 돌려 보고, 벌리거나 휠을 굴리면 크게 봐요. 두 번 누르면 처음대로. 작은 창은 끌어서 옮길 수 있어요.', start: '뽑으러 가기', language: '언어',
    state: { filling: '인형을 채우고 있어요', ready: '레버로 자리를 잡아요', lower: '집게가 내려가요', close: '꼭 붙잡는 중', lift: '살살 올리는 중', carry: '구멍으로 옮기는 중', release: '집게를 여는 중' },
    held: '잡았다! 떨어지지 마라', slip: '앗, 미끄러졌다', lost: '들었는데 놓쳤어요. 몸통 한가운데를 더 노려 봐요', empty: '빈손이에요. 빨간 동그라미를 인형 가운데에 맞춰 봐요', refill: '다 뽑았어요! 새 인형을 채울게요', busy: '이번 판이 끝나면 바꿀 수 있어요',
    machines: '어떤 기계에서 뽑을까요?', versions: '다른 인형으로 할까요?', inside: (n) => `${n}마리가 들어 있어요`, gain: (n) => `${n}점`, stay: '지금 기계 계속하기', toCode: '처음 버전 인형으로 하기', toBlender: 'Blender로 만든 인형으로 하기',
    dex: '도감', dexSum: (all, met) => `${all}종 가운데 ${met}종을 뽑았어요.`, rare: '드묾', unmet: '아직 못 만남', caught: (n) => `(${n}마리)`, back: '기계로 돌아가기',
    result: '뽑은 인형', skip: '누르면 바로 보기', fresh: '새 친구!', nth: (n) => `${n}마리째`, stars: (n) => `별 3개 중 ${n}개`, again: '계속 뽑기', toDex: '도감 보기',
    live: (name, element, rare, count, gain, total) => `${name}, ${element} 속성${rare ? ', 드문 몬스터' : ''}. ${count === 1 ? '새 친구예요.' : `지금까지 ${count}마리.`} ${gain}점을 얻어 모두 ${total}점.`,
    elements: { 불: '불', 물: '물', 풀: '풀', 전기: '전기', 얼음: '얼음', 바위: '바위', 바람: '바람', 소리: '소리', 달: '달', 별: '별' },
    signs: { chute: '인형 나오는 곳', coin: '100원', move: '이동', drop: '내리기', list: '준비물', items: ['색종이 열 장', '딱풀 하나', '용기 조금'] },
    failed: '기계를 켜지 못했어요', retry: '다시 열기',
    errors: {
      page: '화면을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.', files: '필요한 파일을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.',
      dataMissing: '게임 데이터를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.', dataBroken: '게임 데이터가 깨져서 기계를 켤 수 없어요. data 폴더의 파일을 확인해 주세요.', noMachine: '켜진 기계가 없어요. 기계와 몬스터를 하나 이상 켜 주세요.',
      noModels: '이 기계에 넣을 몬스터 모델을 하나도 읽지 못했어요. 관리 화면에서 모델을 확인해 주세요.', webgl: '이 브라우저에서 3D 화면(WebGL)을 쓸 수 없어요. 하드웨어 가속을 켜거나 다른 브라우저로 열어 주세요.', graphics: '그래픽 연결이 끊겼어요. 다시 열면 점수와 도감은 그대로 있어요.',
    },
  },
  en: {
    title: 'Monster Crane', points: ' pts', seconds: 's', timeLeft: 'Time left', total: 'Total',
    boot: 'Switching on the machine', loadingDolls: (n, all) => `Loading plushies ${n}/${all}`, waiting: 'Waiting for preview data',
    canvas: 'A claw machine full of plushies. Drag to look around it.', change: 'Change\nmachine',
    joystick: 'Lever that moves the claw', dragKey: 'Drag', lookAround: 'Look around', shake: 'Shake', shakeLeft: (n) => `Shake, ${n} left`, shakeHelp: 'Shake the machine to nudge the plushies. Which way and how hard changes every time.', topView: 'Top view', frontView: 'Front view',
    drop: 'Drop', move: 'Move', arrows: 'Arrows', space: 'Space',
    soundOff: 'Turn sound off', soundOn: 'Turn sound on',
    helpBtn: 'How to play', aim: 'Aim', aimTouch: 'Push the lever', aimMouse: 'Use the arrow keys or the lever on the machine', aimRest: 'to move the claw. The red circle shows where it will land.',
    dropHelp: 'Line the circle up with the middle of a plushie and press Drop. After 30 seconds the claw goes down by itself.', keep: 'Take it home', keepHelp: 'If the claw holds on all the way to the chute, the plushie is yours! Drag the screen to look around the machine, and pinch or scroll to zoom. Tap twice to reset. Drag the small window to move it.', start: 'Start playing', language: 'Language',
    state: { filling: 'Filling up with plushies', ready: 'Move the claw into place', lower: 'Going down', close: 'Grabbing tight', lift: 'Easy does it', carry: 'Heading for the chute', release: 'Letting go' },
    held: 'Got one! Hold on', slip: 'Oh no, it slipped', lost: 'So close! It slipped out. Aim for the middle of the body', empty: 'Nothing this time. Line the red circle up with the middle of a plushie', refill: 'You got them all! Here comes a new batch', busy: 'You can change machines after this turn',
    machines: 'Pick a machine', versions: 'Try other plushies?', inside: (n) => `${n} plushies inside`, gain: (n) => `${n} pts`, stay: 'Stay on this one', toCode: 'Play with the original plushies', toBlender: 'Play with the Blender plushies',
    dex: 'Album', dexSum: (all, met) => `You have met ${met} of ${all} monsters.`, rare: 'Rare', unmet: 'Not met yet', caught: (n) => `(caught ${n})`, back: 'Back to the machine',
    result: 'Your prize', skip: 'Tap to skip', fresh: 'New friend!', nth: (n) => `You have ${n}`, stars: (n) => `${n} of 3 stars`, again: 'Play again', toDex: 'Open album',
    live: (name, element, rare, count, gain, total) => `${name}, ${element} element${rare ? ', rare' : ''}. ${count === 1 ? 'A new friend.' : `You have ${count} now.`} ${gain} points, ${total} in total.`,
    elements: { 불: 'Fire', 물: 'Water', 풀: 'Leaf', 전기: 'Spark', 얼음: 'Ice', 바위: 'Stone', 바람: 'Wind', 소리: 'Sound', 달: 'Moon', 별: 'Star' },
    signs: { chute: 'Prize chute', coin: '1 coin', move: 'Move', drop: 'Drop', list: 'Supplies', items: ['Craft paper', 'Glue stick', 'Some courage'] },
    failed: 'The machine would not start', retry: 'Try again',
    errors: {
      page: 'The page did not load. Check your internet connection and refresh.', files: 'Some files did not load. Check your internet connection and try again.',
      dataMissing: 'The game data did not load. Check your internet connection and try again.', dataBroken: 'The game data is damaged. Check the files in the data folder.', noMachine: 'No machine is turned on. Turn on at least one machine and one monster.',
      noModels: 'None of the monster models for this machine could be read. Check them on the admin page.', webgl: 'This browser cannot show 3D graphics (WebGL). Turn on hardware acceleration or try another browser.', graphics: 'The graphics connection was lost. Your score and album are safe, so just try again.',
    },
  },
};

export function pickLang(asked, saved, first) {
  return [asked, saved].find((v) => Object.hasOwn(TEXT, v ?? '')) ?? (/^ko\b/i.test(first ?? '') ? 'ko' : 'en');
}
const params = new URLSearchParams(globalThis.location?.search);
const saved = () => { try { return globalThis.location ? localStorage.getItem(KEY) : null; } catch { return null; } }; // 저장소가 막힌 브라우저
export const lang = pickLang(params.get('lang'), saved(), globalThis.navigator?.languages?.[0] ?? globalThis.navigator?.language);
export const T = TEXT[lang];

/** 고른 언어로 다시 연다. 저장하지 못하면 주소에 남긴다. */
export function chooseLang(next) {
  const url = new URL(location.href);
  url.searchParams.delete('lang'); // 남아 있으면 고른 값을 덮는다
  try { localStorage.setItem(KEY, next); } catch { url.searchParams.set('lang', next); }
  if (url.href === location.href) location.reload(); else location.replace(url);
}

/** HTML의 data-t(글자)와 data-label(aria-label) 자리를 채운다. */
export function dress() {
  document.documentElement.lang = lang; document.title = T.title;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = T[e.dataset.t];
  for (const e of document.querySelectorAll('[data-label]')) e.setAttribute('aria-label', T[e.dataset.label]);
}

/** 불러오는 화면: 미리 받는 파일이 하나 올 때마다 전구가 더 켜진다. */
export function light() {
  const links = [...document.querySelectorAll('link[rel~="modulepreload"], link[rel~="preload"]')].map((e) => e.href), got = new Set();
  new PerformanceObserver((list) => {
    for (const { name } of list.getEntries()) if (links.includes(name)) got.add(name);
    document.getElementById('bulbs').style.setProperty('--on', Math.round((got.size / links.length) * 9)); // 마지막 하나는 기계가 켜질 때
  }).observe({ type: 'resource', buffered: true });
}

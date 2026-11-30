// ================================================================
//  악기 테마 : 악기를 고르고 화면을 누르면 그 악기의 '소리 고리'가 울리며 피어난다
//   1) 오선 길  : 고리끼리 오선으로 이어지고, 드래그한 길에도 오선이 남는다 → 악보 지도
//   2) 떨림 자국 : 오선에는 그때 고른 악기의 떨림 모양이 새겨진다
//   3) 공명    : 새 고리가 울리면 이어진 오선과 고리가 차례로 떨리며 점점 약해진다
//   4) Play    : 만든 순서대로, 매번 새로 짠 박자에 맞춰 고리가 다시 울리며 연주된다
//   5) 레이어   : Dry 한 뒤에 그리면 새 레이어가 되고, Play 는 모든 레이어를 동시에 연주한다
//  index.html 이 Music.start() / Music.pick() / Music.toggle() / Music.reset() ... 을 부른다
//  그림 : img/music/이름_icon.webp (첫 화면·왼쪽 아래 버튼), img/music/이름.webp (여기서 그리는 소리 고리)
//  소리 : audio/이름.m4a (고리가 나올 때마다 난다)
// ================================================================
const Music = (() => {

// ── 조절값 (크기·간격은 px, 화면 높이 800 기준) ──
const BG = '#a8b4da';              // 배경색 (index.html 의 Music 테마 bgColor 와 같게)
const CLICK_SIZE = [125, 175];     // 클릭해서 놓는 고리 크기 (최소, 최대)
const DRAG_SIZE = [40, 90];         // 드래그할 때 따라 피는 고리 크기 (최소, 최대)
const DRAG_GAP = 105;              // 드래그할 때 고리 간격. 작을수록 촘촘하고, 클수록 오선이 많이 보인다
const MAX_RINGS = 400;             // 고리 최대 개수. 넘치면 오래된 것부터 사라진다
const ECHO_GAP = .22;              // 울림(퍼져 나가며 사라지는 고리)이 하나씩 나오는 간격(초)
const ECHO_LIFE = .9;              // 울림 하나가 퍼지다 사라지기까지(초)
const ECHO_GROW = .7;              // 울림이 원래 크기보다 얼마나 더 커지는지 (.7 = 1.7배까지)
const ECHO_ALPHA = .45;            // 울림의 처음 진하기

// ── 오선 ──
const INK = '#3b0d2c';             // 오선 색
const INK_ALPHA = .6;              // 오선 진하기 (떨리는 동안은 더 진해진다)
const INK_WIDTH = .9;              // 오선 굵기
const LINE_GAP = 4.5;              // 다섯 줄 사이 간격
const STEP = 2.5;                  // 선을 그리는 점 간격. 작을수록 매끈하다
const GROW_SPEED = 900;            // 새 오선이 뻗어 나가는 빠르기 (px/초)
const SECOND_LINK = 300;           // 이 거리 안에 다른 방향의 고리가 있으면 한 줄 더 잇는다 (0 이면 한 줄만)
const TIE_SHAKE = 14;              // 줄이 매이는 순간 부르르 떠는 폭
const TIE_LIFE = 1;                // 그 떨림이 멈추기까지(초)

// ── 공명 ──
const RES_SPEED = 600;             // 떨림이 줄을 타고 가는 빠르기 (px/초)
const RES_HALF = 450;              // 이만큼 가면 떨림이 절반으로 약해진다. 클수록 멀리까지 전해진다
const RES_MIN = .12;               // 이보다 약해지면 더 전하지 않는다
const SHAKE = 12;                  // 공명할 때 줄이 떠는 폭
const SHAKE_LIFE = .8;             // 한 곳이 떨다가 멈추기까지(초)

// ── Play : 만든 순서대로 연주. 박자는 누를 때마다 새로 짠다 ──
const PLAY_BPM = [106, 136];        // 빠르기(1분에 몇 박) 최소, 최대. 연주마다 이 안에서 정한다
const PLAY_SWING = .88;            // 한 박 안에서 앞 음이 차지하는 비율. .5 는 반듯하게, 클수록 흥겹게 흔들린다
const PLAY_BARS = [                // 한 마디(4박)의 리듬. 숫자는 음 길이(반 박 = 1)이고 합이 8
  [2, 1, 1, 2, 2], [1, 1, 2, 1, 1, 2], [3, 3, 2], [2, 2, 1, 1, 1, 1], [3, 1, 2, 2], [1, 1, 1, 1, 4], [2, 1, 1, 4], [3, 1, 1, 1, 2],
];
const PLAY_ENDING = [.12, .3, .55]; // 마지막 세 음 사이를 점점 늘려 천천히 맺는 정도
const PLAY_PULSE = 1.6;            // 연주되는 고리가 떨리는 세기
const PLAY_TAIL = 2;               // 마지막 소리 뒤에 Play 버튼으로 돌아오기까지(초)
const PLAY_FAINT = .5;             // Dry 로 옅어진 레이어의 가장 작은 소리 크기 (1 이면 옅어져도 같은 크기)
// start : 연주할 때 파일의 어디부터 낼지(초, 박자에 맞게 소리가 바로 시작되는 곳), min : 최소로 울리는 시간(초), release : 잦아드는 시간(초)
const PLAY_VOICE = {
  bell:      { start: 0,   min: .7,  release: .9 },
  drum:      { start: 0,   min: .35, release: .3 },
  piano:     { start: 0,   min: .45, release: .6 },
  trumpet:   { start: .75, min: .55, release: .25 },
  violin:    { start: .15, min: .5,  release: .35 },
  xylophone: { start: .07, min: .3,  release: .25 },
};

// ── 악기마다 오선에 새겨지는 떨림 모양. s : 줄을 따라간 거리(px) → 옆으로 밀리는 양 ──
const WAVES = {
  bell:    () => 0,                                                                                          // 종 : 물결 없이 부채처럼 퍼진다 (아래 BELL_SPREAD)
  drum:    () => 0,                                                                                          // 북 : 곧은 직선 묶음. 아래 DRUM_ 값으로 따로 그린다
  piano:   s => 10 * Math.sin(s * 6.2832 / 200),                                                            // 피아노 : 다섯 줄이 나란히 흐르는 부드러운 곡선
  trumpet: s => { const q = s / 220 % 1; return 17 * q * q * Math.min(1, (1 - q) / .1) * Math.sin(s * 6.2832 / 26); },   // 트럼펫 : 점점 커지는 떨림
  violin:  () => 0,                                                                                          // 바이올린 : 기울기가 제각각인 직선 묶음. 아래 VIOLIN_ 값으로 따로 그린다
  xylophone: () => 0,                                                                                        // 실로폰 : 곧게 놓인 점들. 아래 DOT_ 값으로 따로 그린다
};

// ── 종 : 다섯 줄이 모였다가 나팔처럼 벌어진다 (소리가 퍼져 나가는 모양) ──
const BELL_SPREAD = [.35, 3.4];     // 줄 사이 간격의 배율 (시작, 끝). 끝 값이 클수록 넓게 퍼진다
const BELL_CURVE = 1.7;             // 클수록 처음에는 모여 있다가 끝에서 확 벌어진다

// 줄 위의 위치 t (0 → 1) 에서 줄 사이가 벌어지는 배율. 없는 악기는 늘 같은 간격
const OPEN = {
  bell:  t => BELL_SPREAD[0] + (BELL_SPREAD[1] - BELL_SPREAD[0]) * t ** BELL_CURVE,
};

// ── 북 : 곧은 줄 묶음이 비스듬히 번갈아 놓여 \ / \ / 로 쿵, 쿵 꺾인다 ──
const DRUM_LINES = 6;              // 한 묶음의 줄 수
const DRUM_SLOT = 82;              // 묶음 하나가 차지하는 길이
const DRUM_FILL = .88;             // 그중 줄이 채우는 비율. 작을수록 묶음 사이가 벌어진다
const DRUM_ANGLE = Math.PI / 6;    // 묶음이 기울어지는 각도 (30°)
const drumCount = len => Math.max(1, Math.round(len / (DRUM_SLOT * unit())));   // 줄 길이에 들어가는 묶음 수

// ── 실로폰 : 다섯 줄을 선 대신 고르게 놓인 점으로 ──
const DOT_ROW = 9;                 // 점 줄 사이 간격
const DOT_COL = 7.5;               // 한 줄에서 점 사이 간격
const DOT_SIZE = 1.2;              // 점 반지름

// ── 바이올린 : 아주 좁은 묶음과 아주 넓은 묶음이 섞여 \ / 로 번갈아 놓인다 (높이는 같다) ──
const VIOLIN_LINES = 6;              // 한 묶음의 줄 수
const VIOLIN_RISE = 44;              // 묶음이 오르내리는 높이
const VIOLIN_NARROW = [.08, .3];     // 좁은 묶음의 너비 (높이의 배율) 최소, 최대. 작을수록 가파르고 좁다
const VIOLIN_WIDE = [2, 4];          // 넓은 묶음의 너비 (높이의 배율) 최소, 최대. 클수록 완만하고 길다
const VIOLIN_NARROW_GAP = 3.5;       // 좁은 묶음의 줄 사이 간격
const VIOLIN_WIDE_GAP = 6.5;         // 넓은 묶음의 줄 사이 간격
const VIOLIN_SPACE = 8;              // 묶음 사이 틈
const VIOLIN_DRAG_GAP = [105, 270];  // 드래그할 때의 고리 간격 최소, 최대. 매번 달라져 짧고 긴 구간이 섞인다

// 북·실로폰·바이올린은 휘지 않고 고리 가장자리에서 가장자리까지 곧게 잇는다
const STRAIGHT = { drum: true, xylophone: true, violin: true };
const WIDE_DRAG_GAP = 130;         // 바이올린을 비롯해 무늬가 보여야 하는 악기를 드래그할 때의 고리 간격 (트럼펫만 DRAG_GAP)

// ── 악기마다 울리는 모양. time : 움직이다 멈추기까지(초), echo : 울림 개수 ──
// t : 놓인 뒤 흐른 시간, k : 0 → 1 (움직임의 진행), dir : 도는 방향(고리마다 랜덤)
// 돌려주는 값 rot : 더 돌릴 각도, scale : 크기 배율, sweep : 부채꼴로 드러난 비율 (k = 1 이면 모두 원래 모습)
const STYLES = {
  bell:      { time: 1.6, echo: 3, move: (t, k, dir) => ({ rot: dir * .6 * (1 - k) ** 2 * Math.sin(t * 11), scale: pop(t) }) },                 // 종 : 좌우로 댕그랑 흔들린다
  drum:      { time: .9,  echo: 2, move: (t, k) => ({ scale: pop(t, 3) * (1 + .22 * (1 - k) ** 2 * Math.sin(t * 24)) }) },                      // 북 : 둥둥 튕긴다
  piano:     { time: 1.2, echo: 1, move: (t, k, dir) => ({ rot: -dir * 2.4 * (1 - Math.floor(easeOut(k) * 12) / 12), scale: pop(t) }) },       // 피아노 : 건반 치듯 딱딱 끊어 돈다
  trumpet:   { time: 1.2, echo: 3, move: (t, k, dir) => ({ rot: -dir * 1.1 * (1 - easeOut(k)), scale: pop(k * .8, 2.6) }) },                   // 트럼펫 : 작게 시작해 힘차게 뿜어진다
  violin:    { time: 2,   echo: 1, move: (t, k, dir) => ({ rot: -dir * 4.5 * (1 - easeOut(k)), scale: pop(t, 1) }) },                         // 바이올린 : 길게 미끄러지듯 돈다
  xylophone: { time: 1.3, echo: 1, move: (t, k) => ({ scale: pop(t), sweep: easeOut(k) }) },                                                   // 실로폰 : 막대가 차례로 나타난다
};

// ── 소리 : 고리가 나올 때마다 그 악기 소리를 낸다 (audio 폴더) ──
// m4a 는 원본 wav 를 가볍게 바꾼 것 (wav 는 커서 불러오기에 실패할 수 있다). 소리를 바꾸면 터미널에서 다시 변환 :
//   afconvert -f m4af -d aac@48000 -b 160000 -q 127 audio/Bell.wav audio/Bell.m4a
// start : 파일 앞의 조용한 구간을 건너뛰는 시간(초), volume : 0 ~ 1 (파일마다 녹음 크기가 달라 맞춘 값)
const SOUNDS = {
  bell:      { src: 'audio/Bell.m4a',      start: 0,   volume: .5 },
  drum:      { src: 'audio/Drum.m4a',      start: 0,   volume: .45 },
  piano:     { src: 'audio/Piano.m4a',     start: 0,   volume: .45 },
  trumpet:   { src: 'audio/Trumpet.m4a',   start: .55, volume: .45 },
  violin:    { src: 'audio/Violin.m4a',    start: .13, volume: .9 },
  xylophone: { src: 'audio/Xylophone.m4a', start: .05, volume: .5 },
};
const TRAIL_VOLUME = .6;           // 드래그로 피는 작은 고리의 소리 크기 (위 volume 에 곱한다)
const SOUND_GAP = .12;             // 드래그할 때 같은 소리를 다시 내기까지 최소 간격(초)
const VOICES = 6;                  // 한 악기가 동시에 겹쳐 울릴 수 있는 개수. 넘치면 가장 오래된 소리부터 다시 쓴다

let song = null, onPlay = () => {};                       // song : 연주 중이면 다음 소리를 기다리는 타이머
let layer = 0;                                            // 지금 그리는 레이어. Dry 한 뒤에 그리면 하나 올라간다
let cv, ctx, active = false, kind = null, rings = [], lines = [], stroke = null, dirty = true, grain = null;
const voices = {};
for (const k in SOUNDS) voices[k] = { list: Array.from({ length: VOICES }, () => Object.assign(new Audio(), { preload: 'auto' })), next: 0, last: 0 };
// 서버에서 열면 파일을 한 번만 받아 네 목소리가 나눠 쓴다 (같은 파일을 동시에 여러 번 받으면 실패할 수 있다). 파일로 바로 열면 그대로 읽는다
for (const k in SOUNDS) {
  const use = src => voices[k].list.forEach(a => a.src = src);
  if (location.protocol == 'file:') use(SOUNDS[k].src);
  else fetch(SOUNDS[k].src).then(r => r.ok ? r.blob() : Promise.reject()).then(b => use(URL.createObjectURL(new Blob([b], { type: 'audio/mp4' })))).catch(() => use(SOUNDS[k].src));
}

// note : 연주할 때만. loud 세기(0~1), hold 울리는 시간(초, 없으면 끝까지)
function sound(key, trail, note) {
  const s = SOUNDS[key], v = voices[key], now = performance.now() / 1000;
  if (!note && trail && now - v.last < SOUND_GAP) return;
  v.last = now;
  const a = v.list[v.next++ % VOICES];
  settle(a);
  a.currentTime = note ? PLAY_VOICE[key].start : s.start;
  a.volume = s.volume * (note ? note.loud : trail ? TRAIL_VOLUME : 1);
  a.play().catch(() => {});
  if (note?.hold) a.fader = setTimeout(() => fadeOut(a, PLAY_VOICE[key].release), note.hold * 1000);   // 박자에 맞춰 끊는다
}
// 소리를 sec 초에 걸쳐 줄이고 멈춘다
function fadeOut(a, sec) {
  const from = a.volume, began = performance.now();
  a.fader = setInterval(() => {
    const k = (performance.now() - began) / (sec * 1000);
    if (k < 1) a.volume = from * (1 - k);
    else { settle(a); a.pause(); }
  }, 30);
}
function settle(a) { clearTimeout(a.fader); clearInterval(a.fader); }
// 울리던 소리를 모두 멈춘다
function hush() { for (const k in voices) for (const a of voices[k].list) { settle(a); a.pause(); } }
const pics = {};
for (const k in STYLES) { pics[k] = new Image(); pics[k].onload = () => dirty = true; pics[k].src = ASSETS[`img/music/${k}.webp`]; }

const unit = () => innerHeight / 800;
const clock = () => performance.now() / 1000;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = v => Math.max(0, Math.min(1, v));
const easeOut = t => 1 - Math.pow(1 - t, 3);
// 튕기듯 커지는 움직임 (0 → 살짝 넘쳤다가 → 1). .45초 동안
function pop(t, over = 1.7) {
  t = Math.min(1, t / .45) - 1;
  return 1 + (over + 1) * t * t * t + over * t * t;
}

// 고리 하나 놓기. trail : 드래그하며 놓는 작은 고리 (울림 없이 빠르게)
function add(x, y, size, trail = false) {
  const key = kind == 'random' ? Object.keys(STYLES)[Math.random() * 6 | 0] : kind;   // Random : 놓을 때마다 아무 악기
  const s = STYLES[key], time = trail ? s.time * .6 : s.time, echo = trail ? 0 : s.echo, born = clock();
  const r = { key, x, y, w: rand(...size) * unit(), rot: rand(0, 6.2832), dir: Math.random() < .5 ? 1 : -1,   // 시작 각도·도는 방향은 매번 랜덤
              born, time, echo, trail, layer, dim: 1, links: [], hits: [],
              until: born + Math.max(time, .45, echo ? .1 + (echo - 1) * ECHO_GAP + ECHO_LIFE : 0) };                // until : 움직임이 모두 끝나는 때
  rings.push(r);
  sound(key, trail);
  if (rings.length > MAX_RINGS) {                                          // 오래된 고리와 거기 매인 줄은 함께 지운다
    const gone = new Set(rings.splice(0, rings.length - MAX_RINGS));
    lines = lines.filter(e => !gone.has(e.a) && !gone.has(e.b));
    for (const o of rings) o.links = o.links.filter(e => !gone.has(e.a) && !gone.has(e.b));
  }
  dirty = true;
  return r;
}

// ── 오선 한 가닥 : 고리 a 에서 b 까지. pts : 가운데 길의 점들 [x, y, 법선x, 법선y, a 에서의 거리, 떨림 모양 위치] ──
// pts 가 비어 있으면 (두 고리가 겹쳐 있으면) 보이지 않고 공명만 전한다
function tie(a, b, pts, key, grow) {
  const born = clock(), len = pts.length ? pts[pts.length - 1][4] : Math.hypot(b.x - a.x, b.y - a.y);
  const e = { a, b, pts, key, len, born, seed: Math.random() * 1000, grow, dim: 1, hits: [], path: null, until: born + grow + (pts.length ? TIE_LIFE : 0), la: [a.x, a.y], lb: [b.x, b.y] };
  lines.push(e); a.links.push(e); b.links.push(e);
  dirty = true;
  return e;
}

// 길 위의 점 하나. 만든 뒤 fade (떨림 모양이 얼마나 드러나는지 0~1)를 붙인다
function point(x, y, nx, ny, d, s) { return [x, y, nx, ny, d, s]; }

// 고리 a 에서 고리 b 까지 bow 만큼 휜 길의 점들. 너무 짧으면(두 고리가 겹치면) 빈 목록
function bend(a, b, key, bow) {
  const u = unit(), dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 1;
  const cx = (a.x + b.x) / 2 - dy * bow, cy = (a.y + b.y) / 2 + dx * bow;
  const pts = [], n = Math.ceil(dist * 1.2 / (STEP * u));
  let d = 0, px, py;
  for (let i = 0; i <= n; i++) {
    const t = i / n, m = 1 - t;
    const x = m * m * a.x + 2 * m * t * cx + t * t * b.x, y = m * m * a.y + 2 * m * t * cy + t * t * b.y;
    const trim = STRAIGHT[key] ? .46 : .36;                                   // 고리 안쪽까지는 긋지 않는다
    if (Math.hypot(x - a.x, y - a.y) < a.w * trim || Math.hypot(x - b.x, y - b.y) < b.w * trim) continue;
    const tx = m * (cx - a.x) + t * (b.x - cx), ty = m * (cy - a.y) + t * (b.y - cy), l = Math.hypot(tx, ty) || 1;
    if (pts.length) d += Math.hypot(x - px, y - py);
    pts.push(point(x, y, -ty / l, tx / l, d, d / u));
    px = x; py = y;
  }
  if (d < 20 * u) return [];
  for (const p of pts) p.fade = clamp(Math.min(p[4], d - p[4]) / (30 * u));   // 양 끝은 고리에 팽팽하게 매인다
  return pts;
}

// 고리 a 에서 고리 b 로 오선을 잇는다. 살짝 휘게, 북·실로폰·바이올린은 곧게. grow : 뻗는 시간(초, 없으면 거리에 맞춘다)
function curve(a, b, key = a.key, grow) {
  const bow = STRAIGHT[key] ? 0 : rand(.08, .22) * (Math.random() < .5 ? -1 : 1), pts = bend(a, b, key, bow);
  if (!pts.length) return tie(a, b, [], key, 0);
  const e = tie(a, b, pts, key, grow ?? pts[pts.length - 1][4] / (GROW_SPEED * unit()));
  e.bow = bow;                                                                // 고리가 옮겨지면 같은 휨으로 다시 만든다
  return e;
}

// 손에 밀려 고리가 옮겨졌으면 오선도 따라간다. la, lb : 줄을 마지막으로 맞춘 때의 두 고리 자리
function follow(e) {
  const { a, b } = e, ax = a.x - e.la[0], ay = a.y - e.la[1], bx = b.x - e.lb[0], by = b.y - e.lb[1];
  if (Math.abs(ax) + Math.abs(ay) + Math.abs(bx) + Math.abs(by) < .01) return;
  e.la = [a.x, a.y]; e.lb = [b.x, b.y]; e.path = e.bows = null;
  if (e.bow !== undefined) e.pts = bend(a, b, e.key, e.bow);                 // 고리끼리 곧장 이은 줄 : 새로 만든다
  else {                                                                      // 손길을 따라 그은 줄 : 양 끝이 움직인 만큼을 고르게 나눠 늘인다
    const n = e.pts.length;
    e.pts.forEach((p, i) => { const k = n > 1 ? i / (n - 1) : 1; p[0] += ax * (1 - k) + bx * k; p[1] += ay * (1 - k) + by * k; });
    let d = 0;
    e.pts.forEach((p, i) => {                                                 // 늘어난 길에 맞춰 거리와 옆 방향을 다시 잰다
      const q = e.pts[Math.max(0, i - 1)], s = e.pts[Math.min(n - 1, i + 1)], tx = s[0] - q[0], ty = s[1] - q[1], l = Math.hypot(tx, ty);
      if (i) d += Math.hypot(p[0] - q[0], p[1] - q[1]);
      p[4] = d;
      if (l > .01) { p[2] = -ty / l; p[3] = tx / l; }
    });
  }
  e.len = e.pts.length ? e.pts[e.pts.length - 1][4] : Math.hypot(b.x - a.x, b.y - a.y);
}

// 새로 클릭한 고리를 가까운 고리에 잇는다. 이어진 줄들을 돌려준다
function connect(r) {
  const u = unit(), dist = o => Math.hypot(o.x - r.x, o.y - r.y);
  const near = rings.filter(o => o !== r).sort((p, q) => dist(p) - dist(q));
  if (!near.length) return [];
  const seen = o => dist(o) > (o.w + r.w) * .36 + 24 * u;                     // 줄이 보일 만큼 떨어진 고리
  const first = near.find(seen), made = [];
  if (near[0] !== first) made.push(curve(r, near[0]));                        // 겹친 고리 : 공명만 전한다
  if (!first) return made;
  made.push(curve(r, first));
  const second = near.find(o => o !== first && seen(o) && dist(o) < SECOND_LINK * u &&
    ((o.x - r.x) * (first.x - r.x) + (o.y - r.y) * (first.y - r.y)) / (dist(o) * dist(first)) < .34);   // 첫 줄과 70° 넘게 다른 방향
  if (second) made.push(curve(r, second));
  return made;
}

// ── 공명 : starts 의 고리들부터 이어진 줄을 타고 떨림이 퍼진다 (가까운 곳부터, 갈수록 약하게) ──
function shake(o, t, amp, life, extra) {
  const now = clock();
  o.hits = o.hits.filter(h => h.end > now);
  o.hits.push({ t, amp, end: t + life, ...extra });
  o.until = Math.max(o.until, t + life);
}
// seen : 이미 닿은 고리, done : 이번에 떨 필요 없는 줄
function resonate(starts, seen, done = new Set()) {
  const u = unit(), queue = [...starts];
  while (queue.length) {
    queue.sort((p, q) => p.t - q.t);
    const { ring, t, amp } = queue.shift();
    shake(ring, t, amp, SHAKE_LIFE);
    for (const e of ring.links) {
      const other = e.a === ring ? e.b : e.a;
      if (done.has(e)) continue;
      done.add(e);
      const travel = e.len / (RES_SPEED * u), next = amp * .5 ** (e.len / (RES_HALF * u));
      shake(e, t, amp, travel + SHAKE_LIFE, { rev: e.b === ring });
      if (next >= RES_MIN && !seen.has(other)) { seen.add(other); queue.push({ ring: other, t: t + travel, amp: next }); }
    }
  }
  dirty = true;
}

// 줄 위 거리 d 인 곳이 지금 옆으로 떨리는 양과 세기
function tremble(e, d, now) {
  const u = unit();
  let move = 0, power = 0;
  const tau = now - e.born - e.grow;                                          // 매이는 순간의 떨림 : 줄 가운데가 크게
  if (tau > 0 && tau < TIE_LIFE) {
    const k = (1 - tau / TIE_LIFE) ** 2 * Math.sin(Math.PI * d / e.len);
    move += TIE_SHAKE * k * Math.sin(tau * 34); power += k;
  }
  for (const h of e.hits) {                                                   // 공명 : 떨림 덩어리가 줄을 타고 지나간다
    const from = h.rev ? e.len - d : d, q = now - h.t - from / (RES_SPEED * u);
    if (q <= 0 || q >= SHAKE_LIFE) continue;
    const k = h.amp * (1 - q / SHAKE_LIFE) ** 2 * clamp(Math.min(d, e.len - d) / (14 * u));
    move += SHAKE * k * Math.sin(q * 34); power += k;
  }
  return [move * u, Math.min(1, power)];
}

// 다섯 줄의 모양. count : 그릴 점 수, shift : 점마다 떨리는 양
function staffPath(e, count, shift) {
  if (e.key == 'drum') return drumPath(e, count, shift);
  if (e.key == 'xylophone') return dotPath(e, count, shift);
  if (e.key == 'violin') return bowPath(e, count, shift);
  const u = unit(), wave = WAVES[e.key], path = new Path2D();
  const base = e.pts.slice(0, count).map((p, i) => wave(p[5]) * u * p.fade + (shift ? shift[i] : 0));
  for (let j = -2; j <= 2; j++) {
    for (let i = 0; i < base.length; i++) {
      const p = e.pts[i], open = OPEN[e.key] ? OPEN[e.key](p[4] / e.len) : 1;   // 줄 사이가 벌어지는 배율
      const o = base[i] + j * LINE_GAP * u * open;
      path[i ? 'lineTo' : 'moveTo'](p[0] + p[2] * o, p[1] + p[3] * o);
    }
  }
  return path;
}

// 북 : 길을 따라 비스듬한 직선 묶음을 번갈아 놓는다. 떨릴 때는 휘지 않고 묶음이 쿵 하고 벌어진다
function drumPath(e, count, shift) {
  const u = unit(), path = new Path2D(), [x0, y0] = e.pts[0], [x1, y1] = e.pts[e.pts.length - 1];
  const chord = Math.hypot(x1 - x0, y1 - y0) || 1, tx = (x1 - x0) / chord, ty = (y1 - y0) / chord;
  const n = drumCount(e.len), slot = e.len / n, grown = e.pts[count - 1][4];
  for (let k = 0; k < n; k++) {
    const drawn = clamp((grown - k * slot) / slot);                           // 뻗어 나오는 중이면 여기까지만
    if (!drawn) break;
    const lean = (k + (e.flip || 0)) % 2 ? -1 : 1, c = (k + .5) * slot;
    const cos = Math.cos(DRUM_ANGLE), sin = Math.sin(DRUM_ANGLE) * lean;
    const dx = tx * cos - ty * sin, dy = ty * cos + tx * sin, half = slot * DRUM_FILL / 2;
    const mid = shift ? shift[Math.min(count - 1, Math.round(c / e.len * (e.pts.length - 1)))] : 0;
    const gap = LINE_GAP * u * (1 + Math.abs(mid) / (20 * u));
    for (let j = 0; j < DRUM_LINES; j++) {
      const o = (j - (DRUM_LINES - 1) / 2) * gap;
      const sx = x0 + tx * c - dx * half - dy * o, sy = y0 + ty * c - dy * half + dx * o;
      path.moveTo(sx, sy); path.lineTo(sx + dx * 2 * half * drawn, sy + dy * 2 * half * drawn);
    }
  }
  return path;
}

// 실로폰 : 곧은 길을 따라 다섯 줄의 점. 떨릴 때는 점 줄이 출렁이며 점이 통통 커진다
function dotPath(e, count, shift) {
  const u = unit(), path = new Path2D(), [x0, y0] = e.pts[0], [x1, y1] = e.pts[e.pts.length - 1];
  const chord = Math.hypot(x1 - x0, y1 - y0) || 1, tx = (x1 - x0) / chord, ty = (y1 - y0) / chord;
  const col = DOT_COL * u, n = Math.floor(e.len / col), start = (e.len - n * col) / 2, grown = e.pts[count - 1][4];
  for (let k = 0; k <= n; k++) {
    const d = start + k * col;
    if (d > grown + .5) break;                                                // 아직 뻗어 오지 않은 자리
    const move = shift ? shift[Math.min(count - 1, Math.round(d / e.len * (e.pts.length - 1)))] : 0;
    const r = DOT_SIZE * u * (1 + Math.abs(move) / (22 * u));
    for (let j = -2; j <= 2; j++) {
      const o = j * DOT_ROW * u + move, x = x0 + tx * d - ty * o, y = y0 + ty * d + tx * o;
      path.moveTo(x + r, y); path.arc(x, y, r, 0, 6.2832);
    }
  }
  return path;
}

// 바이올린 : 길이 len 에 들어갈 묶음들 [{ at: 가운데 위치, run: 길 방향 너비, gap: 줄 간격 }]. 모양은 줄마다 정해진 seed 로 늘 같게 나온다
function bows(e) {
  if (e.bows) return e.bows;
  const u = unit(), rise = VIOLIN_RISE * u, list = [];
  const chance = i => { const v = Math.sin(e.seed + i * 12.9898) * 43758.5453; return v - Math.floor(v); };   // 0 ~ 1
  let used = 0, narrow = chance(0) < .5;
  for (let k = 0; k < 40; k++) {
    if (k && chance(k * 3) < .75) narrow = !narrow;                            // 대개 좁은 것과 넓은 것이 번갈아, 가끔 같은 것이 이어진다
    const [a, b] = narrow ? VIOLIN_NARROW : VIOLIN_WIDE;
    const run = rise * (a + (b - a) * chance(k * 3 + 1)), gap = (narrow ? VIOLIN_NARROW_GAP : VIOLIN_WIDE_GAP) * u;
    const over = (VIOLIN_LINES - 1) * gap * rise / Math.hypot(rise, run) + VIOLIN_SPACE * u;   // 너비 말고 더 차지하는 길이
    if (k && used + (run + over) * .6 > e.len) break;
    list.push({ narrow, run, gap, over }); used += run + over;
  }
  // 남거나 모자라는 길이는 넓은 묶음이 늘고 줄어 맞춘다 (좁은 묶음은 좁게 남는다)
  const sum = f => list.reduce((t, b) => t + f(b), 0), wide = sum(b => b.narrow ? 0 : b.run);
  if (wide) { const k = Math.max(.3, (e.len - sum(b => b.over + (b.narrow ? b.run : 0))) / wide); for (const b of list) if (!b.narrow) b.run *= k; }
  const fit = e.len / sum(b => b.run + b.over);
  let at = 0;
  return e.bows = list.map(({ run, gap, over }) => {
    const b = { at: (at + (run + over) / 2) * fit, run: run * Math.min(1, fit), gap };
    at += run + over;
    return b;
  });
}

function bowPath(e, count, shift) {
  const u = unit(), path = new Path2D(), [x0, y0] = e.pts[0], [x1, y1] = e.pts[e.pts.length - 1];
  const chord = Math.hypot(x1 - x0, y1 - y0) || 1, tx = (x1 - x0) / chord, ty = (y1 - y0) / chord;
  const grown = e.pts[count - 1][4], rise = VIOLIN_RISE * u;
  bows(e).forEach((b, k) => {
    const drawn = clamp((grown - b.at + b.run / 2) / b.run);                  // 뻗어 나오는 중이면 여기까지만
    if (!drawn) return;
    const lean = (k + (e.flip || 0)) % 2 ? -1 : 1, long = Math.hypot(b.run, rise);
    const ax = b.run / long, ay = lean * rise / long;                         // 길을 기준으로 한 줄의 방향
    const dx = tx * ax - ty * ay, dy = ty * ax + tx * ay;
    const move = shift ? shift[Math.min(count - 1, Math.round(b.at / e.len * (e.pts.length - 1)))] : 0;   // 떨릴 때는 옆으로 파르르
    const cx = x0 + tx * b.at - ty * move * .6, cy = y0 + ty * b.at + tx * move * .6;
    for (let j = 0; j < VIOLIN_LINES; j++) {
      const o = (j - (VIOLIN_LINES - 1) / 2) * b.gap;
      const sx = cx - dx * long / 2 - dy * o, sy = cy - dy * long / 2 + dx * o;
      path.moveTo(sx, sy); path.lineTo(sx + dx * long * drawn, sy + dy * long * drawn);
    }
  });
  return path;
}

// 점(실로폰)은 칠하고, 나머지는 선으로 긋는다
function paint(e, path, alpha) {
  if (e.key == 'xylophone') { ctx.globalAlpha = Math.min(1, alpha * 1.4); ctx.fill(path); }
  else { ctx.globalAlpha = alpha; ctx.stroke(path); }
}

// 오선 그리기. 아직 움직이면 true
function drawLine(e, now) {
  if (!e.pts.length) return false;
  ctx.strokeStyle = ctx.fillStyle = INK; ctx.lineWidth = INK_WIDTH * unit(); ctx.lineJoin = 'round';
  if (now >= e.until) {                                                       // 멈춘 줄 : 모양을 한 번만 만들어 둔다
    e.path ||= staffPath(e, e.pts.length);
    paint(e, e.path, INK_ALPHA * e.dim);
    return false;
  }
  e.path = null;
  const grown = e.grow ? clamp((now - e.born) / e.grow) * e.len : e.len;
  let count = 0;
  while (count < e.pts.length && e.pts[count][4] <= grown) count++;
  if (count < 2) return true;
  const moves = [], back = [];
  let power = 0;
  for (let i = 0; i < count; i++) { const [m, p] = tremble(e, e.pts[i][4], now); moves.push(m); back.push(-m); power = Math.max(power, p); }
  if (power > .03 && e.key != 'drum') paint(e, staffPath(e, count, back), .28 * power * e.dim);   // 반대쪽 잔상 : 떨리는 느낌
  paint(e, staffPath(e, count, moves), (INK_ALPHA + (1 - INK_ALPHA) * power) * e.dim);
  return true;
}

// 그림 한 장 : 가운데 기준으로 돌리고 키워서 그린다. sweep < 1 이면 부채꼴만큼만 보인다
function stamp(r, scale, rot, alpha, sweep = 1) {
  const img = pics[r.key];
  if (!img.complete || scale <= 0 || alpha <= 0) return;
  const w = r.w * scale, h = w * img.height / img.width;
  ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(rot); ctx.globalAlpha = alpha * r.dim;
  if (sweep < 1) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, Math.max(w, h), 0, r.dir * sweep * 6.2832, r.dir < 0); ctx.clip(); }
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

// 고리 그리기. 아직 움직이면 true
function drawRing(r, now) {
  const t = now - r.born, k = Math.min(1, t / r.time);
  if (now >= r.until) { stamp(r, 1, r.rot, 1); return false; }                // 멈춘 고리
  for (let j = 0; j < r.echo; j++) {                                          // 울림 : 본 고리 뒤에서 커지며 옅어진다
    const q = (t - .1 - j * ECHO_GAP) / ECHO_LIFE;
    if (q > 0 && q < 1) stamp(r, 1 + ECHO_GROW * easeOut(q), r.rot, ECHO_ALPHA * (1 - q));
  }
  const m = STYLES[r.key].move(t, k, r.dir);
  let scale = m.scale, rot = r.rot + (m.rot || 0);
  for (const h of r.hits) {                                                   // 공명 : 고리가 부르르 떨고 옅은 파문이 번진다
    const q = now - h.t;
    if (q <= 0 || q >= SHAKE_LIFE) continue;
    const p = h.amp * (1 - q / SHAKE_LIFE) ** 2;
    stamp(r, 1 + .5 * q / SHAKE_LIFE, r.rot, .35 * h.amp * (1 - q / SHAKE_LIFE));
    scale *= 1 + .16 * p * Math.sin(q * 30); rot += .14 * p * Math.sin(q * 24);
  }
  stamp(r, scale, rot, 1, m.sweep ?? 1);
  return true;
}

// 배경 : 단색 위에 종이 같은 잔 알갱이
function drawBg() {
  if (!grain) {
    const g = document.createElement('canvas'); g.width = g.height = 220;
    const o = g.getContext('2d');
    for (let i = 0; i < 5000; i++) { o.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.16)' : 'rgba(45,35,90,.12)'; o.fillRect(Math.random() * 220, Math.random() * 220, 1, 1); }
    grain = ctx.createPattern(g, 'repeat');
  }
  ctx.globalAlpha = 1; ctx.fillStyle = BG; ctx.fillRect(0, 0, innerWidth, innerHeight);
  ctx.fillStyle = grain; ctx.fillRect(0, 0, innerWidth, innerHeight);
}

function frame() {
  requestAnimationFrame(frame);
  if (!active || !dirty) return;                   // 다 멈춰 있으면 다시 그리지 않는다
  const now = clock();
  let moving = false;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  drawBg();
  for (const e of lines) { follow(e); moving = drawLine(e, now) || moving; }      // 오선은 고리 아래에
  for (const r of rings) moving = drawRing(r, now) || moving;
  dirty = moving;
}

// ── 박자 짜기 : 한 레이어의 고리 순서는 그대로 두고, 각 음이 언제 얼마나 세게 울릴지 정한다 ──
//   클릭한 고리  : 마디 리듬(PLAY_BARS)을 골라 가며 길고 짧게
//   드래그한 구간 : 반 박씩 빠르게 몰아치고 마지막 음에서 잠깐 머문다
//   세기 : 마디 첫 박이 가장 세고, 박 사이의 음은 약하게. Dry 로 옅어진 고리는 작게
function compose(list, beat) {
  let pos = 0, bar = [], used = null;                       // pos : 반 박을 1 로 센 위치, used : 바로 앞에 쓴 리듬
  const notes = list.map((ring, i) => {
    let len;
    if (ring.trail) { len = list[i + 1]?.trail ? 1 : 2; bar = []; }
    else {
      if (!bar.length) {                                       // 앞과 다른 리듬을 골라 박에 맞춰 시작
        const choices = PLAY_BARS.filter(b => b !== used);
        pos += pos % 2; used = choices[Math.random() * choices.length | 0]; bar = [...used];
      }
      len = bar.shift();
    }
    const loud = pos % 8 == 0 ? 1 : pos % 8 == 4 ? .85 : pos % 2 == 0 ? .7 : .5;
    const at = (Math.floor(pos / 2) + (pos % 2) * PLAY_SWING) * beat;
    pos += len;
    return { ring, at, loud };
  });
  notes[notes.length - 1].loud = 1;                         // 맺는 음은 또렷하게
  for (const note of notes) note.loud *= Math.max(PLAY_FAINT, note.ring.dim);
  return notes;
}

// 모든 레이어의 악보 : 같은 빠르기로 동시에 시작한다. 곡 끝에서는 모두 함께 느려진다. 시간 순서로 돌려준다
function arrange(list) {
  const beat = 60 / rand(...PLAY_BPM);
  const parts = [...new Set(list.map(r => r.layer))].map(n => compose(list.filter(r => r.layer === n), beat));
  const all = parts.flat().sort((p, q) => p.at - q.at);
  const times = [...new Set(all.map(note => note.at))], n = times.length;
  if (n > 3) {
    const slow = new Map();
    let late = 0;
    for (let i = 0; i < 3; i++) { const j = n - 3 + i; late += (times[j] - times[j - 1]) * PLAY_ENDING[i]; slow.set(times[j], times[j] + late); }
    for (const note of all) note.at = slow.get(note.at) ?? note.at;
  }
  for (const part of parts) part.forEach((note, i) => {     // 같은 레이어의 다음 음까지 울리고 잦아든다. 마지막 음은 끝까지
    const next = part[i + 1];
    note.hold = next ? Math.max(PLAY_VOICE[note.ring.key].min, next.at - note.at + .05) : 0;
  });
  return all;
}

// ── 연주 : 짜 놓은 박자대로 고리를 소리 내고 떨게 한다. 앞서 연주한 고리와 이어진 줄은 이쪽으로 떨림을 보낸다 ──
function playSong() {
  if (!rings.length) return;
  const notes = arrange([...rings]), done = new Set(), began = clock();   // 누른 순간까지 만든 것만 연주한다
  const perform = ({ ring: r, loud, hold }) => {
    const now = clock(), u = unit();
    sound(r.key, r.trail, { loud, hold });
    shake(r, now, PLAY_PULSE * (.4 + .6 * loud), SHAKE_LIFE);             // 센 음일수록 크게 떨린다
    for (const e of r.links) {
      const from = e.a === r ? e.b : e.a;
      if (done.has(from)) shake(e, now, loud, e.len / (RES_SPEED * u) + SHAKE_LIFE, { rev: e.b === from });
    }
    done.add(r);
  };
  const step = i => {
    let j = i;
    while (j < notes.length && notes[j].at <= notes[i].at + .02) perform(notes[j++]);   // 같은 때의 음(여러 레이어)은 함께
    dirty = true;
    const next = notes[j];
    const wait = next ? Math.max(0, began + next.at - clock()) : PLAY_TAIL;   // 시작 시각을 기준으로 해서 박자가 밀리지 않는다
    song = setTimeout(next ? () => step(j) : halt, wait * 1000);
  };
  onPlay(true);
  step(0);
}
// 연주 순서를 멈춘다 (이미 난 소리는 끝까지 울린다)
function halt() {
  if (song === null) return;
  clearTimeout(song); song = null;
  onPlay(false);
}

function resize() { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; dirty = true; }

// ── 누르기 : 고리를 놓고 이웃에 잇는다 → 줄이 닿으면 거기서부터 공명 ──
function down(x, y) {
  halt();                                                   // 새로 그리면 연주는 멈춘다
  const r = add(x, y, CLICK_SIZE), now = clock();
  const seen = new Set([r]), starts = [];
  const made = connect(r);
  for (const e of made) { seen.add(e.b); starts.push({ ring: e.b, t: now + e.grow, amp: 1 }); }
  resonate(starts, seen, new Set(made));
  stroke = { from: r, at: [r.x, r.y], raw: [x, y], q: [x, y], dir: null, pts: [], d: 0, s: 0, count: 0, beats: 0, gap: dragGap() };   // at : 지금 가닥을 긋기 시작할 때의 고리 자리
}

// 드래그할 때 다음 고리까지의 간격
function dragGap() {
  if (kind == 'violin') return rand(...VIOLIN_DRAG_GAP);
  return STRAIGHT[kind] || OPEN[kind] || kind == 'piano' || kind == 'random' ? WIDE_DRAG_GAP : DRAG_GAP;
}

// ── 드래그 : 지나간 길을 조금씩 따라가며 점을 쌓고, 간격마다 작은 고리를 놓아 오선으로 잇는다 ──
function drag(x, y) {
  const u = unit(), step = STEP * u, k = stroke;
  for (let d; (d = Math.hypot(x - k.raw[0], y - k.raw[1])) >= step;) {
    k.raw = [k.raw[0] + (x - k.raw[0]) * step / d, k.raw[1] + (y - k.raw[1]) * step / d];
    const [px, py] = k.q;
    k.q = [px + (k.raw[0] - px) * .3, py + (k.raw[1] - py) * .3];             // 손떨림을 부드럽게
    const dx = k.q[0] - px, dy = k.q[1] - py, moved = Math.hypot(dx, dy);
    if (moved < .01) continue;
    const mix = k.dir ? .2 : 1, tx = (k.dir?.[0] || 0) * (1 - mix) + dx / moved * mix, ty = (k.dir?.[1] || 0) * (1 - mix) + dy / moved * mix;
    const l = Math.hypot(tx, ty);
    k.dir = l > .05 ? [tx / l, ty / l] : [dx / moved, dy / moved];
    if (!k.count && Math.hypot(k.q[0] - k.from.x, k.q[1] - k.from.y) < k.from.w * .36) continue;   // 처음 고리 안쪽은 건너뛴다
    if (k.pts.length) k.d += moved;
    k.s += moved / u;
    const p = point(k.q[0], k.q[1], -k.dir[1], k.dir[0], k.d, k.s);
    p.fade = clamp(k.s / 24);
    k.pts.push(p);
    if (k.d >= k.gap * u) {
      const r = add(k.q[0] + rand(-5, 5), k.q[1] + rand(-5, 5), DRAG_SIZE, true);
      if (STRAIGHT[r.key]) {                                                  // 북·실로폰·바이올린은 손길을 따라 휘지 않고 고리 사이를 곧게 잇는다
        const e = curve(k.from, r, r.key, .15);
        if (r.key == 'drum' || r.key == 'violin') {                          // 앞 가닥에 이어서 \ / 가 번갈아 나오게
          e.flip = k.beats % 2; k.beats += r.key == 'drum' ? drumCount(e.len) : e.pts.length ? bows(e).length : 0;
        }
      } else tie(k.from, r, k.pts, r.key, .15).la = k.at;                    // 긋는 사이에 앞 고리가 밀렸으면 follow 가 이어 준다
      k.from = r; k.at = [r.x, r.y]; k.count++; k.d = 0; k.gap = dragGap();
      k.pts = [Object.assign(point(p[0], p[1], p[2], p[3], 0, p[5]), { fade: p.fade })];   // 다음 가닥은 여기서 이어 시작
    }
  }
}

// 손을 떼면 : 지나온 길을 거슬러 떨림이 되돌아간다
function up() {
  if (stroke?.count) resonate([{ ring: stroke.from, t: clock() + .2, amp: .9 }], new Set([stroke.from]));
  stroke = null;
}

return {
  // 처음 한 번 : 캔버스 연결. playing(true/false) : 연주를 시작하거나 멈출 때 알려 준다
  start(canvas, playing) {
    cv = canvas; ctx = cv.getContext('2d'); onPlay = playing || onPlay;
    resize(); addEventListener('resize', resize);
    cv.addEventListener('pointerdown', e => { if (kind) down(e.clientX, e.clientY); });
    // 누른 채 그으면 지나간 길을 따라 오선과 작은 고리가 줄줄이 핀다
    cv.addEventListener('pointermove', e => { if (stroke && e.buttons) drag(e.clientX, e.clientY); });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    requestAnimationFrame(frame);
  },
  set active(v) { active = v; dirty = true; },
  get active() { return active; },
  pick(k) { kind = k; },                           // 아래 버튼에서 악기를 고를 때 ('random' : 섞어서)
  note(k) { sound(k, true); },                     // 글자 쓰기 (index.html) : 고리가 필 때의 작은 소리
  toggle() { if (song === null) playSong(); else { halt(); hush(); } },   // Play / Stop 버튼
  reset() { halt(); rings = []; lines = []; stroke = null; layer = 0; dirty = true; hush(); },   // Remove·테마 바꾸기 : 소리도 멈춘다
  // Dry : 이미 있는 것만 옅게 (1번째 → 70%, 2번째 → 40%). 지금 레이어에 그린 것이 있으면 다음부터는 새 레이어. 마른 고리는 손으로 밀리지 않는다
  dry(n) { if (rings.some(r => r.layer === layer)) layer++; const k = (1 - n * .3) / (1 - (n - 1) * .3); for (const o of [...rings, ...lines]) o.dim *= k; for (const r of rings) r.fixed = true; dirty = true; },
  // 손으로 밀기 (index.html 이 쓴다) : 소리 고리를 옮기면 이어진 오선이 따라간다
  hand: { big: () => rings, small: () => [], size: r => r.w, move: (r, dx, dy) => { r.x += dx; r.y += dy; dirty = true; } },
  canvas: () => cv,                                // Save 가 이 캔버스를 그대로 저장한다
  debug: () => rings,
  debugLines: () => lines,
};
})();

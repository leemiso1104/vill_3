// ================================================================
//  손 추적 : 카메라로 손을 보고, 편 손바닥을 휘두르면 지나간 자리를 알려 준다 (index.html 이 그 자리의 그림을 튕겨 낸다)
//  글자 쓰기 화면에서는 편 손이 지나가는 자리도 알려 준다 (그 자리가 확대된다)
//  index.html 이 Hand.init(콜백) / Hand.toggle() / Hand.stop() 을 부른다
//  손 인식은 Google MediaPipe 를 쓴다 : 처음 켤 때 인터넷에서 받아 오므로 인터넷 연결이 필요하다
//  카메라 영상은 이 컴퓨터의 브라우저 안에서만 처리하고, 저장하거나 어디로 보내지 않는다
// ================================================================
const Hand = (() => {

// ── 조절값 ──
const MARGIN = .15;            // 카메라 화면의 가장자리를 이 비율만큼 잘라 쓴다. 클수록 손을 조금만 움직여도 화면 끝까지 간다
const SMOOTH = .5;             // 손 위치를 부드럽게 따라가는 정도 (0~1). 작을수록 부드럽고 느리다
const REACH = .65;             // 미는 원의 크기 = 손바닥 길이 × REACH
const RADIUS = [60, 150];      // 미는 원 반지름의 최소, 최대(px)
const SWIPE = [260, 120];      // 휘두름 : 이 빠르기(px/초)를 넘으면 시작, 이 아래로 느려지면 끝. 천천히 움직이면 밀지 않는다
const JUMP = 260;              // 한 번에 이보다 멀리 튀면 다른 손으로 보고 밀지 않는다(px)

const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let state = 'off', session = 0, stream = null, tracker = null, hands = [], seen = -1, hideTimer = 0, swipes = 0;
let onPush = () => {}, onState = () => {}, onTouch = () => {};

// ── 화면에 띄우는 것 : 오른쪽 위의 작은 카메라 화면, 안내 글, 손 위치를 보여 주는 동그라미 ──
const style = document.createElement('style');
style.textContent = `
  #handPanel { position: fixed; right: 2vw; top: 2vw; width: 15vw; display: none; text-align: center; pointer-events: none; z-index: 5; transition: translate .4s; }
  #handFold { display: none; position: absolute; left: -2.4vw; top: 0; width: 1.8vw; height: 1.8vw; padding: 0; border: .1vw solid #493527; border-radius: 1vw; cursor: pointer; pointer-events: auto; opacity: .75; background: #fff3bb; color: #493527; font: .9vw/1 'Doldam', sans-serif; transition: background .3s, color .3s, opacity .3s; }
  #handFold:hover { background: #5b4a3c; color: #fff3bb; opacity: 1; }
  #handPanel #handFold { display: block; }                                /* 숨기기 화살표 : 마우스로 그리기, 글자 쓰기 화면 모두 */
  #handPanel.folded { translate: calc(100% + 2vw) 0; }           /* 화면 오른쪽 밖으로 밀어 두고 화살표만 남긴다. 카메라는 계속 켜져 있다 */
  #handPanel video { width: 100%; display: block; transform: scaleX(-1); border: .15vw solid #fff3bb; border-radius: 1vw; opacity: .85; }
  #handPanel p { margin-top: .5vw; padding: .3vw .6vw; border-radius: 1vw; background: #fff3bb; color: #493527; font: .9vw/1.5 'Doldam', sans-serif; }
  .handCursor { position: fixed; display: none; translate: -50% -50%; border: 2px dashed #fff3bb; border-radius: 50%; pointer-events: none; opacity: .6; z-index: 4; }
  .handCursor.open { border-style: solid; background: rgba(255, 243, 187, .1); opacity: .9; }`;
document.head.append(style);
const panel = Object.assign(document.createElement('div'), { id: 'handPanel' });
const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
const note = document.createElement('p');
const arrow = Object.assign(document.createElement('button'), { id: 'handFold', type: 'button' });
panel.append(arrow, video, note);
document.body.append(panel);
// 카메라 화면 숨기기(▸) / 펼치기(◂). 누른 뒤에도 글자 입력란에서 커서가 떠나지 않게 한다
function fold(hide) {
  panel.classList.toggle('folded', hide);
  arrow.textContent = hide ? '◂' : '▸';
  arrow.title = hide ? '카메라 화면 펼치기' : '카메라 화면 숨기기';
  arrow.setAttribute('aria-label', arrow.title);
}
arrow.onmousedown = e => e.preventDefault();
arrow.onclick = () => fold(!panel.classList.contains('folded'));
fold(false);
const cursors = [0, 1].map(() => { const c = Object.assign(document.createElement('div'), { className: 'handCursor' }); document.body.append(c); return c; });

const set = s => { state = s; onState(s); };
const say = text => note.textContent = text;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 손 인식기는 한 번만 받아 온다. 그래픽 카드를 못 쓰면 일반 방식으로
function load() {
  tracker ||= (async () => {
    const { FilesetResolver, HandLandmarker } = await import(`${LIB}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${LIB}/wasm`);
    const make = delegate => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 2 });
    return make('GPU').catch(() => make('CPU'));
  })();
  tracker.catch(() => tracker = null);                  // 실패하면 다음에 다시 시도
  return tracker;
}

// 손 하나(점 21개)에서 : 화면 위의 손바닥 위치, 미는 원 크기, 손을 폈는지
function measure(p) {
  // 화면은 거울처럼 좌우를 뒤집고, 가장자리를 잘라 화면 전체에 맞춘다
  const at = q => ({ x: clamp((1 - q.x - MARGIN) / (1 - 2 * MARGIN), 0, 1) * innerWidth, y: clamp((q.y - MARGIN) / (1 - 2 * MARGIN), 0, 1) * innerHeight });
  const palm = [0, 5, 9, 13, 17].map(i => p[i]);
  const mid = at({ x: palm.reduce((s, q) => s + q.x, 0) / 5, y: palm.reduce((s, q) => s + q.y, 0) / 5 });
  const w = video.videoWidth || 4, h = video.videoHeight || 3;
  const far = (a, b) => Math.hypot((p[a].x - p[b].x) * w, (p[a].y - p[b].y) * h);
  const out = [[8, 6], [12, 10], [16, 14], [20, 18]].filter(([tip, joint]) => far(0, tip) > far(0, joint) * 1.15).length;   // 편 손가락 수 (엄지 빼고)
  const length = far(0, 9) / w / (1 - 2 * MARGIN) * innerWidth;
  return { ...mid, r: clamp(length * REACH, ...RADIUS), open: out >= 3 };
}

// 이번에 본 손들을 앞에서 본 손과 짝지어, 편 손을 휘두르는 중이면 지나간 자리를 알려 준다
function update(list) {
  const left = [...hands], now = performance.now() / 1000;
  hands = list.slice(0, 2).map(points => {
    const m = { ...measure(points), t: now, speed: 0, swipe: 0 };
    let best = -1, near = JUMP;
    left.forEach((o, i) => { const d = Math.hypot(o.x - m.x, o.y - m.y); if (d < near) { near = d; best = i; } });
    if (best < 0) return m;
    const [o] = left.splice(best, 1);
    const x = o.x + (m.x - o.x) * SMOOTH, y = o.y + (m.y - o.y) * SMOOTH, dx = x - o.x, dy = y - o.y;
    const speed = o.speed * .4 + Math.hypot(dx, dy) / Math.max(.01, Math.min(.2, now - o.t)) * .6;
    let swipe = o.open && m.open && speed > SWIPE[1] ? o.swipe : 0;
    if (swipe && dx * o.dx + dy * o.dy < 0) swipe = 0;                      // 되돌아오면 새 휘두름
    if (!swipe && o.open && m.open && speed > SWIPE[0]) swipe = ++swipes;
    if (swipe) onPush(o.x, o.y, x, y, m.r, swipe, speed);
    if (o.open && m.open) onTouch(o.x, o.y, x, y, m.r, speed);
    return { ...m, x, y, dx, dy, speed, swipe };
  });
  cursors.forEach((c, i) => {
    const h = hands[i];
    c.style.display = h ? 'block' : 'none';
    if (!h) return;
    c.style.left = h.x + 'px'; c.style.top = h.y + 'px'; c.style.width = c.style.height = h.r * 2 + 'px';
    c.classList.toggle('open', h.open);
  });
}

function loop(mine, landmarker) {
  if (mine !== session) return;
  requestAnimationFrame(() => loop(mine, landmarker));
  if (video.readyState < 2 || video.currentTime === seen) return;      // 새 카메라 장면이 있을 때만
  seen = video.currentTime;
  update(landmarker.detectForVideo(video, performance.now()).landmarks || []);
}

// 카메라와 화면 표시를 정리한다
function clear() {
  stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null;
  hands = []; cursors.forEach(c => c.style.display = 'none');
}

async function start() {
  const mine = ++session;
  let camera = false;
  clearTimeout(hideTimer);
  panel.style.display = 'block'; video.style.display = 'block';
  say('카메라를 켜는 중이에요'); set('loading');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NoCamera' });
    const got = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
    if (mine !== session) return got.getTracks().forEach(t => t.stop());       // 켜지는 동안 껐다
    stream = got; video.srcObject = got; await video.play(); camera = true;
    say('손 인식을 준비하는 중이에요');
    const landmarker = await load();
    if (mine !== session) return;
    set('on'); say('손바닥을 펴고 슥슥 밀어 보세요');
    loop(mine, landmarker);
  } catch (e) {
    if (mine !== session) return;
    console.warn('hand tracking:', e);
    session++; clear(); video.style.display = 'none'; set('off'); fold(false);   // 안내 글이 보이게 펼친다
    say(camera ? '손 인식 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요'
      : e.name == 'NotAllowedError' ? '카메라 사용이 허용되지 않았어요. 브라우저의 카메라 권한을 확인해 주세요'
      : e.name == 'NotFoundError' ? '카메라를 찾지 못했어요'
      : '카메라를 켜지 못했어요. Chrome 에서 열어 보세요');
    hideTimer = setTimeout(() => panel.style.display = 'none', 7000);
  }
}

function stop() {
  session++; clearTimeout(hideTimer); clear();
  panel.style.display = 'none';
  if (state != 'off') set('off');
}

return {
  // 처음 한 번 : push(ax, ay, bx, by, r, swipe, speed) 는 손(반지름 r)이 a 에서 b 로 휘두른 것을 받는 함수, changed(상태) 는 'off'·'loading'·'on'
  // touch(ax, ay, bx, by, r, speed) 는 휘두름이 아니어도 편 손이 지나갈 때마다 받는 함수
  init(push, changed, touch) { onPush = push; onState = changed; onTouch = touch || onTouch; },
  toggle() { if (state == 'off') start(); else stop(); },
  stop,
  debug: update,                 // 확인용 : 손 점 목록을 직접 넣어 본다
};
})();

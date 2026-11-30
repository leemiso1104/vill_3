// ================================================================
//  돋보기 : 글자 쓰기 화면에서 손이 닿는 작은 원 안만 확대한다. 손이 벗어난 뒤에도 잠깐 커진 채 있다가 다시 작아진다
//  그림은 옮기지 않고 '보이는 모습'만 키운다 : 균사 캔버스를 그대로 받아 #lens 캔버스에 보여 주고, 다 작아지면 원래 캔버스로 돌아간다
//  index.html 이 Lens.start() / Lens.touch() / Lens.frame() / Lens.reset() 을 부른다
// ================================================================
const Lens = (() => {

// ── 조절값 ──
const ZOOM = 1.6;        // 손 가운데가 커지는 배율. 1 이면 확대하지 않는다
const SIZE = .12;        // 확대되는 원의 반지름 (화면 높이의 배율). 화면의 손 동그라미도 같은 크기다
const SPRING = .08;      // 커질 때 튕기는 힘. 클수록 빠르게 튀어 오른다
const RELEASE = .045;    // 돌아갈 때 당기는 힘. 작을수록 천천히 돌아간다
const BOUNCE = .83;      // 장면마다 남는 출렁임 (0 ~ 1). 1 에 가까울수록 오래 통통거린다. .65 쯤이면 탄성이 거의 없다
const TAP = .1;          // 커져 있는 곳을 다시 건드릴 때 한 번 더 통 튀는 세기. 0 이면 안 튄다
const KEEP = 3;          // 손이 벗어난 뒤 커진 채로 머무는 시간(초)
const SPACE = 1.1;       // 확대되는 원끼리 떨어지는 간격 (반지름의 배율). 손이 이만큼 벗어나면 새 원이 커진다
const MOST = 64;         // 동시에 커져 있을 수 있는 원의 최대 개수

let art, view, gl, uniform, spots = [], on = false, last = 0;   // spots : 지금 확대 중인 곳들. s : 커진 정도 (다 커지면 1, 튈 때는 넘친다), v : 그 빠르기, seen : 손이 마지막으로 닿은 때

function resize() {
  view.width = innerWidth * devicePixelRatio; view.height = innerHeight * devicePixelRatio;
  rest();
}

// 그래픽 카드 준비 : 원 안의 점은 가운데 쪽의 그림을 가져와 보여 준다 (그래서 커 보인다). 가장자리로 갈수록 원래대로
function setup() {
  gl = view.getContext('webgl');
  if (!gl) return false;
  const shader = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `
    attribute vec2 corner; uniform vec2 screen; varying vec2 at;
    void main() { at = corner * screen; gl_Position = vec4(corner.x * 2.0 - 1.0, 1.0 - corner.y * 2.0, 0.0, 1.0); }`));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
    precision highp float; uniform sampler2D art; uniform vec2 screen; uniform vec3 spots[${MOST}]; uniform int count; uniform float radius, pull; varying vec2 at;
    void main() {
      vec2 from = at;
      for (int i = 0; i < ${MOST}; i++) {
        if (i >= count) break;
        vec2 d = from - spots[i].xy; float t = dot(d, d) / (radius * radius);
        if (t < 1.0) from = spots[i].xy + d * (1.0 - pull * spots[i].z * (1.0 - t) * (1.0 - t));
      }
      gl_FragColor = texture2D(art, from / screen);
    }`));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  uniform = Object.fromEntries(['screen', 'spots', 'count', 'radius', 'pull'].map(k => [k, gl.getUniformLocation(program, k)]));
  return true;
}

// 원래 캔버스로 돌아간다
function rest() {
  on = false;
  view.style.display = 'none'; art.style.opacity = '';
}

function render() {
  const list = new Float32Array(MOST * 3);                 // 원마다 (x, y, 커진 정도)
  spots.forEach((p, i) => list.set([p.x, p.y, p.s], i * 3));
  gl.viewport(0, 0, view.width, view.height);
  gl.uniform2f(uniform.screen, innerWidth, innerHeight); gl.uniform3fv(uniform.spots, list); gl.uniform1i(uniform.count, spots.length);
  gl.uniform1f(uniform.radius, innerHeight * SIZE); gl.uniform1f(uniform.pull, 1 - 1 / ZOOM);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

return {
  // 처음 한 번 : source 는 균사를 그리는 캔버스, canvas 는 확대된 모습을 보여 줄 캔버스
  start(source, canvas) {
    art = source; view = canvas;
    document.documentElement.style.setProperty('--lens', SIZE * 200 + 'vh');   // 손 동그라미 크기 (index.html)
    if (!setup()) { uniform = null; return; }              // 그래픽 카드를 못 쓰면 확대 없이
    resize(); addEventListener('resize', resize);
  },
  // 편 손이 (ax, ay) 에서 (bx, by) 로 갔다. 손이 보이는 동안 계속 불린다
  // 원은 손이 닿은 자리에 머문다 : 가까운 원이 있으면 그 원의 시간을 늘리고, 없으면 새 원. 빠르게 지나가도 길을 따라 빠짐없이
  touch(ax, ay, bx, by) {
    if (!uniform) return;
    const now = performance.now(), gap = innerHeight * SIZE * SPACE, steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (gap / 2)));
    for (let i = 1; i <= steps; i++) {
      const x = ax + (bx - ax) * i / steps, y = ay + (by - ay) * i / steps, far = p => Math.hypot(p.x - x, p.y - y);
      let spot = spots.filter(p => far(p) < gap).sort((p, q) => far(p) - far(q))[0];
      if (!spot) {
        spots.push(spot = { x, y, s: 0, v: 0, seen: now });
        if (spots.length > MOST) spots.splice(spots.indexOf(spots.reduce((p, q) => q.seen < p.seen ? q : p)), 1);   // 넘치면 가장 오래전에 닿은 것부터
      }
      if (now - spot.seen > 300) spot.v += TAP;                    // 손이 떠났다가 다시 닿았다
      spot.seen = now;
    }
    if (!on) { on = true; last = now; }
  },
  // 매 장면 : 균사를 다 그린 뒤에 부른다
  frame() {
    if (!on) return;
    const now = performance.now(), kept = p => now - p.seen < KEEP * 1000;
    for (let n = Math.min(4, Math.max(1, Math.round((now - last) / (1000 / 60)))); n > 0; n--)
      for (const p of spots) {                              // 용수철처럼 : 목표를 살짝 넘어갔다가 돌아오며 잦아든다
        p.v = (p.v + ((kept(p) ? 1 : 0) - p.s) * (kept(p) ? SPRING : RELEASE)) * BOUNCE;
        p.s += p.v;
      }
    last = now;
    spots = spots.filter(p => kept(p) || Math.abs(p.s) > .01 || Math.abs(p.v) > .003);
    if (!spots.length) return rest();
    render();
    view.style.display = 'block'; art.style.opacity = 0;
  },
  reset() { if (!uniform) return; spots = []; rest(); },
  debug: () => ({ on, spots: spots.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), s: +p.s.toFixed(2) })) }),
};
})();

/* 첫 화면의 본회의장. 의석 300석을 3D로 세우고, 작년 말과 올해 말이 켜지는 자리를 보여 줍니다.
   같은 말이 다시 나오면 두 자리가 이어지고 회의장 전체에 빛이 번집니다. 말과 판정은 모두 실제 회의록에서 온 것입니다. */
const mat = {
  look(e, c) { const z = norm3([e[0] - c[0], e[1] - c[1], e[2] - c[2]]), x = norm3([z[2], 0, -z[0]]), y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], d = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]; },
  lens(f, a, n, r) { const t = 1 / Math.tan(f / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, (2 * r * n) / (n - r), 0]; },
  mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3]; return o; },
};
const norm3 = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const ease3 = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

class Chamber {
  constructor(canvas) {
    const g = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!g) throw new Error("webgl2");
    Object.assign(this, { c: canvas, g, on: false, sharp: 2, slow: 0, t0: performance.now(), tone: [.93, .8, .56], scene: null, hand: [0, 0], lean: [0, 0] });
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.seats(); this.build();
    addEventListener("pointermove", (e) => { this.hand = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1]; }, { passive: true });
    new ResizeObserver(() => { this.fit(); if (this.still) this.draw(performance.now()); }).observe(canvas);
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.on = false; });
    this.fit();
  }
  seats() {                                             // 국회 의석과 같은 300석. 아홉 줄, 통로 넷
    const rows = 9, R = Array.from({ length: rows }, (_, i) => 4.3 + i * 1.02), sum = R.reduce((a, b) => a + b), out = []; let left = 300;
    R.forEach((r, i) => {
      const n = i === rows - 1 ? left : Math.round(300 * r / sum); left -= n;
      for (let j = 0; j < n; j++) { const u = (j + .5) / n, a = (u - .5) * 2.62 + (Math.floor(u * 5) - 2) * .035; out.push({ a, r, i, x: Math.sin(a) * r, y: i * .36, z: -Math.cos(a) * r, e: 0, c: 0 }); }
    });
    this.list = out;
  }
  prog(v, f) {
    const g = this.g, p = g.createProgram();
    for (const [k, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]]) { const o = g.createShader(k); g.shaderSource(o, "#version 300 es\nprecision highp float;\n" + s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o)); g.attachShader(p, o); }
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p));
    return { p, u: (n) => (p[n] ??= g.getUniformLocation(p, n)) };
  }
  build() {
    const g = this.g, V = [];
    const box = (x, y, z, w, h, d, kind, use = [0, 1, 2, 3, 4]) => {
      const F = [[[0, 0, 1], [1, 0, 0], [0, 1, 0], w, h, d], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], w, h, d], [[1, 0, 0], [0, 0, -1], [0, 1, 0], d, h, w], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], d, h, w], [[0, 1, 0], [1, 0, 0], [0, 0, -1], w, d, h]];
      for (const [n, s, t, a, b, k] of F.filter((_, i) => use.includes(i))) for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]])
        V.push(x + n[0] * k + s[0] * a * p + t[0] * b * q, y + n[1] * k + s[1] * a * p + t[1] * b * q, z + n[2] * k + s[2] * a * p + t[2] * b * q, ...n, p, q, a, b, kind);
    };
    box(0, .2, .2, .338, .2, .012, 0, [0]); box(0, .41, .1, .338, .016, .115, 1, [0, 4]);          // 줄마다 이어진 책상
    box(0, .57, -.2, .2, .27, .03, 2, [0, 1]); box(0, .4, -.1, .19, .03, .12, 3, [0, 4]);          // 등받이가 둥근 의자
    this.count = V.length / 11;
    this.solid = this.prog(`
      layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 q; layout(location=3) in vec4 at; layout(location=4) in vec2 lit; layout(location=5) in float kd;
      uniform mat4 vp; uniform float flip, sweep, down; out vec3 N, W; out vec4 Q; out vec3 L; flat out float K;
      void main() { float s = sin(at.w), c = cos(at.w); mat3 m = mat3(c, 0., s, 0., 1., 0., -s, 0., c); vec3 w = m * p + at.xyz; N = m * n; W = w; Q = q; K = kd;
        float d = at.w - sweep; L = vec3(lit, exp(-d * d / .05)); w.y *= flip; gl_Position = vp * vec4(w, 1.); gl_Position.y -= down * gl_Position.w; }`, `
      in vec3 N, W, L; in vec4 Q; flat in float K; uniform vec3 eye, tone; uniform float flip, wake; out vec4 o;
      void main() { vec3 n = normalize(N), v = normalize(eye - W), l = normalize(vec3(.2, 1., .7)); vec2 c = Q.xy * Q.zw; float px = max(fwidth(c.x), fwidth(c.y)), edge = 0., cut = 1.;
        if (K > 1.5 && K < 2.5) {                      // 등받이: 위쪽이 둥글고, 테두리에 금줄, 가운데가 도톰합니다
          float rad = .12, q = c.y < 0. ? .035 : rad; vec2 d = abs(c) - (Q.zw - q); float sd = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - q;
          cut = clamp(.5 - sd / px, 0., 1.); if (cut < .02) discard;
          edge = (1. - smoothstep(px * .5 + .004, px * 1.5 + .011, abs(sd + .013))) * smoothstep(-.9, .3, Q.y); n = normalize(n + vec3(c.x * 2.6, c.y * 1.5, 0.) * smoothstep(-.12, 0., sd));
        } else if (K < .5) edge = (1. - smoothstep(px * .5, px * 1.6 + .004, Q.w - c.y - .02)) * .9 + (1. - smoothstep(px * .5, px * 1.5 + .002, abs(c.y + .12))) * .35;
        else if (K < 1.5) edge = n.y > .5 ? (1. - smoothstep(px * .5, px * 1.6 + .006, Q.w - abs(c.y))) * .7 : .9;
        vec3 h = normalize(l + v), gold = vec3(.93, .78, .52), hot = mix(vec3(.86, .9, 1.), tone, L.y);
        float dist = length(eye - W), fog = clamp(exp(-(dist - 8.5) * .055), 0., 1.), diff = max(dot(n, l), 0.), spec = pow(max(dot(n, h), 0.), 28.), rim = pow(1. - max(dot(n, v), 0.), 3.);
        vec3 body = K > 1.5 ? vec3(.062, .058, .064) : vec3(.05, .043, .036); body *= .55 + .45 * smoothstep(-1., 1., Q.y);
        vec3 col = body * (.45 + 1.5 * diff) + gold * spec * (.13 + 1.25 * L.z) + gold * rim * .06 + gold * body * L.z * 3.2;
        col += gold * edge * (.2 + 1.5 * L.z) * wake;
        col += hot * L.x * (K > 1.5 ? .34 + .5 * diff + 1.1 * edge : .1 + .5 * edge); col = col / (1. + max(col.r, col.g) * .22);
        col *= mix(.07, 1., fog);
        float a = cut; if (flip < 0.) { a = .3 * exp(-W.y * 1.6) * cut; col *= .85; }
        o = flip < 0. ? vec4(col * a, a) : vec4(col, a); }`);
    this.sprite = this.prog(`
      layout(location=0) in vec2 p; layout(location=1) in vec4 at; layout(location=2) in vec3 lit;
      uniform mat4 vp; uniform vec3 right; uniform float down; out vec2 P; out vec3 L;
      void main() { P = p; L = lit; float tall = lit.z; vec3 w = at.xyz + right * p.x * at.w + vec3(0., 1., 0.) * (tall > 0. ? (p.y * .5 + .5) * tall : p.y * (tall < 0. ? -tall : at.w)); gl_Position = vp * vec4(w, 1.); gl_Position.y -= down * gl_Position.w; }`, `
      in vec2 P; in vec3 L; uniform vec3 tone; out vec4 o;
      void main() { vec3 hot = mix(vec3(.8, .86, 1.), tone, L.y); float a = L.z < 0. ? pow(max(0., 1. - abs(P.x)), 3.) * exp(-P.y * P.y * 14.) : L.z > 0. ? pow(max(0., 1. - abs(P.x)), 2.2) * pow(max(0., .5 - P.y * .5), 1.6) * .5 : pow(max(0., 1. - length(P)), 2.6);
        o = vec4(hot * a * L.x, 0.); }`);
    this.floor = this.prog(`layout(location=0) in vec2 p; uniform mat4 vp; uniform float down; out vec2 P; void main() { P = p * 16.; gl_Position = vp * vec4(P.x, 0., P.y, 1.); gl_Position.y -= down * gl_Position.w; }`, `
      in vec2 P; uniform float t, beat; uniform vec3 tone; out vec4 o;
      void main() { float r = length(P), w = fwidth(r) * 1.2 + .004, line = 0.; for (int i = 0; i < 4; i++) { float q = 1.1 + float(i) * .72; line += (1. - smoothstep(w * .4, w * 1.6, abs(r - q))) * (.5 - float(i) * .1); }
        float a = atan(P.x, -P.y), run = pow(.5 + .5 * cos(a * 2. - t * .7), 8.); float glow = exp(-r * r * .16) * .13;
        float wave = beat < 1. ? exp(-pow((r - beat * 13.) / .55, 2.)) * (1. - beat) * .55 : 0.;
        o = vec4(vec3(.93, .78, .52) * (line * (.22 + .9 * run) + glow) + tone * wave, 0.); }`);
    const buf = (data, use = g.STATIC_DRAW) => { const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, data, use); return b; };
    const att = (i, n, stride, off, div = 0) => { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, stride * 4, off * 4); g.vertexAttribDivisor(i, div); };
    this.va = g.createVertexArray(); g.bindVertexArray(this.va);
    buf(new Float32Array(V)); att(0, 3, 11, 0); att(1, 3, 11, 3); att(2, 4, 11, 6); att(5, 1, 11, 10);
    buf(new Float32Array(this.list.flatMap((s) => [s.x, s.y, s.z, s.a]))); att(3, 4, 4, 0, 1);
    this.lit = new Float32Array(600); this.litB = buf(this.lit, g.DYNAMIC_DRAW); att(4, 2, 2, 0, 1);
    this.vs = g.createVertexArray(); g.bindVertexArray(this.vs);
    buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); att(0, 2, 2, 0);
    this.dots = new Float32Array(1200 * 7); this.dotB = buf(this.dots, g.DYNAMIC_DRAW); att(1, 4, 7, 0, 1); att(2, 3, 7, 4, 1);
    this.vf = g.createVertexArray(); g.bindVertexArray(this.vf); buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); att(0, 2, 2, 0);
    this.dust = Array.from({ length: 90 }, (_, i) => [Math.sin(i * 12.9) * 7, (i * .618 % 1) * 5.4, -3 - (i * .377 % 1) * 8, i * 1.7]);
  }
  fit() {
    const r = this.c.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, this.sharp); if (!r.width) return;
    this.w = r.width; this.h = r.height; this.c.width = Math.round(r.width * d); this.c.height = Math.round(r.height * d);
  }
  play(on) { on = on && !document.hidden; if (on === this.on) return; this.on = on; if (!on) return; this.fit(); const loop = (t) => { if (!this.on) return; this.pace(t); this.draw(t); if (!this.still) requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  pace(t) {                                             // 느린 기기에서는 선명도를 낮춰 끊기지 않게 합니다
    const d = t - (this.last || t); this.last = t; if (d > 0 && d < 400) this.slow += d > 30 ? 1 : -.5; this.slow = Math.max(0, this.slow);
    if (this.slow > 36 && this.sharp > .75) { this.sharp = this.sharp > 1.5 ? 1.25 : this.sharp > 1 ? 1 : .75; this.slow = 0; this.fit(); if (this.sharp <= 1) document.body.classList.add("lite"); }
  }
  pick(side, k) { const l = this.list.filter((s) => (this.w < this.h ? s.i >= 6 : s.i >= 5 && s.i <= 7) && s.a * side > (this.w < this.h ? .08 : .2) && s.a * side < (this.w < this.h ? .2 : .6)); return l[Math.floor(((k * .618 + .37) % 1) * l.length)]; }
  tell(step, tone, k) {                                 // step 1: 작년 말, 2: 올해 말, 3: 판정
    const t = performance.now(); if (step === 1) this.scene = { a: this.pick(-1, k), b: this.pick(1, k + 3), at: [t, 0, 0] }; else if (this.scene) this.scene.at[step - 1] = t; if (tone) this.tone = tone; if (this.still) this.draw(t);
  }
  draw(t) {
    const g = this.g, s = this.scene, wide = this.w / this.h, up = this.still ? 1 : ease3((t - this.t0) / 2400), sec = this.still ? 3 : (t - this.t0) / 1000;
    const since = (i) => (s?.at[i] ? (this.still ? 9 : (t - s.at[i]) / 1000) : -1), A = since(0), B = since(1), C = since(2);
    g.viewport(0, 0, this.c.width, this.c.height); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    this.lean = this.lean.map((x, i) => x + (this.hand[i] - x) * .035);
    const tall = Math.min(1, Math.max(0, (1.25 - wide) / .75)), turn = (this.still ? 0 : Math.sin(sec * .12) * .13) + this.lean[0] * .09, far = 9.6 + tall * 5.4 + (1 - up) * 5, y = 4.3 + tall * 2.5 + (1 - up) * 4 - this.lean[1] * .35;
    const eye = [Math.sin(turn) * far, y, Math.cos(turn) * far - 3.2], at = [0, 1.25 + tall * .3, -5.6], vp = mat.mul(mat.lens((40 - tall * 3) * Math.PI / 180, wide, .5, 60), mat.look(eye, at)), down = this.down ?? (.24 - tall * .02);
    // 자리마다 빛의 세기
    const wake = (x) => ease3((sec - .25 - x.i * .13) * 1.6);
    this.list.forEach((x, i) => {
      let e = this.still ? 0 : Math.max(0, 1 - Math.abs(sec - .5 - x.i * .13 - Math.abs(x.a) * .25) / .32) * .75, c = 1;
      if (s) {
        if (x === s.a) { const v = ease3(A * 3); e = Math.max(e, v * (B > 0 && C < 0 ? .7 : 1)); c = C > 0 ? ease3(C * 3) : 0; }
        if (x === s.b && B > 0) e = Math.max(e, ease3(B * 3));
        if (C > 0) { const d = Math.min(Math.hypot(x.x - s.a.x, x.z - s.a.z), Math.hypot(x.x - s.b.x, x.z - s.b.z)), v = Math.exp(-(((d - C * 7.2) / .85) ** 2)) * Math.max(0, 1 - C / 2.4), stay = Math.max(0, .2 - d * .02) * ease3((C * 7.2 - d) * .8) * (.7 + .3 * Math.sin(sec * 2 + i)); e = Math.max(e, v, this.still ? .12 : stay); }
      }
      this.lit[i * 2] = e; this.lit[i * 2 + 1] = c;
    });
    g.bindBuffer(g.ARRAY_BUFFER, this.litB); g.bufferSubData(g.ARRAY_BUFFER, 0, this.lit);
    const sweep = this.still ? .35 : Math.sin(sec * .55) * 1.7;
    g.enable(g.DEPTH_TEST); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    const seat = (flip) => { const p = this.solid; g.useProgram(p.p); g.uniformMatrix4fv(p.u("vp"), false, vp); g.uniform1f(p.u("flip"), flip); g.uniform1f(p.u("sweep"), sweep); g.uniform1f(p.u("down"), down); g.uniform3fv(p.u("eye"), eye); g.uniform3fv(p.u("tone"), this.tone); g.uniform1f(p.u("wake"), wake({ i: 4 })); g.bindVertexArray(this.va); g.drawArraysInstanced(g.TRIANGLES, 0, this.count, 300); };
    if (this.sharp > .75) { seat(-1); g.clear(g.DEPTH_BUFFER_BIT); }
    g.depthMask(false); g.blendFunc(g.ONE, g.ONE);
    { const p = this.floor; g.useProgram(p.p); g.uniformMatrix4fv(p.u("vp"), false, vp); g.uniform1f(p.u("down"), down); g.uniform1f(p.u("t"), sec); g.uniform1f(p.u("beat"), C > 0 && !this.still ? Math.min(1, C / 1.8) : 1); g.uniform3fv(p.u("tone"), this.tone); g.bindVertexArray(this.vf); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }
    g.depthMask(true); g.disable(g.BLEND); g.enable(g.SAMPLE_ALPHA_TO_COVERAGE); seat(1); g.disable(g.SAMPLE_ALPHA_TO_COVERAGE); g.enable(g.BLEND);
    // 빛 번짐, 빛기둥, 두 자리를 잇는 호, 먼지
    let n = 0; const put = (x, y, z, size, e, c, tall1 = 0) => { if (n < 1200 && e > .004) this.dots.set([x, y, z, size, e, c, tall1], n++ * 7); };
    this.list.forEach((x, i) => { const e = this.lit[i * 2]; if (e > .05) put(x.x, x.y + .42, x.z, .55 + e * .5, e * .5, this.lit[i * 2 + 1]); });
    if (s) {
      for (const [x, v, c] of [[s.a, A, C > 0 ? ease3(C * 3) : 0], [s.b, B, 1]]) if (v > 0) { put(x.x, x.y + .45, x.z, 2.1, ease3(v * 3) * .5, c); put(x.x, x.y + .3, x.z, .62, ease3(v * 2) * .85, c, 6.5); if (C > 0) put(x.x, x.y + .5, x.z, 3.6, (this.still ? .35 : Math.max(.16, 1.3 * Math.exp(-C * 1.6))) * ease3(C * 6), 1, -.12); }
      if (C > 0) { const go = this.still ? 1 : ease3(C * 1.5); const many = tall > .5 ? 110 : 220; for (let k = 0; k <= many * go; k++) { const u = k / many, tip = Math.exp(-(((u - go) / .06) ** 2)); put(s.a.x + (s.b.x - s.a.x) * u, s.a.y + (s.b.y - s.a.y) * u + .5 + Math.sin(u * Math.PI) * (.95 + tall * .6), s.a.z + (s.b.z - s.a.z) * u, .12 + tip * .5, (tall > .5 ? .42 : .3) + tip * .5, 1); } }
    }
    for (const d of this.dust) put(d[0] + Math.sin(sec * .11 + d[3]) * .8, (d[1] + sec * .05) % 5.4, d[2] + Math.cos(sec * .09 + d[3]) * .6, .035, .5 * up * (.5 + .5 * Math.sin(sec * .8 + d[3])), 1);
    g.depthMask(false); g.disable(g.DEPTH_TEST); g.blendFunc(g.ONE, g.ONE);
    { const p = this.sprite, z = norm3([eye[0] - at[0], 0, eye[2] - at[2]]); g.useProgram(p.p); g.uniformMatrix4fv(p.u("vp"), false, vp); g.uniform3fv(p.u("right"), [z[2], 0, -z[0]]); g.uniform1f(p.u("down"), down); g.uniform3fv(p.u("tone"), this.tone); g.bindVertexArray(this.vs); g.bindBuffer(g.ARRAY_BUFFER, this.dotB); g.bufferSubData(g.ARRAY_BUFFER, 0, this.dots, 0, n * 7); g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, n); }
    g.depthMask(true);
  }
}

/* ---------- 첫 화면의 장면: 작년 말, 올해 말, 판정이 차례로 나옵니다. 누르면 그 두 해의 영상을 듣습니다 ---------- */
let dome = null, sceneTurn = 0, showing = null;
const TONES = { "조건부 검토": [.98, .82, .52], 약속: [.62, .88, .72], 회피: [1, .62, .56], "단순 설명": [.8, .82, .9] };
const atFront = () => document.body.dataset.view === "home" && document.body.dataset.tab === "front" && $("#records").hidden && $("#answer").hidden && !document.querySelector("dialog[open]");
const hours = (s) => `${Math.floor(s / 3600)}시간 ${Math.floor(s / 60) % 60}분`;
// 실제 국감에서 고른 질의와 답변이 한 줄씩 적히는 모습입니다. 질의한 자리와 답한 자리에 차례로 불이 켜집니다
async function playFront() {
  const n = ++sceneTurn, here = () => n === sceneTurn && atFront(), still = matchMedia("(prefers-reduced-motion: reduce)").matches, box = $("#show1");
  if (!dome && dome !== false) try { dome = new Chamber($("#chamber")); } catch { dome = false; document.body.classList.add("flat3d"); }
  dome && dome.play(atFront()); if (!atFront()) return;
  let d; try { d = (await api("reel")).front; } catch { return; } if (!here()) return;
  const l = d.scenes, pause = async (ms) => { for (let t = 0; t < ms && here(); t += 100) await sleep(100); while (here() && document.hidden) await sleep(400); return here(); };
  const words = (p, t) => { p.replaceChildren(...`“${t}”`.split(" ").map((w) => el("span", {}, w + " "))); return [...p.children]; };
  $("#sver").textContent = "끝나면 보고서가 채워져 있습니다"; $("#stopic").textContent = "실제 국감에서 앱이 적은 말입니다";
  for (let k = 0; here(); k = (k + 1) % l.length) {
    const it = l[k], a = words($("#s25"), it.q), b = words($("#s26"), it.a), clock1 = (p) => { $("#ftime").textContent = spoke(it.sec * p); };
    const speak = async (spans, each = () => {}) => { let i = 0; for (const x of spans) { x.className = "on"; each(++i / spans.length); if (!await pause(still ? 0 : 1700 / spans.length)) return false; } return true; };
    showing = it; box.className = "show1"; box.style.setProperty("--t", TONES[it.label].map((x) => Math.round(x * 255)).join(" ")); box.setAttribute("aria-label", `의원의 질의 “${it.q}” ${it.kind}. 기관의 답변 “${it.a}” ${it.label}. 눌러서 맡은 국감 고르기`);
    $("#fwho").textContent = "의원의 질의"; $("#fkind").textContent = it.kind; $("#fby").textContent = "기관의 답변"; $("#flabel").textContent = `${it.label}, ${it.note}`; clock1(still ? 1 : 0);
    if (still) { box.classList.add("a", "a2", "b", "c"); [...a, ...b].forEach((x) => { x.className = "on"; }); dome && (dome.tell(1, TONES[it.label], k), dome.tell(2), dome.tell(3)); return; }
    if (!await pause(k || dome.told ? 350 : 1300)) return;
    box.classList.add("a"); dome && dome.tell(1, TONES[it.label], k); if (!await speak(a, clock1) || !await pause(250)) return;
    box.classList.add("a2"); if (!await pause(700)) return;
    box.classList.add("b"); dome && dome.tell(2); if (!await speak(b) || !await pause(300)) return;
    box.classList.add("c"); dome && (dome.tell(3), dome.told = true); if (!await pause(4600)) return;
    box.classList.add("bye"); if (!await pause(420)) return;
  }
}
document.addEventListener("visibilitychange", () => dome && dome.play(atFront()));

/* ---------- 메뉴: 첫 화면은 하나만 보여 주고, 나머지는 자리마다 나눠 둡니다 ---------- */
function goto1(tab, keep = true) {
  if (document.body.dataset.view !== "home" || !$("#records").hidden || !$("#answer").hidden || tab === "front" || (tab !== "find" && $("#box").matches(".finding, .planning"))) home();          // 찾던 결과는 접고 옮깁니다
  else if (tab === "find" && $("#box").matches(".finding, .planning")) { $("#text").value = ""; unplan(); }
  document.body.dataset.tab = tab; scrollTo(0, 0);
  if (keep && history.state?.tab !== tab) history.pushState({ tab }, "");
  tab === "find" ? tvPlay() : tvStop(); playFront(); marks();
}
function marks() { const v = document.body.dataset.view, t = document.body.dataset.tab, on = v === "about" ? "toabout" : v === "report" ? "toreport" : v !== "home" ? "" : !$("#records").hidden ? "tomore" : { front: "tohome", find: "tofind" }[t] || "tomore"; for (const b of document.querySelectorAll(".top nav button")) b.id === on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); }
new MutationObserver(() => { marks(); if (!atFront()) { sceneTurn++; dome && dome.play(false); } }).observe(document.body, { attributes: true, attributeFilter: ["data-view", "data-tab"] });
{ const w = new MutationObserver(() => (atFront() ? playFront() : (sceneTurn++, dome && dome.play(false)))); for (const d of document.querySelectorAll("dialog")) w.observe(d, { attributes: true, attributeFilter: ["open"] }); }          // 다른 창이 열려 있는 동안에는 그리지 않습니다
history.replaceState({ tab: "front" }, ""); addEventListener("popstate", (e) => { const open = document.querySelector("dialog[open]"); if (open) { open.close(); history.pushState({ tab: document.body.dataset.tab }, ""); return; } goto1(e.state?.tab || "front", false); });
for (const [id, tab] of [["home", "front"], ["tohome", "front"], ["pick1", "find"], ["tofind", "find"], ["totwice", "twice"], ["tomore", "more"], ["mask", "ask"], ["mwatch", "ask"], ["askback", "more"]]) $("#" + id).onclick = () => goto1(tab);
$("#show1").onclick = () => $("#pick1").click();
$("#mreport").onclick = () => $("#full").click(); $("#mplay").onclick = () => run(async () => playReal((await api("reel")).front.scenes[1].at - 30));
for (const id of ["learn1", "tolearn", "mlearn"]) $("#" + id).onclick = () => learn().catch(fail);
$("#mabout").onclick = () => $("#toabout").click(); $("#mlive").onclick = () => { goto1("find"); $("#now2").click(); };
playFront(); marks();

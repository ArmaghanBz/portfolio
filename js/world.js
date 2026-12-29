// A small WebGL2 renderer for the Pakistan map: toon light, ink outlines, sun shadows.
// Scrolling drives the truck along the highway while a day passes, dawn to night.
(() => {
  const root = document.documentElement, canvas = document.getElementById('world');
  const fail = () => root.classList.add('no3d');
  const gl = window.WORLD && window.DecompressionStream && canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return fail();
  const still = () => root.classList.contains('still');
  const mix = (a, b, k) => a + (b - a) * k, mixV = (a, b, k) => a.map((x, i) => mix(x, b[i], k));
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = k => k * k * (3 - 2 * k);

  // ---- Matrices (column-major, z is up)
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
  const look = (e, t, up = [0, 0, 1]) => { const f = norm(sub(e, t)), r = norm(cross(up, f)), u = cross(f, r); return new Float32Array([r[0], u[0], f[0], 0, r[1], u[1], f[1], 0, r[2], u[2], f[2], 0, -dot(r, e), -dot(u, e), -dot(f, e), 1]); };
  const persp = (fov, asp, n, f, sx, sy) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, -sx, -sy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); };
  const ortho = (s, n, f) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]);
  // move, turn (z), pitch (y), roll (x), scale
  const place = (p, z = 0, y = 0, x = 0, s = 1) => {
    const a = Math.cos(z), b = Math.sin(z), c = Math.cos(y), d = Math.sin(y), e = Math.cos(x), f = Math.sin(x);
    return new Float32Array([a * c * s, b * c * s, -d * s, 0, (a * d * f - b * e) * s, (b * d * f + a * e) * s, c * f * s, 0, (a * d * e + b * f) * s, (b * d * e - a * f) * s, c * e * s, 0, p[0], p[1], p[2], 1]);
  };

  // ---- Shaders
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float;' + s); gl.compileShader(o); gl.attachShader(p, o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o));
    }
    ['aP', 'aN', 'aC'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
    gl.linkProgram(p);
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const VERT = `in vec3 aP; in vec3 aN; in vec4 aC; uniform mat4 uVP, uM; uniform float uFlap, uInk; out vec3 vW; out vec3 vC;
    void main(){ vec3 p = aP * (32. / 32767.); p.z += uFlap * aC.a * .3; vec4 w = uM * vec4(p, 1.); w.xyz += normalize(mat3(uM) * aN) * uInk; vW = w.xyz; vC = aC.rgb; gl_Position = uVP * w; }`;
  const toon = program(VERT, `in vec3 vW; in vec3 vC; out vec4 o;
    uniform mat4 uSunVP; uniform highp sampler2DShadow uShadow; uniform vec3 uSun, uLit, uMid, uDark, uFog, uEye, uTruck, uAhead; uniform vec4 uLamps[12]; uniform float uNight, uSea, uTime, uGlow, uFar;
    float sun(vec3 n){ vec4 s = uSunVP * vec4(vW + n * .03, 1.); vec3 q = s.xyz * .5 + .5; if (any(greaterThan(abs(s.xy), vec2(.99)))) return 1.; float a = 0.; vec2 t = 1. / vec2(textureSize(uShadow, 0)); for (int i = 0; i < 4; i++) a += texture(uShadow, vec3(q.xy + (vec2(i & 1, i >> 1) - .5) * 1.4 * t, q.z - .0009)); return a / 4.; }
    void main(){
      vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); vec3 c = vC;
      if (uSea > .5) { n = vec3(0, 0, 1); vec2 q = vW.xy * vec2(1.1, 2.6); float w = sin(q.x + sin(q.y * .7 + uTime * .3) * 2.) * sin(q.y + uTime * .5); c = mix(c, c * 1.14, smoothstep(.93, .97, w)); }
      float d = dot(n, uSun), s = sun(n);
      vec3 l = mix(uDark, mix(uMid, uLit, smoothstep(.40, .43, d)), smoothstep(.08, .11, d) * s);
      if (uSea > .5) l = mix(l, vec3(dot(l, vec3(.333))) * 1.04, .75 * (1. - uNight));
      float warm = 0.; for (int i = 0; i < 12; i++) { float r = length((vW - uLamps[i].xyz) * vec3(1, 1, .7)) / uLamps[i].w; warm += (1. - smoothstep(.75, 1., r)) * .3 + (1. - smoothstep(.4, .62, r)) * .4; }
      vec3 h = vW - uTruck; float f = dot(h, uAhead), side = length(h - uAhead * f); warm += smoothstep(0., .15, f) * (1. - smoothstep(1.5, 3.2, f)) * (1. - smoothstep(.08 + max(f, 0.) * .26, .12 + max(f, 0.) * .3, side)) * .9;
      c = c * (l + vec3(1.05, .74, .36) * min(warm, 1.) * uNight) + c * uGlow * uNight * .7;
      o = vec4(mix(c, uFog, smoothstep(uFar, uFar * 2.6, length(vW - uEye))), 1.);
    }`);
  const ink = program(VERT, 'in vec3 vW; in vec3 vC; out vec4 o; uniform vec3 uFog; void main(){ o = vec4(uFog, 1.); }');
  const depth = program(VERT, 'out vec4 o; void main(){ o = vec4(1); }');
  const sky = program('out vec2 v; void main(){ v = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(v, .9999, 1.); }', `in vec2 v; out vec4 o; uniform mat4 uCam; uniform vec2 uTan, uShift; uniform vec3 uFog, uTop; uniform float uNight, uTime;
    float h(vec3 p){ return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
    void main(){ vec3 d = normalize(mat3(uCam) * vec3((v + uShift) * uTan, -1.)); vec3 c = mix(uFog, uTop, smoothstep(-.02, .42, d.z));
      vec3 g = d * 70., id = floor(g); float r = h(id); vec3 k = fract(g) - .5; float st = step(.93, r) * (1. - smoothstep(0., .22 * fract(r * 91.) + .12, length(k))) * (.65 + .35 * sin(uTime * 2. + r * 400.));
      c += st * uNight * smoothstep(.02, .2, d.z); float m = distance(d, normalize(vec3(.03, 1., .105))); c = mix(c, vec3(1., .96, .82), (1. - smoothstep(.032, .034, m)) * uNight); c += vec3(.35, .4, .6) * (1. - smoothstep(.03, .2, m)) * uNight * .35; o = vec4(c, 1.); }`);

  // ---- Time of day at each stop: light, mid, shadow, horizon, sky top, night
  const DAY = [
    [[1.1, .95, .84], [.9, .76, .8], [.56, .5, .74], [1, .73, .6], [.45, .66, .86], .0],
    [[1.12, .98, .86], [.88, .78, .84], [.52, .5, .74], [1, .8, .66], [.42, .68, .9], .0],
    [[1.04, 1.02, .97], [.8, .78, .9], [.46, .44, .68], [.72, .89, .98], [.25, .62, .9], .0],
    [[1.05, 1.02, .94], [.8, .76, .86], [.46, .42, .66], [.72, .89, .98], [.25, .62, .9], .0],
    [[1.2, .92, .64], [.92, .66, .62], [.5, .36, .56], [1, .66, .4], [.62, .5, .72], .12],
    [[.98, .64, .72], [.66, .46, .68], [.33, .27, .52], [.95, .46, .46], [.3, .25, .55], .55],
    [[.5, .54, .86], [.35, .38, .7], [.19, .2, .45], [.32, .27, .55], [.08, .1, .3], 1],
    [[.5, .58, .92], [.34, .4, .72], [.17, .2, .44], [.17, .2, .45], [.03, .05, .18], 1]
  ];

  const start = async () => {
    const bytes = Uint8Array.from(atob(window.WORLD), c => c.charCodeAt(0)); window.WORLD = 1;
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    const at = 4 + hl, nv = head.v, G = head.g;
    const upload = (t, d) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); };
    const mesh = (P, N, C, I) => {
      const v = gl.createVertexArray(); gl.bindVertexArray(v);
      upload(gl.ARRAY_BUFFER, P); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 8, 0);
      upload(gl.ARRAY_BUFFER, N); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0);
      upload(gl.ARRAY_BUFFER, C); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 4, 0);
      [0, 1, 2].forEach(i => gl.enableVertexAttribArray(i)); upload(gl.ELEMENT_ARRAY_BUFFER, I); return v;
    };
    const map = mesh(new Int16Array(buf, at, nv * 4), new Int8Array(buf, at + nv * 8, nv * 4), new Uint8Array(buf, at + nv * 12, nv * 4), new Uint32Array(buf, at + nv * 16, head.k));
    const q = 32767, sea = mesh(new Int16Array([-q, -q, 0, 0, q, -q, 0, 0, q, q, 0, 0, -q, q, 0, 0]), new Int8Array([0, 0, 127, 0, 0, 0, 127, 0, 0, 0, 127, 0, 0, 0, 127, 0]), new Uint8Array([0, 0, 0, 0].flatMap(() => [...SEA, 0])), new Uint32Array([0, 1, 2, 0, 2, 3]));
    const empty = gl.createVertexArray();

    // ---- The road, as evenly spaced points
    const R = head.road, road = [];
    for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < 16; k++) {
      const [a, b, c, d] = [R[Math.max(0, i - 1)], R[i], R[i + 1], R[Math.min(R.length - 1, i + 2)]], t = k / 16;
      road.push([0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
    const len = [0]; for (let i = 1; i < road.length; i++) len.push(len[i - 1] + Math.hypot(...sub(road[i], road[i - 1])));
    const total = len[len.length - 1];
    const onRoad = s => { s = clamp(s, 0, total - .001); let i = 1; while (len[i] < s) i++; return mixV(road[i - 1], road[i], (s - len[i - 1]) / (len[i] - len[i - 1])); };
    const near = (x, y) => { let b = 0, d = 1e9; road.forEach((p, i) => { const e = Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; b = i; } }); return len[b]; };

    // ---- Stops: how far along the road, then camera distance, pitch, yaw and what it looks at
    const STOPS = [
      { s: .5, d: 45, tilt: 45, yaw: 0, at: [.4, -.2, 0] },
      { s: near(-3, -9) + .5, d: 10.5, tilt: 33, yaw: -14 },
      { s: near(.2, -4), d: 11, tilt: 36, yaw: 12 },
      { s: near(3.5, .1), d: 8.5, tilt: 33, yaw: -16 },
      { s: near(4, 1), d: 10, tilt: 30, yaw: 14 },
      { s: near(4.4, 5), d: 10.5, tilt: 25, yaw: -10 },
      { s: total - .5, d: 9.5, tilt: 25, yaw: 14 },
      { s: total - .5, d: 17, tilt: 3, yaw: 12, at: [6.6, 7.4, 4.7] }
    ];
    const LAMPS = [[-3.6, -9.4], [-3.9, -4.8], [2.4, -3], [1.7, -.5], [3.8, -.6], [5.4, 1.9], [5.5, 3.3], [4.8, 6.4], [1.7, 6.1], [-4.1, -.2], [3.4, 5.4], [2.6, 5.9]].flatMap(([x, y]) => [x, y, .6, 1.35]);

    // ---- Scroll position to stop number: rests while a card is on screen, drives in between
    const sections = [...document.querySelectorAll('.stop')];
    let keys = [];
    const measure = () => {
      const h = innerHeight, small = innerWidth <= 760;
      keys = sections.flatMap((el, i) => {
        const top = el.getBoundingClientRect().top + scrollY, box = el.firstElementChild.getBoundingClientRect(), a = box.top + scrollY, b = box.bottom + scrollY;
        if (!i) return [[0, 0], [h * .12, 0]];
        if (i === sections.length - 1) return [[top + h * .5, i]];
        return [[a - h * (small ? .8 : .7), i - .04], [b - h * (small ? .5 : .35), i + .04]];
      });
      for (let i = 1; i < keys.length; i++) keys[i][0] = Math.max(keys[i][0], keys[i - 1][0] + 1);
    };
    const wanted = () => {
      let i = 0; while (i < keys.length - 1 && scrollY > keys[i + 1][0]) i++;
      if (i >= keys.length - 1) return keys[keys.length - 1][1];
      const [a, x] = keys[i], [b, y] = keys[i + 1], k = clamp((scrollY - a) / (b - a)); return mix(x, y, y - x > .5 ? ease(k) : k);
    };

    // ---- Shadow map
    const SM = innerWidth < 760 ? 1024 : 2048, shadow = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, shadow); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow, 0);

    let quality = 1, pace = 16, p = 0, hop = 9, px = 0, py = 0, mx = 0, my = 0, time = 0, before = 0, drawn = '', turn = 1;
    const ID = place([0, 0, 0]);
    // Everything that moves by itself
    const movers = (t, truck, heading, dist, eye) => {
      const L = [['static', ID, 0], ['sea', ID, 0, 1]], g = (n, z, y, x, d = [0, 0, 0], f = 0) => { if (!G[n]) return; const at = G[n].p.map((v, i) => v + d[i]), s = ease(clamp((Math.hypot(...sub(at, eye)) - 4) / 4)) * (BEHIND.includes(n) ? clamp(7 - p) : 1); if (s > .01) L.push([n, place(at, z, y, x, s), f]); }; // shrinks away before it can fill the camera
      const S = 1.55, tr = place(truck, heading, 0, 0, S); L.push(['truck', tr, 0]);
      for (const n of ['axle0', 'axle1']) if (G[n]) L.push([n, mul(tr, place(G[n].p, 0, dist / .11, 0)), 0]);
      g('name', 0, 0, Math.sin(t * .9) * .03, [0, 0, Math.sin(t * 1.2) * .07]);
      for (let i = 0; i < 7; i++) g('Cloud' + i, 0, 0, 0, [Math.sin(t * .12 + i * 2) * 1.2, 0, Math.sin(t * .5 + i) * .08]);
      ['Balloon_Green', 'Balloon_Purple', 'Balloon_TruckArt'].forEach((n, i) => g(n, Math.sin(t * .3 + i), 0, 0, [Math.sin(t * .2 + i) * .4, 0, Math.sin(t * .6 + i * 2) * .22]));
      // Plus is anticlockwise. Each sign matches the way that flock faces in the model.
      ['DoveFlock', 'GullFlock', 'Eagles', 'Eagle_K2', 'Parrots'].forEach((n, i) => g(n, t * [.32, -.25, .2, -.28, -.35][i], 0, 0, [0, 0, 0], Math.sin(t * [10, 7, 3.5, 3.5, 12][i])));
      g('CamelCaravan', t * .2, 0, 0, [0, 0, Math.abs(Math.sin(t * 2.4)) * .03]);
      for (let i = 0; i < 4; i++) g('Dhow' + i, Math.sin(t * .15 + i) * .25, Math.sin(t * .9 + i) * .05, Math.sin(t * 1.1 + i) * .07, [0, 0, Math.sin(t + i) * .04]);
      for (let i = 0; i < 3; i++) { const k = (t * .23 + i * .37) % 1, u = clamp(k * 2.4); g('Dolphin' + i, 0, 0, 0, [0, 0, Math.sin(u * Math.PI) * .9 - .75]); }
      for (let i = 0; i < 3; i++) g('blade' + i, 0, 0, t * 1.8 + i);
      return L;
    };
    const paint = (prog, list) => {
      gl.useProgram(prog.p); gl.bindVertexArray(map);
      for (const [n, m, flap, quiet] of list) {
        if (quiet && prog !== toon) continue;
        gl.uniformMatrix4fv(prog.u.uM, false, m); gl.uniform1f(prog.u.uFlap, flap);
        if (prog === toon) gl.uniform1f(prog.u.uGlow, n === 'name' ? .5 : 0);
        gl.drawElements(gl.TRIANGLES, G[n].n, gl.UNSIGNED_INT, G[n].i * 4);
      }
    };

    const frame = now => {
      if (root.classList.contains('no3d')) return;
      requestAnimationFrame(frame);
      const gap = now - before, dt = Math.min(.05, gap / 1000); before = now;
      if (!still()) time += dt; hop += dt;
      const w = wanted(), k = still() ? 1 : 1 - Math.exp(-dt * 5); p = Math.abs(w - p) < .0004 ? w : mix(p, w, k);
      px = mix(px, still() ? 0 : mx, 1 - Math.exp(-dt * 3)); py = mix(py, still() ? 0 : my, 1 - Math.exp(-dt * 3));
      // Slow device: draw fewer pixels rather than drop frames
      if (gap < 800 && time > 2) pace = mix(pace, dt * 1000, Math.min(.15, gap / 550)); // longer gaps mean the window is covered, not that the PC is slow
      if (pace > 26 && quality > .5) { quality -= .2; pace = 16; }
      if (pace > 42 && quality <= .5) return fail(); // no graphics card: show the still map
      const dpr = Math.min(devicePixelRatio, innerWidth < 760 ? 2 : 1.5) * quality, W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
      const state = [p, W, H, time, hop < 1].join(); if (state === drawn) return; drawn = state;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }

      const i = Math.min(STOPS.length - 2, Math.floor(p)), f = p - i, a = STOPS[i], b = STOPS[i + 1], e = ease(clamp(f)), small = innerWidth <= 760, tall = W / H;
      const s = mix(a.s, b.s, f), truck = onRoad(s), dir = norm(sub(onRoad(s + .15), onRoad(s - .15)));
      const back = w < p - .002; if (back) turn = -1; else if (w > p + .002) turn = 1;
      const heading = Math.atan2(dir[1], dir[0]) + (turn < 0 ? Math.PI : 0);
      const spot = o => o.at ? (small && o === STOPS[0] ? [-9, 1.6, 0] : o.at) : [truck[0], truck[1], truck[2] + .3];
      const far = o => o.d * (small ? (o === STOPS[0] ? 1.4 : o.at ? 1.25 : 1.2) : tall < 1.4 && o === STOPS[0] ? 1.35 : 1);
      const target = mixV(spot(a), spot(b), e), D = Math.exp(mix(Math.log(far(a)), Math.log(far(b)), e)) , rad = Math.PI / 180;
      const tilt = (mix(a.tilt, b.tilt, e) + py * 3) * rad, yaw = (mix(a.yaw, b.yaw, e) + px * 6) * rad;
      const eye = [target[0] + Math.sin(yaw) * Math.cos(tilt) * D, target[1] - Math.cos(yaw) * Math.cos(tilt) * D, target[2] + Math.sin(tilt) * D];
      // Leave room for the card: the truck sits left of it, or above it on phones
      const room = clamp(Math.min(p, STOPS.length - 1 - p)), sx = small ? 0 : -.3 * ease(room), sy = small ? .42 * ease(room) : 0;
      const V = look(eye, target), fov = 30 * rad, VP = mul(persp(fov, tall, .3, 400, sx, sy), V);

      const day = DAY[i].map((v, n) => Array.isArray(v) ? mixV(v, DAY[i + 1][n], e) : mix(v, DAY[i + 1][n], e));
      const hour = p / 7, sun = norm([mix(-.9, .75, clamp(hour * 1.5)), -.5, .55 + .35 * Math.sin(clamp(hour * 1.4) * Math.PI)]);
      const reach = clamp(D * .62, 7, 24), mid = mixV(target, [target[0], target[1] + reach * .25, target[2]], 1), LV = look(mid.map((x, n) => x + sun[n] * 40), mid), step = 2 * reach / SM;
      LV[12] = Math.round(LV[12] / step) * step; LV[13] = Math.round(LV[13] / step) * step;
      const jump = still() || hop > .7 ? 0 : Math.abs(Math.sin(hop / .7 * Math.PI * 2)) * .3 * (1 - hop / .7);
      const LVP = mul(ortho(reach, 5, 80), LV), list = movers(time, [truck[0], truck[1], truck[2] + jump], heading, s * turn, eye);

      gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE);
      gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.u.uVP, false, LVP); gl.uniform1f(depth.u.uInk, 0); paint(depth, list);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      const u = toon.u, T = Math.tan(fov / 2);
      gl.useProgram(toon.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix4fv(u.uSunVP, false, LVP); gl.uniform1f(u.uInk, 0); gl.uniform1i(u.uShadow, 0);
      gl.uniform3fv(u.uSun, sun); ['uLit', 'uMid', 'uDark', 'uFog'].forEach((n, j) => gl.uniform3fv(u[n], day[j])); gl.uniform3fv(u.uEye, eye); gl.uniform1f(u.uNight, day[5]); gl.uniform1f(u.uTime, time);
      gl.uniform4fv(u.uLamps, LAMPS); gl.uniform3fv(u.uTruck, [truck[0], truck[1], truck[2] + .2]); gl.uniform3fv(u.uAhead, dir.map(x => x * turn)); gl.uniform1f(u.uFar, Math.max(26, D * 1.5)); gl.uniform1f(u.uSea, 0);
      paint(toon, list);
      gl.uniform1f(u.uSea, 1); gl.uniformMatrix4fv(u.uM, false, place([0, 0, SEAZ], 0, 0, 0, 7)); gl.bindVertexArray(sea); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.useProgram(ink.p); gl.uniformMatrix4fv(ink.u.uVP, false, VP); gl.uniform1f(ink.u.uInk, clamp(D * .0011, .008, .04)); gl.uniform3fv(ink.u.uFog, [.09, .09, .16]); paint(ink, list);
      gl.disable(gl.CULL_FACE); gl.useProgram(sky.p); gl.bindVertexArray(empty); gl.depthFunc(gl.LEQUAL);
      gl.uniformMatrix4fv(sky.u.uCam, false, new Float32Array([V[0], V[4], V[8], 0, V[1], V[5], V[9], 0, V[2], V[6], V[10], 0, 0, 0, 0, 1])); gl.uniform2f(sky.u.uTan, T * tall, T); gl.uniform2f(sky.u.uShift, -sx, -sy);
      gl.uniform3fv(sky.u.uFog, day[3]); gl.uniform3fv(sky.u.uTop, day[4]); gl.uniform1f(sky.u.uNight, day[5]); gl.uniform1f(sky.u.uTime, time); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);

      const stop = Math.round(p); if (stop !== shown) { shown = stop; window.dispatchEvent(new CustomEvent('stop', { detail: stop })); }
      root.classList.add('ready'); root.dataset.p = p.toFixed(3);
    };
    let shown = -1;
    measure(); new ResizeObserver(measure).observe(document.body); addEventListener('resize', measure);
    addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse') { mx = ev.clientX / innerWidth * 2 - 1; my = ev.clientY / innerHeight * 2 - 1; } }, { passive: true });
    addEventListener('honk', () => { hop = 0; });
    canvas.addEventListener('webglcontextlost', fail);
    p = wanted(); requestAnimationFrame(frame);
  };
  const BEHIND = ['DoveFlock', 'Cloud1', 'Cloud2', 'Cloud4']; // these would drift behind the contact text at the last stop
  const SEA = [31, 162, 214], SEAZ = -.02;
  start().catch(e => { console.error(e); fail(); });
})();

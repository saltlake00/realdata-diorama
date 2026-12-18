/* 디오라마 키트: three.js r128 위에 얹은 작은 도구 모음.
   - 정적 부품은 색(정점색)별로 하나의 메시로 합쳐 그린다 (드로우콜 절약)
   - 시간대(0~24시) 조명, 하늘색, 밤 불빛
   - 직접 만든 2패스 틸트시프트 블러
*/
const K = (() => {
  const T = THREE;
  const K = { T, updaters: [], timeHooks: [], t: 10, night: 0 };
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  K.clamp = clamp; K.lerp = lerp; K.smooth = smooth;

  // 시드 고정 난수
  let seed = 1234567;
  K.seed = s => { seed = s >>> 0 || 1; };
  K.rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
  K.rr = (a, b) => a + (b - a) * K.rnd();
  K.pick = arr => arr[Math.floor(K.rnd() * arr.length)];

  // ---------- 합치기 버킷 ----------
  const buckets = {};
  const tmpC = new T.Color();
  function bucket(name) {
    return buckets[name] || (buckets[name] = { pos: [], nor: [], col: [] });
  }
  // geom: BufferGeometry (이미 위치 변환된 상태), color: hex, layer: 'solid' | 'glow' | ...
  K.put = (geom, color, layer = 'solid', jitter = 0) => {
    const g = geom.index ? geom.toNonIndexed() : geom;
    if (!g.attributes.normal) g.computeVertexNormals();
    const b = bucket(layer);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    tmpC.set(color);
    if (jitter) tmpC.offsetHSL(0, 0, (K.rnd() - .5) * jitter);
    for (let i = 0; i < p.length; i += 3) {
      b.pos.push(p[i], p[i + 1], p[i + 2]);
      b.nor.push(n[i], n[i + 1], n[i + 2]);
      b.col.push(tmpC.r, tmpC.g, tmpC.b);
    }
    g.dispose(); if (g !== geom) geom.dispose();
  };
  const M4 = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3(), P = new T.Vector3();
  // 기하 변환 후 버킷에 넣기
  K.place = (geom, color, x = 0, y = 0, z = 0, ry = 0, layer = 'solid', o = {}) => {
    E.set(o.rx || 0, ry, o.rz || 0); Q.setFromEuler(E);
    S.set(o.sx || 1, o.sy || 1, o.sz || 1); P.set(x, y, z);
    M4.compose(P, Q, S); geom.applyMatrix4(M4);
    K.put(geom, color, layer, o.j || 0);
  };
  // 바닥이 y인 상자
  K.box = (x, y, z, w, h, d, color, ry = 0, layer, o) => {
    const g = new T.BoxGeometry(w, h, d); g.translate(0, h / 2, 0);
    K.place(g, color, x, y, z, ry, layer, o);
  };
  K.cyl = (x, y, z, rt, rb, h, color, seg = 8, layer, o) => {
    const g = new T.CylinderGeometry(rt, rb, h, seg); g.translate(0, h / 2, 0);
    K.place(g, color, x, y, z, 0, layer, o);
  };
  K.ball = (x, y, z, r, color, detail = 0, layer, o) => {
    const g = new T.IcosahedronGeometry(r, detail);
    K.place(g, color, x, y, z, K.rnd() * 6, layer, o);
  };
  // 박공지붕: 너비 w(x), 깊이 d(z), 높이 h, 처마 e
  K.gable = (x, y, z, w, d, h, color, ry = 0, e = .15, layer) => {
    const s = new T.Shape();
    s.moveTo(-w / 2 - e, 0); s.lineTo(w / 2 + e, 0); s.lineTo(0, h); s.lineTo(-w / 2 - e, 0);
    const g = new T.ExtrudeGeometry(s, { depth: d + e * 2, bevelEnabled: false });
    g.translate(0, 0, -(d + e * 2) / 2);
    K.place(g, color, x, y, z, ry, layer);
  };
  // 한옥 지붕: 오목한 곡선 단면
  K.hanokRoof = (x, y, z, w, d, h, color, ry = 0, e = .35, layer) => {
    const hw = w / 2 + e, dd = d + e * 2;
    let g;
    // 거의 일직선인 점 때문에 NaN이 생기면 점 수를 바꿔 다시 만든다
    for (let N = 10; N < 16; N++) {
      const s = new T.Shape(), th = .09;
      const f = u => h * Math.pow(1 - Math.abs(u) / hw, 1.6);
      s.moveTo(-hw, 0);
      for (let i = 1; i <= 2 * N; i++) { const u = -hw + hw * i / N; s.lineTo(u, f(u)); }
      for (let i = 2 * N; i >= 0; i--) { const u = -hw + hw * i / N; s.lineTo(u, f(u) + th); }
      g = new T.ExtrudeGeometry(s, { depth: dd, bevelEnabled: false, curveSegments: 1 });
      if (!g.attributes.position.array.some(isNaN)) break;
      g.dispose();
    }
    g.translate(0, 0, -dd / 2);
    // 처마 끝을 살짝 들어 올림
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), pz = p.getZ(i);
      const lift = Math.pow(Math.abs(px) / hw, 4) * .12 + Math.pow(Math.abs(pz) / (dd / 2), 6) * .12;
      p.setY(i, p.getY(i) + lift);
    }
    g.computeVertexNormals();
    K.place(g, color, x, y, z, ry, layer);
    K.box(x, y + h, z, .12, .12, dd * .92, color, ry, layer);
  };
  // 나무
  K.tree = (x, y, z, s = 1, leaf = 0x5f9b4c, trunk = 0x7a5536, kind = 'round') => {
    K.cyl(x, y, z, .05 * s, .08 * s, .6 * s, trunk, 6);
    if (kind === 'pine') {
      for (let i = 0; i < 3; i++) {
        const g = new T.ConeGeometry((.5 - i * .12) * s, .6 * s, 7); g.translate(0, .3 * s, 0);
        K.place(g, leaf, x, y + (.4 + i * .3) * s, z, K.rnd() * 6, 'solid', { j: .06 });
      }
    } else {
      K.ball(x, y + .85 * s, z, .42 * s, leaf, 0, 'solid', { j: .08 });
      K.ball(x + .2 * s, y + .7 * s, z + .12 * s, .3 * s, leaf, 0, 'solid', { j: .1 });
      K.ball(x - .18 * s, y + .75 * s, z - .1 * s, .28 * s, leaf, 0, 'solid', { j: .1 });
    }
  };

  // ---------- 장면 ----------
  K.init = (opt) => {
    K.opt = opt;
    const host = $('stage');
    const r = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    host.appendChild(r.domElement);
    K.renderer = r;
    const scene = new T.Scene(); K.scene = scene;
    const cam = new T.PerspectiveCamera(opt.fov || 28, 1, .1, 400); K.camera = cam;
    const cp = opt.cam || [16, 14, 16];
    cam.position.set(cp[0], cp[1], cp[2]);
    const ctl = new T.OrbitControls(cam, r.domElement); K.controls = ctl;
    ctl.target.set(...(opt.target || [0, 1, 0]));
    ctl.enableDamping = true; ctl.dampingFactor = .08;
    ctl.minDistance = opt.minD || 8; ctl.maxDistance = opt.maxD || 60;
    ctl.maxPolarAngle = opt.maxPolar || 1.45;
    ctl.autoRotateSpeed = .5; ctl.enablePan = true;

    K.hemi = new T.HemisphereLight(0xcfe8ff, 0x6b5a45, .55); scene.add(K.hemi);
    K.sun = new T.DirectionalLight(0xffffff, 1); scene.add(K.sun); scene.add(K.sun.target);
    K.sun.castShadow = true;
    const ss = opt.shadow || 14;
    Object.assign(K.sun.shadow.camera, { left: -ss, right: ss, top: ss, bottom: -ss, near: 1, far: 120 });
    K.sun.shadow.mapSize.set(2048, 2048); K.sun.shadow.bias = -.0006; K.sun.shadow.normalBias = .02;
    K.amb = new T.AmbientLight(0x404a70, .15); scene.add(K.amb);

    K.mats = {
      solid: new T.MeshLambertMaterial({ vertexColors: true }),
      glow: new T.MeshBasicMaterial({ vertexColors: true }),
      water: new T.MeshPhongMaterial({ vertexColors: true, transparent: true, opacity: .82, shininess: 80 }),
    };
    K.glowDay = new T.Color(opt.glowDay || 0x8a9aa8);
    // 밤에만 켜지는 창문: glow 재질의 색을 낮색↔불빛 사이로 섞는다
    K.mats.glow.onBeforeCompile = sh => {
      sh.uniforms.uNight = K.uNight;
      sh.uniforms.uDay = { value: K.glowDay };
      sh.fragmentShader = 'uniform float uNight; uniform vec3 uDay;\n' + sh.fragmentShader.replace(
        '#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(uDay, diffuseColor.rgb, uNight);');
    };
    K.uNight = { value: 0 };

    // 틸트시프트
    const isGL2 = r.capabilities.isWebGL2;
    const RT = isGL2 && T.WebGLMultisampleRenderTarget ? T.WebGLMultisampleRenderTarget : T.WebGLRenderTarget;
    K.rtA = new RT(4, 4); if (isGL2 && K.rtA.samples !== undefined) K.rtA.samples = 4;
    K.rtA.stencilBuffer = true; // 깊이 24비트 (기본 16비트는 겹친 면이 깜빡인다: Z파이팅)
    K.rtB = new T.WebGLRenderTarget(4, 4);
    const quadGeo = new T.BufferGeometry();
    quadGeo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const blurMat = (dir) => new T.ShaderMaterial({
      uniforms: { tex: { value: null }, res: { value: new T.Vector2(1, 1) }, focus: { value: .5 }, band: { value: .16 }, amt: { value: 1 }, sat: { value: dir ? 1.12 : 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }',
      fragmentShader: `uniform sampler2D tex; uniform vec2 res; uniform float focus, band, amt, sat; varying vec2 vUv;
        void main(){
          float d = smoothstep(band, band+.32, abs(vUv.y-focus)) * amt;
          vec2 st = ${dir ? 'vec2(0.,1.)' : 'vec2(1.,0.)'} / res * d * 3.2;
          vec4 c = texture2D(tex,vUv)*.227;
          c += (texture2D(tex,vUv+st*1.38)+texture2D(tex,vUv-st*1.38))*.316;
          c += (texture2D(tex,vUv+st*3.23)+texture2D(tex,vUv-st*3.23))*.07;
          float l = dot(c.rgb, vec3(.299,.587,.114));
          c.rgb = mix(vec3(l), c.rgb, sat);
          gl_FragColor = vec4(c.rgb,1.);
        }`,
      depthTest: false, depthWrite: false,
    });
    K.blurH = blurMat(0); K.blurV = blurMat(1);
    K.quad = new T.Mesh(quadGeo, K.blurH); K.quad.frustumCulled = false;
    K.quadScene = new T.Scene(); K.quadScene.add(K.quad);
    K.quadCam = new T.Camera();
    K.tilt = opt.tilt !== false;

    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      r.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      const pr = r.getPixelRatio();
      K.rtA.setSize(w * pr, h * pr); K.rtB.setSize(w * pr, h * pr);
      K.blurH.uniforms.res.value.set(w, h);
      K.blurV.uniforms.res.value.set(w, h);
      // 좁은 화면에서는 조금 멀리서 본다
      cam.fov = (opt.fov || 28) * Math.max(1, Math.min(2, 1.05 / (w / h)));
      // 아래 조작판에 가리지 않도록 화면 중심을 위로 올린다
      const bar = document.querySelector('.bar');
      const off = bar ? Math.min(bar.offsetHeight * .5, h * .22) : 0;
      cam.aspect = w / (h + off);
      cam.setViewOffset(w, h + off, 0, off, w, h);
      cam.updateProjectionMatrix();
    };
    K.resize = resize;
    const ro = new ResizeObserver(resize); ro.observe(host);
    const bar = document.querySelector('.bar'); if (bar) ro.observe(bar);
    resize();

    K.clock = new T.Clock();
    K.playing = false; K.speed = 1.2; // 시간/초
    buildUI();
  };

  // 정적 버킷을 메시로 만든다
  K.bake = () => {
    for (const name in buckets) {
      const b = buckets[name];
      if (!b.pos.length) continue;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3));
      g.computeBoundingSphere();
      const m = new T.Mesh(g, K.mats[name] || K.mats.solid);
      m.castShadow = name !== 'glow'; m.receiveShadow = name !== 'glow';
      K.scene.add(m);
      (K.meshes || (K.meshes = {}))[name] = m;
      delete buckets[name];
    }
  };

  // 흙 단면이 보이는 받침
  K.slab = (w, d, layers, top = 0x8fbf6a) => {
    let y = 0;
    const H = layers.reduce((s, l) => s + l[0], 0);
    y = -H;
    for (const [h, c] of layers) {
      K.box(0, y, 0, w, h, d, c); y += h;
    }
    // 받침 나무 테두리
    K.box(0, -H - .35, 0, w + .5, .35, d + .5, 0x3b2b22);
    K.box(0, -H - .12 - .35, 0, w + .7, .12, d + .7, 0x2c201a);
    return -H;
  };


  // ---------- 높이장 지형 + 단면 ----------
  // o: {W, D, nx, nz, f(x,z)->y, color(x,z,y,slope)->hex, baseY, strata:[hex...]}
  K.terrain = (o) => {
    const { W, D, nx, nz, f } = o;
    const pos = [], col = [], c = new T.Color();
    const dx = W / (nx - 1), dz = D / (nz - 1);
    const Y = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) Y.push(f(-W / 2 + i * dx, -D / 2 + j * dz));
    const at = (i, j) => Y[K.clamp(j, 0, nz - 1) * nx + K.clamp(i, 0, nx - 1)];
    const g = new T.BufferGeometry();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = -W / 2 + i * dx, z = -D / 2 + j * dz, y = at(i, j);
      const sl = Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / (2 * dx);
      pos.push(x, y, z); c.set(o.color(x, z, y, sl)); c.offsetHSL(0, 0, (K.rnd() - .5) * .04); col.push(c.r, c.g, c.b);
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, K.mats.solid); m.castShadow = m.receiveShadow = true; K.scene.add(m);
    const SL = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) SL.push(Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / (2 * dx));
    const recolor = fn => {
      const ca = g.attributes.color;
      for (let k = 0; k < ca.count; k++) { c.set(fn(pos[k * 3], pos[k * 3 + 2], pos[k * 3 + 1], SL[k], k)); ca.setXYZ(k, c.r, c.g, c.b); }
      ca.needsUpdate = true;
    };
    // 옆 단면
    const baseY = o.baseY, strata = o.strata || [0x5a4632, 0x8a6a4a, 0x77583f, 0x9a7a58, 0x6e5038, 0x5e4a3c];
    const sp = [], sc = [];
    const edge = pts => {
      for (let q = 0; q < pts.length - 1; q++) {
        const [x0, y0, z0] = pts[q], [x1, y1, z1] = pts[q + 1];
        const bands = strata.length;
        for (let b = 0; b < bands; b++) {
          const t0 = b / bands, t1 = (b + 1) / bands;
          const a0 = y0 + (baseY - y0) * t0, b0 = y0 + (baseY - y0) * t1, a1 = y1 + (baseY - y1) * t0, b1 = y1 + (baseY - y1) * t1;
          sp.push(x0, a0, z0, x0, b0, z0, x1, a1, z1, x1, a1, z1, x0, b0, z0, x1, b1, z1);
          c.set(strata[b]); for (let v = 0; v < 6; v++) sc.push(c.r, c.g, c.b);
        }
      }
    };
    const P = (i, j) => [-W / 2 + i * dx, at(i, j), -D / 2 + j * dz];
    const e1 = [], e2 = [], e3 = [], e4 = [];
    for (let i = 0; i < nx; i++) { e1.push(P(i, 0)); e3.push(P(nx - 1 - i, nz - 1)); }
    for (let j = 0; j < nz; j++) { e2.push(P(nx - 1, j)); e4.push(P(0, nz - 1 - j)); }
    [e1, e2, e3, e4].forEach(edge);
    const sg = new T.BufferGeometry();
    sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
    sg.setAttribute('color', new T.Float32BufferAttribute(sc, 3));
    sg.computeVertexNormals();
    const sm = new T.Mesh(sg, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })); sm.receiveShadow = true; K.scene.add(sm);
    K.box(0, baseY - .35, 0, W + .5, .35, D + .5, 0x3b2b22);
    K.box(0, baseY - .47, 0, W + .7, .12, D + .7, 0x2c201a);
    return { height: f, mesh: m, recolor };
  };

  // ---------- 출렁이는 물 ----------
  // 물결 높이: K.wave(x,z,t) 와 셰이더가 같은 식을 쓴다
  K.waveAmp = .06;
  K.wave = (x, z, t) => K.waveAmp * (Math.sin(x * 1.3 + t * 1.6) * .6 + Math.sin(z * 1.7 - t * 1.2 + x * .4) * .4);
  K.water = (o) => { // {W, D, y, baseY, color, deep, x, z}
    const uT = { value: 0 }, uA = { value: K.waveAmp };
    K.updaters.push((dt, t) => uT.value = t);
    const mat = new T.MeshPhongMaterial({ color: o.color || 0x2b8fc0, transparent: true, opacity: o.opacity || .72, shininess: 120, specular: 0x88aacc, depthWrite: false, side: T.DoubleSide });
    const dayC = new T.Color(o.color || 0x2b8fc0), nightC = new T.Color(0x0b2240);
    K.timeHooks.push(n => mat.color.copy(dayC).lerp(nightC, n));
    mat.onBeforeCompile = sh => {
      sh.uniforms.uT = uT; sh.uniforms.uA = uA;
      sh.vertexShader = 'uniform float uT, uA;\n' + sh.vertexShader
        .replace('#include <beginnormal_vertex>', `vec3 wp0 = (modelMatrix * vec4(position,1.)).xyz;
          float top = step(.5, normal.y);
          float dX = uA*(cos(wp0.x*1.3+uT*1.6)*1.3*.6 + cos(wp0.z*1.7-uT*1.2+wp0.x*.4)*.4*.4);
          float dZ = uA*(cos(wp0.z*1.7-uT*1.2+wp0.x*.4)*1.7*.4);
          vec3 objectNormal = mix(normal, normalize(vec3(-dX, 1., -dZ)), top);`)
        .replace('#include <begin_vertex>', `vec3 transformed = position;
          float topv = step(-.001, position.y);
          transformed.y += topv * uA*(sin(wp0.x*1.3+uT*1.6)*.6 + sin(wp0.z*1.7-uT*1.2+wp0.x*.4)*.4);`);
    };
    const h = o.y - o.baseY;
    const g = new T.BoxGeometry(o.W, h, o.D, Math.round(o.W * 4), 1, Math.round(o.D * 4));
    g.translate(0, -h / 2, 0); // 윗면이 y=0
    const m = new T.Mesh(g, mat); m.position.set(o.x || 0, o.y, o.z || 0); m.renderOrder = 3;
    K.scene.add(m);
    return m;
  };

  // ---------- 시간 ----------
  const skyKeys = [
    [0, 0x0b1430, 0x0d1736], [4.5, 0x111c3e, 0x1a2448], [5.6, 0x40406e, 0xe39b78], [6.6, 0xf0b38a, 0xf6d3a8],
    [8, 0x9fcfee, 0xdcefff], [16, 0x8ec6ea, 0xd6ecff], [17.6, 0xf2a06c, 0xf5c79a], [18.6, 0x8c5a85, 0xe0866a],
    [19.5, 0x232a55, 0x3a3a68], [21, 0x0e1736, 0x141e40], [24, 0x0b1430, 0x0d1736],
  ];
  const cA = new T.Color(), cB = new T.Color();
  function skyAt(t, idx) {
    for (let i = 0; i < skyKeys.length - 1; i++) {
      const a = skyKeys[i], b = skyKeys[i + 1];
      if (t >= a[0] && t <= b[0]) {
        const f = (t - a[0]) / (b[0] - a[0]);
        return cA.set(a[idx]).lerp(cB.set(b[idx]), f).clone();
      }
    }
    return new T.Color(skyKeys[0][idx]);
  }
  K.setTime = (t) => {
    t = ((t % 24) + 24) % 24; K.t = t;
    const ang = (t - 6) / 12 * Math.PI; // 6시 동쪽, 12시 정점
    const el = Math.sin(ang);
    const az = ang + (K.opt.sunAz || .6);
    const R = 40;
    const day = smooth(-.08, .25, el);
    K.night = 1 - smooth(-.12, .12, el);
    K.uNight.value = K.night;
    if (el > -.05) {
      K.sun.position.set(Math.cos(az) * R, Math.max(el, .05) * R, Math.sin(az) * R * .6 + 12);
      const warm = 1 - smooth(.05, .5, el);
      K.sun.color.setRGB(1, lerp(1, .72, warm), lerp(.96, .5, warm));
      K.sun.intensity = lerp(0, .95, day);
    } else { // 달빛
      const ma = ang + Math.PI, mel = Math.sin(ma);
      K.sun.position.set(Math.cos(ma + .6) * R, Math.max(mel, .2) * R, 14);
      K.sun.color.set(0x9fb4ff); K.sun.intensity = .22;
    }
    K.hemi.intensity = lerp(.24, .8, day);
    K.hemi.color.copy(skyAt(t, 2)).lerp(cB.set(0xffffff), .3);
    K.hemi.groundColor.set(0x6b5a45).lerp(cB.set(0x1a1830), K.night);
    K.amb.intensity = lerp(.32, .12, day);
    const top = skyAt(t, 1), bot = skyAt(t, 2);
    K.scene.background = top.clone().lerp(bot, .35);
    document.documentElement.style.setProperty('--sky1', '#' + top.getHexString());
    document.documentElement.style.setProperty('--sky2', '#' + bot.getHexString());
    for (const f of K.timeHooks) f(K.night, t);
    const lab = $('tlabel');
    if (lab) {
      const h = Math.floor(t), m = Math.floor((t - h) * 60);
      const ap = h < 12 ? '오전' : '오후'; const hh = h % 12 === 0 ? 12 : h % 12;
      lab.textContent = `${ap} ${hh}:${String(m).padStart(2, '0')}`;
    }
    const sl = $('time'); if (sl && document.activeElement !== sl) sl.value = t;
  };

  // ---------- 그리기 ----------
  K.render = () => {
    const r = K.renderer;
    if (!K.tilt) { r.setRenderTarget(null); r.render(K.scene, K.camera); return; }
    r.setRenderTarget(K.rtA); r.render(K.scene, K.camera);
    K.blurH.uniforms.tex.value = K.rtA.texture; K.quad.material = K.blurH;
    r.setRenderTarget(K.rtB); r.render(K.quadScene, K.quadCam);
    K.blurV.uniforms.tex.value = K.rtB.texture; K.quad.material = K.blurV;
    r.setRenderTarget(null); r.render(K.quadScene, K.quadCam);
  };
  K.step = (dt) => {
    if (K.playing) K.setTime(K.t + dt * K.speed);
    K.elapsed = (K.elapsed || 0) + dt;
    for (const f of K.updaters) f(dt, K.elapsed);
    K.controls.update();
  };
  K.start = () => {
    K.bake();
    K.setTime(K.t);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) K.controls.autoRotate = false;
    const loop = () => {
      if (K.stopped) return;
      requestAnimationFrame(loop);
      const dt = Math.min(K.clock.getDelta(), .05);
      K.step(dt);
      K.render();
    };
    loop();
    const ld = $('loading'); if (ld) ld.remove();
  };

  // ---------- UI ----------
  function buildUI() {
    const sl = $('time');
    sl.addEventListener('input', () => { K.setTime(+sl.value); save(); });
    const tog = (id, get, set) => {
      const b = $(id); if (!b) return;
      const sync = () => b.setAttribute('aria-pressed', get() ? 'true' : 'false');
      b.addEventListener('click', () => { set(!get()); sync(); save(); }); sync();
      K['sync_' + id] = sync;
    };
    tog('play', () => K.playing, v => K.playing = v);
    tog('spin', () => K.controls.autoRotate, v => K.controls.autoRotate = v);
    tog('tilt', () => K.tilt, v => K.tilt = v);
    document.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => { K.setTime(+b.dataset.t); save(); }));
    const reset = $('home');
    if (reset) reset.addEventListener('click', () => {
      const cp = K.opt.cam || [16, 14, 16];
      K.camera.position.set(...cp); K.controls.target.set(...(K.opt.target || [0, 1, 0]));
    });
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' && e.key !== ' ') return;
      if (e.key === ' ') { e.preventDefault(); $('play').click(); }
      if (e.key === 'r' || e.key === 'R') $('spin').click();
      if (e.key === 't' || e.key === 'T') $('tilt').click();
      if (e.key === '[') K.setTime(K.t - .5);
      if (e.key === ']') K.setTime(K.t + .5);
    });
  }
  function save() {
    K.state = { t: K.t, playing: K.playing, spin: K.controls.autoRotate, tilt: K.tilt };
  }
  K.boot = (build) => {
    const go = (d) => {
      d = d || {};
      build();
      if (typeof d.t === 'number') K.t = d.t;
      if (typeof d.playing === 'boolean') K.playing = d.playing;
      if (typeof d.tilt === 'boolean') K.tilt = d.tilt;
      K.controls.autoRotate = typeof d.spin === 'boolean' ? d.spin : !!K.opt.spin;
      ['play', 'spin', 'tilt'].forEach(id => K['sync_' + id] && K['sync_' + id]());
      save();
      window.claude?.hot?.snapshot?.(() => ({ ...K.state, t: K.t, ...(K.extra ? K.extra() : {}) }));
      K.start();
    };
    window.claude?.hot?.ready ? window.claude.hot.ready(go) : go(window.claude?.hot?.data ?? {});
  };
  return K;
})();


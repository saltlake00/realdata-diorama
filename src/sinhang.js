/* 부산항 신항 컨테이너 디지털 트윈 디오라마
   실제: 해안선·숲·건물·도로(Overture Maps / OpenStreetMap), 지형(AWS Terrain Tiles), 안벽 위치(해안선에서 읽음),
         터미널 이름과 공개 제원, 2025년 부산항 물동량.
   모의: 선박 입출항 시각, 안벽크레인·야드트랙터·야드크레인 동작, 컨테이너 번호와 위치. (시드 고정, 시각의 함수라 타임라인을 되감을 수 있다) */
const T = THREE;
const $ = id => document.getElementById(id);
const VX = 1.8;                    // 높이 과장
const TH = 2.6 * VX / 100;         // 컨테이너 한 단 높이(단위: 100 m)
const CL = .122, CW = .0244;       // 40피트 컨테이너 길이·폭
const GY = TH;                     // 부두 바닥 높이 (물 = 0)
const DECK = 5 * TH;               // 배 갑판 높이
const CP = 1 / 28;                 // 안벽크레인 한 사이클(시간) = 시간당 28회
const NY = 3;                      // 크레인 한 대에 붙는 야드트랙터 수

K.init({ cam: [-4, 50, 58], target: [1, 0, 4], fov: 30, shadow: 30, sunAz: .8, maxD: 90, minD: .6, maxPolar: 1.4 });
K.camera.near = .15; K.camera.far = 600; K.camera.updateProjectionMatrix();
K.waveAmp = .004;
K.t = 9.5; K.speed = 1 / 60;
const VIEWS = {
  all: { cam: [-4, 50, 58], target: [1, 0, 4] },
  north: { cam: [6, 7.5, 12], target: [4, 0, -2.6] },
  south: { cam: [-1, 8, 1.5], target: [3, 0, 11] },
  crane: { cam: [-1.2, 1.5, 2.6], target: [-3, .35, -.3] },
};

// ---------- 좌표 ----------
const [LON0, LAT0] = DATA.origin;
const KX = 111320 * Math.cos(LAT0 * Math.PI / 180) / 100, KZ = 111320 / 100;
const P = (lon, lat) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];
const [BW, BS, BE, BN] = DATA.bbox;
const [X0, Z1] = P(BW, BS), [X1, Z0] = P(BE, BN);
const WW = X1 - X0, DD = Z1 - Z0;

// ---------- 터미널(공개 자료) ----------
// 안벽선은 해안선 자료에서 읽은 좌표. 남컨 순서와 북컨 HJNC·PNC 경계는 안벽 길이로 나눈 추정.
const QUAYS = [
  { a: [128.7852, 35.0775], b: [128.8324, 35.0776], side: -1, depth: 5.6, terms: [
    { k: 'HJNC', name: '한진부산컨테이너터미널', dock: '3부두', code: 'MS3', sub0: 1, stage: '2-1단계', len: 11.0, berths: 4, src: '선석 수: 해양수산부 항만시설 자료(3부두 1~4선석)' },
    { k: 'PNC', name: '부산신항만(PNC)', dock: '2부두', code: 'MSN', sub0: 4, stage: '1-2·1-3단계', len: 20.0, berths: 6, src: '선석 수: 해양수산부 항만시설 자료(2부두 1~6선석)' },
    { k: 'PNIT', name: '부산신항국제터미널', dock: '1부두', code: 'MSN', sub0: 1, stage: '1-1단계', len: 12.0, berths: 3, src: 'PSA: 안벽 1,200 m, 3선석, 안벽크레인 12기' },
  ] },
  { a: [128.7938, 35.0649], b: [128.8324, 35.0713], side: 1, depth: 4.9, terms: [
    { k: 'BNCT', name: '비엔씨티', dock: '5부두', code: 'MS5', sub0: 1, stage: '2-4단계', len: 14.0, berths: 4, src: '안벽 길이 추정' },
    { k: 'HPNT', name: 'HMM PSA 신항만', dock: '4부두', code: 'MS4', sub0: 1, stage: '2-3단계', len: 11.5, berths: 4, src: 'PSA: 안벽 1,150 m, 안벽크레인 12기. 선석 수 4는 해양수산부 항만시설 자료' },
    { k: 'BCT', name: '부산컨테이너터미널', dock: '6부두', code: 'MS6', sub0: 1, stage: '2-2단계', len: 10.5, berths: 3, src: '안벽 1,050 m, 3선석 (2022년 개장). 6부두 대응은 기사 1건 근거' },
  ] },
];
const TERMS = [];
for (const q of QUAYS) {
  const [ax, az] = P(...q.a), [bx, bz] = P(...q.b);
  const L = Math.hypot(bx - ax, bz - az);
  const e = [(bx - ax) / L, (bz - az) / L];
  // 육지 쪽 법선: side=-1 이면 북쪽(-z), +1 이면 남쪽(+z)
  let n = [-e[1], e[0]]; if (Math.sign(n[1]) !== q.side) n = [-n[0], -n[1]];
  let u0 = 0;
  const tot = q.terms.reduce((s, t) => s + t.len, 0), k = L / tot;
  for (const t of q.terms) {
    t.ax = ax; t.az = az; t.e = e; t.n = n; t.u0 = u0; t.u1 = u0 + t.len * k; t.depth = q.depth;
    t.W = (u, v) => [ax + e[0] * u + n[0] * v, az + e[1] * u + n[1] * v];
    t.yaw = Math.atan2(-e[1], e[0]);
    u0 = t.u1; TERMS.push(t);
  }
}
const inTerm = (x, z) => TERMS.some(t => {
  const dx = x - t.ax, dz = z - t.az, u = dx * t.e[0] + dz * t.e[1], v = dx * t.n[0] + dz * t.n[1];
  return u > t.u0 - .2 && u < t.u1 + .2 && v > -.1 && v < t.depth + .3;
});

// ---------- 공통 재질 ----------
const PAL = [0x3d6fa8, 0xb0392e, 0x3e7d4a, 0xd9822b, 0x9aa1a6, 0xe6e6e0, 0xd8b13a, 0x2d8c8c, 0x7b4b32, 0x26365e, 0xb0306a, 0x5a8fc8, 0xc2c7cc, 0x8c2a24];
function contMat() {
  const m = new T.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = sh => {
    sh.uniforms.uPal = { value: PAL.map(c => new T.Color(c)) };
    sh.uniforms.uNight = K.uNight;
    sh.vertexShader = 'varying vec3 vC; varying vec2 vS;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vS = instanceMatrix[3].xz;
      #else
      vec3 sc = vec3(1.); vS = vec2(0.);
      #endif
      vC = vec3((position.x + .5) * sc.x / ${CL.toFixed(4)}, position.y * sc.y / ${TH.toFixed(5)}, (position.z + .5) * sc.z / ${CW.toFixed(4)});`);
    sh.fragmentShader = `uniform vec3 uPal[${PAL.length}]; uniform float uNight; varying vec3 vC; varying vec2 vS;
      float hh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 cell = floor(vC + 1e-4); vec3 f = fract(vC + 1e-4);
      vec2 sd = floor(vS * 25. + .5);
      float h = hh(vec3(cell.x + sd.x * .37, cell.y * 1.7 + sd.y * .53, cell.z));
      int ix = int(floor(h * ${PAL.length}.0));
      vec3 c = uPal[0];
      for (int i = 0; i < ${PAL.length}; i++) if (i == ix) c = uPal[i];
      float edge = step(f.y, .07) + step(f.z, .08) + step(f.x, .025) + step(.975, f.x);
      float rib = .93 + .07 * step(.5, fract(vC.x * 14.));
      diffuseColor.rgb = c * rib * (1. - .32 * min(edge, 1.));`);
  };
  return m;
}
const CONT = contMat();
K.timeHooks.push(n => CONT.emissive.setRGB(.16 * n, .13 * n, .09 * n));
const boxGeo = new T.BoxGeometry(1, 1, 1); boxGeo.translate(0, .5, 0);
const LAMB = new T.MeshLambertMaterial({ vertexColors: true });
K.timeHooks.push(n => LAMB.emissive.setRGB(.14 * n, .12 * n, .09 * n));

// 여러 상자를 색과 함께 한 기하로 묶는다 (움직이는 부품용)
function GB() {
  const pos = [], nor = [], col = [], c = new T.Color(), m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
  const api = {
    box(x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0) {
      const g = new T.BoxGeometry(w, h, d).toNonIndexed();
      e.set(rx, ry, rz); q.setFromEuler(e); m4.compose(new T.Vector3(x, y + h / 2, z), q, new T.Vector3(1, 1, 1)); g.applyMatrix4(m4);
      api.geo(g, color);
    },
    geo(g, color) {
      if (g.index) g = g.toNonIndexed();
      if (!g.attributes.normal) g.computeVertexNormals();
      c.set(color);
      const p = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); nor.push(n[i], n[i + 1], n[i + 2]); col.push(c.r, c.g, c.b); }
    },
    done() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      return g;
    },
  };
  return api;
}
function inst(geo, mat, n, shadow = true) {
  const m = new T.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false;
  K.scene.add(m); return m;
}
const M = new T.Matrix4(), Qt = new T.Quaternion(), Eu = new T.Euler(), V1 = new T.Vector3(), V2 = new T.Vector3();
const ZERO = new T.Matrix4().makeScale(0, 0, 0);
function setM(mesh, i, x, y, z, yaw, sx = 1, sy = 1, sz = 1, pitch = 0) {
  Eu.set(0, yaw, pitch, 'YXZ'); Qt.setFromEuler(Eu); V1.set(x, y, z); V2.set(sx, sy, sz);
  M.compose(V1, Qt, V2); mesh.setMatrixAt(i, M);
}

// ---------- 땅·바다 ----------
const shapeOf = ring => {
  const s = new T.Shape(ring[0].map(([x, z]) => new T.Vector2(x, -z)));
  for (const h of ring.slice(1)) s.holes.push(new T.Path(h.map(([x, z]) => new T.Vector2(x, -z))));
  return s;
};
function build() {
  K.seed(20261218);
  // 받침과 바다
  const base = -.62;
  K.box(0, base - .3, 0, WW + .6, .3, DD + .6, 0x3b2b22);
  K.box(0, base - .42, 0, WW + .8, .12, DD + .8, 0x2c201a);
  K.box(0, base, 0, WW, .04, DD, 0x2a4f63);
  K.water({ W: WW, D: DD, y: 0, baseY: base + .04, color: 0x2a6f93, opacity: .85 });
  // 땅: 해안선 폴리곤을 세로로 뽑는다
  for (const ring of DATA.land) {
    const g = new T.ExtrudeGeometry(shapeOf(ring), { depth: GY - base, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2); g.translate(0, base, 0);
    K.put(g, 0xb4ae9b);
  }
  // 터미널 바닥(아스팔트)과 안벽 마감
  for (const t of TERMS) {
    const pts = [[t.u0, 0], [t.u1, 0], [t.u1, t.depth], [t.u0, t.depth]].map(([u, v]) => t.W(u, v));
    const s = new T.Shape(pts.map(([x, z]) => new T.Vector2(x, -z)));
    const g = new T.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.translate(0, GY + .006, 0);
    K.put(g, 0x6d7177);
    // 안벽 가장자리 (노란 펜더선)
    const [cx, cz] = t.W((t.u0 + t.u1) / 2, .015);
    K.box(cx, GY, cz, t.u1 - t.u0, .012, .03, 0xe2c044, t.yaw);
    const [rx, rz] = t.W((t.u0 + t.u1) / 2, .05);
    K.box(rx, GY, rz, t.u1 - t.u0, .011, .008, 0x3a3a3a, t.yaw);
    const [r2x, r2z] = t.W((t.u0 + t.u1) / 2, .35);
    K.box(r2x, GY, r2z, t.u1 - t.u0, .011, .008, 0x3a3a3a, t.yaw);
    // 밤 조명 웅덩이 (조명탑 불빛)
    {
      const pg = new T.ShapeGeometry(s); pg.rotateX(-Math.PI / 2); pg.translate(0, GY + .016, 0);
      const pm = new T.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
      K.timeHooks.push(n => pm.opacity = .22 * n);
      const mesh = new T.Mesh(pg, pm); mesh.renderOrder = 4; K.scene.add(mesh);
    }
    // 주행로 흰 줄
    for (const v of [.55, .75, t.depth - .45]) { const [lx, lz] = t.W((t.u0 + t.u1) / 2, v); K.box(lx, GY + .006, lz, t.u1 - t.u0, .004, .006, 0xdadada, t.yaw); }
  }
  // 숲
  for (const ring of DATA.wood) {
    const g = new T.ShapeGeometry(shapeOf(ring)); g.rotateX(-Math.PI / 2); g.translate(0, GY + .005, 0);
    K.put(g, 0x5d8a4a);
  }
  // 산: 공개 고도 자료(땅 위 8 m 이상만)
  {
    const { nx, nz, h } = DATA.dem;
    const dx = WW / (nx - 1), dz = DD / (nz - 1);
    const Hh = (i, j) => h[j * nx + i];
    const Y = (i, j) => { const v = Hh(i, j); if (v < 0) return null; const x = X0 + i * dx, z = Z0 + j * dz; if (inTerm(x, z)) return GY; return GY + Math.max(0, v - 8) * VX / 100 * .8; };
    const pos = [], col = [], c = new T.Color();
    const pushV = (i, j, y) => { pos.push(X0 + i * dx, y, Z0 + j * dz); const v = Hh(i, j); c.set(v > 60 ? 0x4f7a3e : v > 25 ? 0x5f8a48 : 0x7d9a5a); c.offsetHSL(0, 0, (K.rnd() - .5) * .05); col.push(c.r, c.g, c.b); };
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const ys = [Y(i, j), Y(i + 1, j), Y(i, j + 1), Y(i + 1, j + 1)];
      if (ys.some(y => y === null)) continue;
      if (Math.max(...ys) <= GY + .001) continue;
      const tri = [[0, 2, 1], [1, 2, 3]], ij = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]];
      for (const tr of tri) for (const k of tr) pushV(ij[k][0], ij[k][1], ys[k] + (ys[k] <= GY + .001 ? -.004 : .004));
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new T.Mesh(g, LAMB); m.castShadow = m.receiveShadow = true; K.scene.add(m);
  }
  // 길
  for (const r of DATA.road) {
    for (let i = 0; i < r.p.length - 1; i++) {
      const [x0, z0] = r.p[i], [x1, z1] = r.p[i + 1];
      if (inTerm((x0 + x1) / 2, (z0 + z1) / 2)) continue;
      const L = Math.hypot(x1 - x0, z1 - z0); if (L < .005) continue;
      K.box((x0 + x1) / 2, GY, (z0 + z1) / 2, L + r.w / 200, r.w > 15 ? .011 : .008, r.w / 100, r.w > 15 ? 0x55585e : 0x6a6d72, Math.atan2(-(z1 - z0), x1 - x0));
    }
  }
  // 다리(거가대로 등): 물 위로 지나는 길이 높게
  for (const b of DATA.bridge) for (let i = 0; i < b.p.length - 1; i++) {
    const [x0, z0] = b.p[i], [x1, z1] = b.p[i + 1], L = Math.hypot(x1 - x0, z1 - z0); if (L < .01) continue;
    K.box((x0 + x1) / 2, GY + .02, (z0 + z1) / 2, L + .05, .025, .2, 0x8a8d92, Math.atan2(-(z1 - z0), x1 - x0));
  }
  // 건물 (터미널 안은 모형 건물로 대신)
  for (const b of DATA.bld) {
    const cx = b.p.reduce((s, p) => s + p[0], 0) / b.p.length, cz = b.p.reduce((s, p) => s + p[1], 0) / b.p.length;
    if (inTerm(cx, cz)) continue;
    const s = new T.Shape(b.p.map(([x, z]) => new T.Vector2(x, -z)));
    const h = b.h * VX / 100;
    const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 1 }); g.rotateX(-Math.PI / 2); g.translate(0, GY, 0);
    const col = b.c === 'apartments' ? 0xe9e2d6 : b.h >= 14 ? K.pick([0xb9c4cc, 0x9fb2c0, 0xc9c2b2, 0x8ea3b5]) : K.pick([0xd8cfc0, 0xc7b9a6, 0xb5aa98]);
    K.put(g, col, 'solid', .05);
  }
  buildPort();
  buildStars();
}

// ---------- 항만 장비 ----------
const BERTHS = [], QCS = [], BLOCKS = [], YTS = [], XTS = [];
let qcBoom, qcTrolley, qcCont, ytBody, ytCont, armg, stacks, hulls = [], cargo, xtBody, xtCont, shipLights;
function seeded(s) { let x = s >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

// 배 종류 (길이·폭은 실제 선형 규모, 단위 100 m)
const SHIPS = [
  { cls: '24,000TEU급', L: 3.99, B: .615, rows: 24, tiers: 8, house: .78 },
  { cls: '14,000TEU급', L: 3.66, B: .51, rows: 20, tiers: 7, house: .62 },
  { cls: '8,000TEU급', L: 3.0, B: .43, rows: 17, tiers: 6, house: .7 },
  { cls: '2,500TEU급 피더선', L: 2.0, B: .3, rows: 12, tiers: 5, house: .88 },
];
const SHIPNAME = ['누리', '한바다', '가람', '미르', '아라', '온새미', '해솔', '바다별', '은하수', '한결', '소담', '다온', '마루', '새벽', '하늬', '윤슬', '너울', '별찌', '타래', '물비늘', '가온', '라온', '푸름', '여울'];
function hullGeo(s) {
  const g = GB();
  const L = s.L, B = s.B, hb = DECK + .2;
  const sh = new T.Shape();
  sh.moveTo(-L / 2, -B / 2); sh.lineTo(L / 2 - B * .9, -B / 2); sh.quadraticCurveTo(L / 2, -B * .3, L / 2, 0);
  sh.quadraticCurveTo(L / 2, B * .3, L / 2 - B * .9, B / 2); sh.lineTo(-L / 2, B / 2); sh.lineTo(-L / 2, -B / 2);
  const ex = new T.ExtrudeGeometry(sh, { depth: hb, bevelEnabled: false, curveSegments: 6 });
  ex.rotateX(-Math.PI / 2); ex.translate(0, -.2, 0);
  g.geo(ex, K.pick([0x1d2733, 0x2a2f3a, 0x15324f, 0x5a1f1f]));
  g.box(-.01, -.02, 0, L * .94, .03, B * 1.01, 0xa23a2c); // 흘수선
  // 선실
  const hx = L / 2 - L * s.house;
  g.box(hx, DECK, 0, .1, .42 * VX / 1.8, B * .9, 0xf1efe8);
  g.box(hx, DECK + .41 * VX / 1.8, 0, .13, .03, B * 1.05, 0xf1efe8);
  g.box(hx - .02, DECK + .435 * VX / 1.8, 0, .04, .035, B * .6, 0x2b2f38);
  // 굴뚝
  g.box(-L / 2 + .45, DECK, 0, .1, .2, .1, 0xc9553b);
  g.box(-L / 2 + .2, DECK, 0, .3, .03, B * .95, 0xe9e5da);
  return g.done();
}
function qcMoveGeo() {
  const g = GB();
  g.box(0, 0, 0, .04, .03, .05, 0x2f3540); // 트롤리
  return g.done();
}
function spreaderGeo() {
  const g = GB();
  g.box(0, 0, 0, CW * 1.2, .008, CL * 1.05, 0xf0c419);
  return g.done();
}
function boomGeo() { // 바다 쪽 붐: 원점은 힌지, +x 방향(로컬)으로 뻗음 → 배치 때 바다쪽으로 돌림
  const g = GB();
  g.box(.33, -.02, -.04, .66, .04, .012, 0xd94a3a);
  g.box(.33, -.02, .04, .66, .04, .012, 0xd94a3a);
  for (let i = 0; i < 6; i++) g.box(.06 + i * .12, -.02, 0, .012, .012, .09, 0xd94a3a);
  return g.done();
}
function ytGeo() {
  const g = GB();
  g.box(.05, .006, 0, .03, .028, .026, 0xf2c230); // 머리
  g.box(.05, .034, 0, .026, .004, .022, 0x30343a);
  g.box(-.025, .006, 0, .13, .008, .024, 0x30343a); // 섀시
  for (const x of [.05, -.06, .0]) for (const z of [-.012, .012]) g.box(x, 0, z, .012, .01, .004, 0x111111);
  return g.done();
}
function xtGeo() {
  const g = GB();
  g.box(.055, .004, 0, .03, .03, .026, 0xe8e8ea);
  g.box(.065, .02, 0, .012, .012, .027, 0x23303e);
  g.box(-.03, .006, 0, .13, .007, .024, 0x3a3a3a);
  return g.done();
}
function armgGeo(span) { // 레일식 야드크레인: 로컬 z가 블록 폭
  const g = GB(), h = 6 * TH + .03, c = 0xdedfe2;
  for (const z of [-span / 2, span / 2]) { g.box(-.04, 0, z, .012, h, .012, c); g.box(.04, 0, z, .012, h, .012, c); g.box(0, 0, z, .1, .01, .02, 0x50555c); }
  g.box(0, h, 0, .1, .02, span + .03, 0xf0c419);
  g.box(0, h + .02, 0, .04, .015, .05, 0x3b4048);
  return g.done();
}
function towerGlow() { const g = GB(); g.box(0, 0, 0, .025, .012, .025, 0xffe7a8); return g.done(); }

function buildPort() {
  const rnd = seeded(77);
  // --- 선석·크레인
  for (const t of TERMS) {
    const bl = (t.u1 - t.u0) / t.berths;
    t.berthList = [];
    for (let b = 0; b < t.berths; b++) {
      const B = { t, i: BERTHS.length, u: t.u0 + bl * (b + .5), len: bl, qcs: [], name: `${t.k} ${b + 1}선석` };
      B.visits = [];
      B.dock = `${t.dock} ${b + 1}선석`;
      for (let q = 0; q < 3; q++) {
        const u = B.u + (q - 1) * bl * .26;
        const Q = { B, t, u, i: QCS.length, q, yaw: t.yaw };
        B.qcs.push(Q); QCS.push(Q);
        // 고정 몸체 (구워서 한 메시로)
        const H = .48 * VX, w = .17;
        const leg = (uu, vv) => { const [x, z] = t.W(uu, vv); K.box(x, GY, z, .016, H, .016, 0xcf3e31, t.yaw); };
        for (const du of [-w / 2, w / 2]) for (const v of [.05, .35]) leg(u + du, v);
        for (const v of [.05, .35]) { const [x, z] = t.W(u, v); K.box(x, GY + H * .45, z, w + .02, .015, .02, 0xcf3e31, t.yaw); K.box(x, GY, z, w + .04, .015, .03, 0x3b4048, t.yaw); }
        for (const du of [-w / 2, w / 2]) { const [x, z] = t.W(u + du, .2); const p = t.n; K.box(x, GY + H, z, .02, .02, .34, 0xcf3e31, Math.atan2(-p[1], p[0]) + Math.PI / 2); }
        // 뒤쪽(육지) 붐과 기계실
        for (const dz of [-.04, .04]) { const [x, z] = t.W(u + dz, .3); K.box(x, GY + H, z, .012, .04, .5, 0xd94a3a, t.yaw); }
        { const [x, z] = t.W(u, .48); K.box(x, GY + H + .04, z, .1, .05, .08, 0xeeeeee, t.yaw); }
        // A자 탑
        for (const du of [-.05, .05]) { const [x, z] = t.W(u + du, .12); K.box(x, GY + H, z, .014, .2 * VX / 1.8, .014, 0xcf3e31, t.yaw); }
        { const [x, z] = t.W(u, .12); K.box(x, GY + H + .2 * VX / 1.8, z, .12, .015, .03, 0xcf3e31, t.yaw); K.box(x, GY + H + .2 * VX / 1.8 + .015, z, .02, .01, .02, 0xff5544, t.yaw, 'glow'); }
        Q.H = H;
      }
      BERTHS.push(B); t.berthList.push(B);
    }
    // --- 야드 블록 (안벽과 직각, 레일식 자동화 크레인 블록으로 단순화)
    const ROWS = 7, span = ROWS * CW + .03, pitch = span + .12;
    const v0 = 1.05, v1 = t.depth - .65, nb = Math.floor((v1 - v0) / (CL + .01));
    t.blocks = [];
    for (let u = t.u0 + .25; u + span / 2 < t.u1 - .15; u += pitch) {
      const Bk = { t, u, v0, v1, nb, rows: ROWS, span, i: BLOCKS.length, fill: .45 + rnd() * .35, seed: rnd() * 100 };
      Bk.name = `${t.k} ${String.fromCharCode(65 + (t.blocks.length % 26))}${Math.floor(t.blocks.length / 26) + 1} 블록`;
      BLOCKS.push(Bk); t.blocks.push(Bk);
    }
    // 조명탑
    for (let u = t.u0 + .5; u < t.u1; u += 1.6) for (const v of [.9, t.depth * .55, t.depth - .4]) {
      const [x, z] = t.W(u, v); K.box(x, GY, z, .014, .55 * VX / 1.8, .014, 0x8d9299);
      K.box(x, GY + .55 * VX / 1.8, z, .08, .02, .05, 0xffe7a8, t.yaw, 'glow');
    }
    // 게이트와 관리동
    const [gx, gz] = t.W((t.u0 + t.u1) / 2, t.depth - .2);
    K.box(gx, GY, gz, .9, .1, .12, 0xe0e3e6, t.yaw);
    for (let i = 0; i < 6; i++) { const [x, z] = t.W((t.u0 + t.u1) / 2 - .4 + i * .16, t.depth - .2); K.box(x, GY + .1, z, .05, .012, .14, 0xf0c419, t.yaw); }
    const [ox, oz] = t.W(t.u0 + .35, t.depth - .25);
    K.box(ox, GY, oz, .35, .16 * VX, .2, 0xdfe6ec, t.yaw); K.box(ox, GY + .16 * VX, oz, .36, .01, .21, 0x7f8c99, t.yaw);
    { const [x, z] = t.W(t.u1 - .5, t.depth - .25); K.box(x, GY, z, .5, .07, .25, 0xb7c3cc, t.yaw); } // 정비고
  }
  assignReal();
  // --- 야드 컨테이너 더미 (한 열 한 베이 = 인스턴스 하나, 단 색은 셰이더가 칠함)
  const stackList = [];
  for (const Bk of BLOCKS) {
    const t = Bk.t, r = seeded(Bk.i * 31 + 7);
    Bk.slots = [];
    for (let b = 0; b < Bk.nb; b++) for (let w = 0; w < Bk.rows; w++) {
      const v = Bk.v0 + (b + .5) * (CL + .01), du = (w - (Bk.rows - 1) / 2) * CW;
      const edge = Math.min(b, Bk.nb - 1 - b) < 2 ? .5 : 1;
      let h = r() < Bk.fill * edge ? 1 + Math.floor(r() * 5) : 0;
      if (h) stackList.push({ t, u: Bk.u + du, v, h });
      Bk.slots.push({ b, w, u: Bk.u + du, v, h });
    }
  }
  stacks = inst(boxGeo, CONT, stackList.length);
  stackList.forEach((s, i) => { const [x, z] = s.t.W(s.u, s.v); setM(stacks, i, x, GY, z, s.t.yaw + Math.PI / 2, CL, s.h * TH, CW * .97); });
  stacks.instanceMatrix.needsUpdate = true;
  // --- 움직이는 부품
  qcBoom = inst(boomGeo(), LAMB, QCS.length);
  qcTrolley = inst(qcMoveGeo(), LAMB, QCS.length);
  const sp = spreaderGeo(); const spMesh = inst(sp, LAMB, QCS.length); qcTrolley.sp = spMesh;
  const cab = new T.BoxGeometry(1, 1, 1); cab.translate(0, -.5, 0);
  qcTrolley.cab = inst(cab, new T.MeshLambertMaterial({ color: 0x222831 }), QCS.length * 2, false);
  qcCont = inst(boxGeo, CONT, QCS.length);
  for (const Q of QCS) for (let j = 0; j < NY; j++) YTS.push({ Q, j, i: YTS.length });
  ytBody = inst(ytGeo(), LAMB, YTS.length);
  ytCont = inst(boxGeo, CONT, YTS.length);
  armg = inst(armgGeo(BLOCKS[0].span), LAMB, BLOCKS.length * 2);
  // 배: 종류별 선체 인스턴스, 화물 베이
  let maxBays = 0;
  SHIPS.forEach((s, k) => { s.k = k; s.bays = Math.floor((s.L * .82 - .5) / (CL + .006)); maxBays = Math.max(maxBays, s.bays); hulls.push(inst(hullGeo(s), LAMB, BERTHS.length)); });
  cargo = inst(boxGeo, CONT, BERTHS.length * maxBays);
  cargo.maxBays = maxBays;
  shipLights = inst(towerGlow(), K.mats.glow, BERTHS.length * 2, false);
  // 외부 트럭: 터미널마다 게이트 ↔ 블록 끝
  for (const t of TERMS) for (let k = 0; k < 8; k++) XTS.push({ t, k, i: XTS.length, seed: Math.random() });
  xtBody = inst(xtGeo(), LAMB, XTS.length + 6);
  xtCont = inst(boxGeo, CONT, XTS.length + 6);
  // 블록마다 반출입 외부 트럭 경로 / 크레인 높이 정보
  prepTracks();
}

// ---------- 실제 입출항 신고 → 선석 일정 ----------
// 시각 기준: 2026-12-18 00:00 (KST). t=0~24 가 그날 하루.
const REAL = DATA.real;
const DAY0 = Date.UTC(2026, 11, 18);
const hoursOf = s => { const [d, hm] = s.split(' '), [Y, M, D] = d.split('-').map(Number), [h, m] = hm.split(':').map(Number); return (Date.UTC(Y, M - 1, D, h, m) - DAY0) / 3.6e6; };
const shipClass = grt => grt >= 120000 ? 0 : grt >= 80000 ? 1 : grt >= 35000 ? 2 : 3;
const OFFMODEL = [], NODRAW = [], OVERLAP = [];
function assignReal() {
  const list = REAL.vessels.map(r => ({ r, arr: hoursOf(r.arr), dep: hoursOf(r.dep) })).sort((a, b) => a.arr - b.arr);
  for (const o of list) {
    const r = o.r;
    if (r.type !== '풀컨테이너선') { NODRAW.push(o); continue; }
    const n = +r.sub, t = TERMS.find(t => t.code === r.fac && n >= t.sub0 && n < t.sub0 + t.berths);
    if (!t) { OFFMODEL.push(o); continue; }
    const B = t.berthList[n - t.sub0];
    const last = B.visits[B.visits.length - 1];
    if (last && o.arr < last.dep + 1.8) { OVERLAP.push(o); continue; }
    let h = 0; for (const ch of r.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const v = { arr: o.arr, dep: o.dep, s: shipClass(r.grt), dir: h & 1 ? 1 : -1, name: r.name, id: B.visits.length, r, box: REAL.containers[r.clsgn] };
    // 큰 배가 짧은 선석에 걸리면 옆 선석으로 넘친다 (실제 안벽은 선석 경계가 고정이 아님)
    B.visits.push(v);
  }
}
// ---------- 모의 운영 (모두 시각 t의 함수) ----------
const visitAt = (B, t) => B.visits.find(v => t >= v.arr - .9 && t <= v.dep + .9);
// 바다에서 선석까지 길: 서쪽 수로로 들어와 안쪽 바다(내항)로
const ENTRY = [P(128.7862, 35.0555), P(128.7866, 35.0655), P(128.7905, 35.0712)];
function berthPose(B, v) {
  const s = SHIPS[v.s], t = B.t;
  const [x, z] = t.W(B.u, -(s.B / 2 + .045));
  const yaw = t.yaw + (v.dir > 0 ? 0 : Math.PI);
  return { x, z, yaw };
}
const curves = new Map();
function pathFor(B, v) {
  const key = B.i * 100 + v.id; if (curves.has(key)) return curves.get(key);
  const t = B.t, bp = berthPose(B, v), s = SHIPS[v.s];
  const off = t.side === undefined ? 0 : 0;
  const [ax, az] = t.W(B.u - v.dir * s.L * .9, -1.6), [cx, cz] = t.W(B.u, -.9);
  const pts = [...ENTRY.map(([x, z]) => new T.Vector3(x, 0, z)), new T.Vector3(ax, 0, az), new T.Vector3(cx, 0, cz), new T.Vector3(bp.x, 0, bp.z)];
  const c = new T.CatmullRomCurve3(pts, false, 'centripetal', .5);
  curves.set(key, c); return c;
}
const angLerp = (a, b, f) => { let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * f; };
function shipPose(B, v, t) {
  const bp = berthPose(B, v);
  if (t >= v.arr && t <= v.dep) return { ...bp, state: 'docked' };
  const c = pathFor(B, v);
  const f = t < v.arr ? K.smooth(0, 1, (t - (v.arr - .9)) / .9) : 1 - K.smooth(0, 1, (t - v.dep) / .9);
  const p = c.getPointAt(f), tg = c.getTangentAt(Math.min(.999, Math.max(.001, f)));
  let yaw = Math.atan2(-tg.z, tg.x); if (t > v.dep) yaw += Math.PI;
  yaw = angLerp(yaw, bp.yaw, K.smooth(.72, 1, f));
  return { x: p.x, z: p.z, yaw, state: t < v.arr ? 'arriving' : 'leaving' };
}
// 크레인이 맡는 베이: 배 길이를 3등분
function qcBay(Q, v, c) { const s = SHIPS[v.s]; const per = Math.floor(s.bays / 3); const base = Q.q * per + 2; return base + Math.floor(c / (s.rows * 3)) % Math.max(1, per - 3); }
function shipLocal(B, v, pose, bay, tier) { // 배 위 베이 위치 → 월드
  const s = SHIPS[v.s];
  const lx = -s.L / 2 + .62 + bay * (CL + .006) + CL / 2;
  const cs = Math.cos(pose.yaw), sn = Math.sin(pose.yaw);
  return [pose.x + cs * lx, DECK + tier * TH, pose.z - sn * lx];
}
function cycleInfo(B, v, t) {
  const n = (t - v.arr) / CP, total = Math.floor((v.dep - v.arr - .3) / CP);
  return { n, c: Math.floor(n), ph: n - Math.floor(n), total, half: Math.floor(total / 2) };
}
// 크레인 상태: 트롤리 위치 v, 스프레더 높이, 컨테이너 실림
function qcState(Q, t) {
  const B = Q.B, v = visitAt(B, t);
  const H = GY + Q.H;
  if (!v || t < v.arr || t > v.dep - .3) return { idle: true, tv: .3, sy: H - .05, has: false, boom: 1.25 };
  const { c, ph, half } = cycleInfo(B, v, t + Q.q * CP * .31);
  const load = c >= half;
  const p = load ? 1 - ph : ph;
  const pose = berthPose(B, v), s = SHIPS[v.s];
  const shipV = -(s.B / 2 + .045) + (((c * 7 + Q.q * 3) % s.rows) - s.rows / 2 + .5) * CW;
  const bay = qcBay(Q, v, c);
  const tierTop = load ? Math.min(s.tiers, 1 + Math.floor(((c - half) % (s.rows * 3)) / s.rows)) : Math.max(1, s.tiers - Math.floor((c % (s.rows * 3)) / s.rows));
  const shipY = DECK + tierTop * TH, ytY = GY + .03 + TH;
  const top = H - .06;
  let tv, sy, has;
  const L = K.lerp, sm = K.smooth;
  if (p < .12) { tv = shipV; sy = L(top, shipY, sm(0, .12, p)); has = false; }
  else if (p < .25) { tv = shipV; sy = L(shipY, top, sm(.12, .25, p)); has = true; }
  else if (p < .5) { tv = L(shipV, .2, sm(.25, .5, p)); sy = top; has = true; }
  else if (p < .62) { tv = .2; sy = L(top, ytY, sm(.5, .62, p)); has = true; }
  else if (p < .72) { tv = .2; sy = L(ytY, top, sm(.62, .72, p)); has = false; }
  else { tv = L(.2, shipV, sm(.72, 1, p)); sy = top; has = false; }
  if (load) has = !has ? (p >= .12 && p < .62 ? true : false) : has; // 대칭이라 같은 구간
  return { idle: false, tv, sy, has, boom: 0, v, c, ph, load, bay, pose };
}
// 야드트랙터: 크레인 아래 → 블록 끝 → 다시 크레인
function ytPath(Y) {
  if (Y.path) return Y.path;
  const Q = Y.Q, t = Q.t;
  const blocks = t.blocks; let bi = 0, best = 1e9;
  blocks.forEach((b, k) => { const d = Math.abs(b.u - Q.u) + (k % 3 === Y.j ? 0 : .5); if (d < best) { best = d; bi = k; } });
  const Bk = blocks[Math.min(blocks.length - 1, Math.max(0, bi + Y.j - 1))];
  Y.block = Bk;
  const go = [[Q.u, .2], [Q.u + .1, .55], [Bk.u - .1, .55], [Bk.u - .05, .95], [Bk.u, Bk.v0 - .08]];
  const back = [[Bk.u, Bk.v0 - .08], [Bk.u + .08, .9], [Bk.u + .12, .75], [Q.u - .12, .75], [Q.u - .1, .3], [Q.u, .2]];
  const mk = arr => { const pts = arr.map(([u, v]) => t.W(u, v)); const seg = []; let L = 0; for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push({ a: pts[i], b: pts[i + 1], l, s: L }); L += l; } return { seg, L }; };
  Y.path = { go: mk(go), back: mk(back) };
  return Y.path;
}
function along(p, f) {
  const d = f * p.L; let s = p.seg[p.seg.length - 1];
  for (const g of p.seg) if (d <= g.s + g.l) { s = g; break; }
  const k = s.l ? (d - s.s) / s.l : 0;
  return { x: s.a[0] + (s.b[0] - s.a[0]) * k, z: s.a[1] + (s.b[1] - s.a[1]) * k, yaw: Math.atan2(-(s.b[1] - s.a[1]), s.b[0] - s.a[0]) };
}
function ytState(Y, t) {
  const Q = Y.Q, B = Q.B, v = visitAt(B, t), p = ytPath(Y);
  if (!v || t < v.arr || t > v.dep - .3) { // 주차
    const [x, z] = Q.t.W(Q.u - .06 + Y.j * .06, .62); return { x, z, yaw: Q.t.yaw + Math.PI / 2, has: false, idle: true };
  }
  const { half } = cycleInfo(B, v, t);
  const n = (t + Q.q * CP * .31 - v.arr) / CP - .56 - Y.j;
  const loop = n / NY, k = Math.floor(loop), f = loop - k;
  const cyc = k * NY + Y.j;
  const load = cyc >= half;
  let pos, has;
  if (f < .05) { pos = along(p.go, 0); }
  else if (f < .45) pos = along(p.go, K.smooth(.05, .45, f));
  else if (f < .6) pos = along(p.go, 1);
  else if (f < .97) pos = along(p.back, K.smooth(.6, .97, f));
  else pos = along(p.back, 1);
  has = load ? (f >= .55) : (f > .02 && f < .52);
  return { ...pos, has, cyc, f, load };
}
function xtState(X, t) {
  const tt = X.t, Bk = tt.blocks[(X.k * 5 + 3) % tt.blocks.length];
  const per = .45 + X.seed * .3, f = ((t / per + X.seed * 7) % 1 + 1) % 1;
  const g = [tt.W((tt.u0 + tt.u1) / 2 + (X.k - 4) * .1, tt.depth + .25), tt.W((tt.u0 + tt.u1) / 2 + (X.k - 4) * .1, tt.depth - .2), tt.W(Bk.u, tt.depth - .45), tt.W(Bk.u, Bk.v1 + .1)];
  const path = X.path || (X.path = (() => { const seg = []; let L = 0; const arr = [...g, ...g.slice(0, -1).reverse()]; for (let i = 0; i < arr.length - 1; i++) { const l = Math.hypot(arr[i + 1][0] - arr[i][0], arr[i + 1][1] - arr[i][1]); seg.push({ a: arr[i], b: arr[i + 1], l, s: L }); L += l; } return { seg, L }; })());
  const pos = along(path, f);
  return { ...pos, has: f < .48 ? X.k % 2 === 0 : X.k % 2 === 1, vis: f > .03 && f < .97 };
}

// ---------- 컨테이너 추적 (모의) ----------
function iso6346(owner, serial) {
  const map = {}; let v = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') { if (v % 11 === 0) v++; map[ch] = v++; }
  const s = owner + 'U' + String(serial).padStart(6, '0');
  let sum = 0; for (let i = 0; i < 10; i++) { const ch = s[i]; sum += (/[0-9]/.test(ch) ? +ch : map[ch]) * 2 ** i; }
  return `${owner}U ${String(serial).padStart(6, '0')} ${sum % 11 % 10}`;
}
const TRACKS = [];
function isoKind(iso) {
  const len = { '2': '20ft', '4': '40ft', 'L': '45ft' }[iso[0]] || '';
  const hc = iso[1] === '5' || iso.slice(2) === 'HC';
  const ty = { GP: '일반', HC: '일반', RE: '냉동(리퍼)', TN: '탱크', PL: '플랫랙' }[iso.slice(2)] || iso.slice(2);
  return `${len}${hc ? ' 하이큐브' : ''} ${ty} (${iso})`;
}
function prepTracks() {
  const r = seeded(4242);
  // 수입: 실제 컨테이너 번호(외항화물컨테이너정보)가 있는 배에서 고른다. 번호·배·선석은 실제, 위치와 시각은 모의.
  const imp = [];
  for (const B of BERTHS) for (const v of B.visits) if (v.box && v.dep > 0) imp.push({ B, v });
  imp.sort((a, b) => b.v.dep - a.v.dep);
  const plan = [];
  for (const c of imp) for (let k = 0; k < (c.v.dep > 24 ? 2 : 1); k++) plan.push({ ...c, smp: c.v.box.sample[k * 2 % c.v.box.sample.length] });
  // 수출: 실데이터에 수출 행이 없어 번호도 모의(SIM…)
  const exps = [];
  for (const B of BERTHS) for (const v of B.visits) {
    const ci = cycleInfo(B, v, v.arr), lo = Math.max(1, v.arr + ci.half * CP + .5), hi = Math.min(22, v.dep - 1);
    if (hi - lo > 1) exps.push({ B, v, lo, hi });
  }
  exps.sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo));
  const all = [...plan.slice(0, 4).map(c => ({ ...c, exp: false })), ...exps.slice(0, 2).map(c => ({ ...c, exp: true }))];
  all.forEach((c, k) => {
    const { B, v, exp } = c, Q = B.qcs[Math.floor(r() * 3)];
    const ci = cycleInfo(B, v, v.arr), off = Q.q * CP * .31;
    let T0, T1;
    if (exp) { T0 = c.lo; T1 = c.hi; }
    else { const end = v.arr + ci.half * CP; T0 = Math.max(.4, v.arr + .3); T1 = Math.min(end - .2, 21); if (T1 <= T0) { T0 = v.arr + .3; T1 = end - .2; } }
    const want = T0 + r() * (T1 - T0);
    let cyc = Math.floor((want - v.arr + off) / CP - (exp ? .38 : .12));
    cyc = exp ? Math.max(ci.half + 1, Math.min(ci.total - 2, cyc)) : Math.max(1, Math.min(ci.half - 2, cyc));
    const Y = YTS[Q.i * NY + (cyc % NY)];
    const id = exp ? iso6346(['SIM', 'MOK'][k % 2], 100000 + Math.floor(r() * 899999)) : c.smp[0];
    const tr = { id, B, v, Q, cyc, Y, exp, real: !exp, kind: exp ? '40ft 일반 (모의)' : isoKind(c.smp[1]) };
    tr.tPick = v.arr + (cyc + (exp ? .38 : .12)) * CP - off;
    tr.tDrop = v.arr + (cyc + (exp ? .88 : .62)) * CP - off;
    tr.tYard = exp ? tr.tPick - 2.1 * CP : tr.tDrop + 1.1 * CP;
    tr.slot = (() => { ytPath(Y); const Bk = Y.block; const sl = Bk.slots.filter(s => s.h > 0 && s.b > Bk.nb * .2); const s = sl[Math.floor(r() * sl.length)]; return { Bk, s }; })();
    if (exp) { tr.tGate = tr.tYard - (3 + r() * 5); if (tr.tGate < .2) tr.tGate = .2 + r(); }
    else tr.tGate = tr.tYard < 0 ? 2 + r() * 14 : Math.min(23.6, tr.tYard + 3 + r() * 6);
    tr.bay = qcBay(Q, v, cyc);
    TRACKS.push(tr);
  });
}
function trackPos(tr, t) {
  const { B, v, Q, Y } = tr, t0 = B.t;
  const slotPos = () => { const [x, z] = t0.W(tr.slot.s.u, tr.slot.s.v); return [x, GY + (tr.slot.s.h + 1) * TH, z]; };
  const gatePos = f => { const a = t0.W(tr.slot.Bk.u, tr.slot.Bk.v1 + .1), g = t0.W((t0.u0 + t0.u1) / 2, t0.depth + .35); return [K.lerp(a[0], g[0], f), GY + .03, K.lerp(a[1], g[1], f)]; };
  if (!tr.exp) {
    if (t < v.arr - .9) return { p: null, st: '바다 위 · 입항 전', where: `${v.name} 선상`, step: 0 };
    if (t < tr.tPick) { const pose = shipPose(B, v, t); return { p: shipLocal(B, v, pose, tr.bay, SHIPS[v.s].tiers + .5), st: t < v.arr ? '입항 중 · 선박에 실려 있음' : '선상 · 양하 대기', where: `${v.name} · 베이 ${String(tr.bay * 2 + 1).padStart(2, '0')}`, step: t < v.arr ? 0 : 1 }; }
    if (t < tr.tDrop + .02 * CP) { const s = qcState(Q, t), [x, z] = t0.W(Q.u, s.tv); return { p: [x, s.sy - .01, z], st: '안벽크레인이 내리는 중', where: `QC-${String(Q.i + 1).padStart(2, '0')} (${t0.k})`, step: 2 }; }
    if (t < tr.tYard) { const s = ytState(Y, t); return { p: [s.x, GY + .06, s.z], st: '야드트랙터로 이동 중', where: `YT-${String(Y.i + 1).padStart(3, '0')} → ${tr.slot.Bk.name}`, step: 3 }; }
    if (t < tr.tGate) return { p: slotPos(), st: '야드 장치 중', where: `${tr.slot.Bk.name} · 베이 ${tr.slot.s.b + 1} · 열 ${tr.slot.s.w + 1} · ${tr.slot.s.h + 1}단`, step: 4 };
    if (t < tr.tGate + .25) return { p: gatePos((t - tr.tGate) / .25), st: '외부 트럭으로 반출 중', where: `${t0.k} 게이트`, step: 5 };
    return { p: null, st: '반출 완료 · 터미널 밖', where: '내륙 운송', step: 6 };
  } else {
    if (t < tr.tGate - .25) return { p: null, st: '반입 전 · 화주 공장/창고', where: '내륙', step: 0 };
    if (t < tr.tGate) return { p: gatePos(1 - (t - (tr.tGate - .25)) / .25), st: '외부 트럭으로 반입 중', where: `${t0.k} 게이트`, step: 1 };
    if (t < tr.tYard) return { p: slotPos(), st: '야드 장치 중 · 선적 대기', where: `${tr.slot.Bk.name} · 베이 ${tr.slot.s.b + 1} · 열 ${tr.slot.s.w + 1} · ${tr.slot.s.h + 1}단`, step: 2 };
    if (t < tr.tPick) { const s = ytState(Y, t); return { p: [s.x, GY + .06, s.z], st: '야드트랙터로 안벽 이동 중', where: `YT-${String(Y.i + 1).padStart(3, '0')} → QC-${String(Q.i + 1).padStart(2, '0')}`, step: 3 }; }
    if (t < tr.tDrop) { const s = qcState(Q, t), [x, z] = t0.W(Q.u, s.tv); return { p: [x, s.sy - .01, z], st: '안벽크레인이 싣는 중', where: `QC-${String(Q.i + 1).padStart(2, '0')} (${t0.k})`, step: 4 }; }
    if (t <= v.dep + .9) { const pose = shipPose(B, v, t); return { p: shipLocal(B, v, pose, tr.bay, SHIPS[v.s].tiers + .5), st: t <= v.dep ? '선적 완료 · 출항 대기' : '출항 중', where: `${v.name} · 베이 ${String(tr.bay * 2 + 1).padStart(2, '0')}`, step: 5 }; }
    return { p: null, st: '항해 중 · 신항을 떠남', where: `${v.name}`, step: 6 };
  }
}
const hm0 = h => { let m = Math.round(h * 60); m = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const hm = h => (h < 0 ? '17일 ' : h >= 24 ? (h >= 48 ? '20일 ' : '19일 ') : '') + hm0(h);
function trackSteps(tr) {
  const v = tr.v, n = v.name, k = tr.B.t.k;
  return tr.exp ? [
    ['반입 예약', '전날'], [`게이트 반입 (${k})`, hm(tr.tGate)], ['야드 장치', hm(tr.tGate + .02)], ['야드트랙터 이송', hm(tr.tYard)], [`선적 · QC-${tr.Q.i + 1}`, hm(tr.tPick)], [`${n} 적재`, hm(tr.tDrop)], ['출항', hm(v.dep)],
  ] : [
    [`${n} 입항 (총톤수 ${v.r.grt.toLocaleString('ko-KR')}t)`, hm(v.arr)], ['접안 · 양하 대기', hm(v.arr)], [`양하 · QC-${tr.Q.i + 1}`, hm(tr.tPick)], ['야드트랙터 이송', hm(tr.tDrop)], ['야드 장치', hm(tr.tYard)], ['게이트 반출', hm(tr.tGate)], ['내륙 운송', hm(tr.tGate + .25)],
  ];
}

// ---------- 그리기 갱신 ----------
let trkSel = 0, follow = false, labels = true;
const pins = [];
let trkPin, beacon;
function addPins() {
  for (const t of TERMS) {
    const [x, z] = t.W((t.u0 + t.u1) / 2, t.depth * .6);
    const el = document.createElement('div'); el.className = 'pin';
    el.innerHTML = `<b>${t.k}</b>${t.name} · ${t.stage}`;
    document.body.appendChild(el); pins.push({ el, v: new T.Vector3(x, .5, z) });
  }
  for (const B of BERTHS) { const el = document.createElement('div'); el.className = 'pin ship'; document.body.appendChild(el); B.pin = el; B.pv = new T.Vector3(); }
  trkPin = document.createElement('div'); trkPin.className = 'pin trk'; document.body.appendChild(trkPin);
  const g = new T.CylinderGeometry(.03, .03, 1, 10, 1, true); g.translate(0, .5, 0);
  beacon = new T.Mesh(g, new T.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: .75, depthWrite: false }));
  beacon.renderOrder = 5; K.scene.add(beacon);
  const rg = new T.RingGeometry(.05, .075, 24); rg.rotateX(-Math.PI / 2);
  beacon.ring = new T.Mesh(rg, new T.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: .9, depthWrite: false, side: T.DoubleSide }));
  K.scene.add(beacon.ring);
}
const pv = new T.Vector3();
function place(el, v, show) {
  pv.copy(v).project(K.camera);
  const vis = show && pv.z < 1 && Math.abs(pv.x) < 1.05 && Math.abs(pv.y) < 1.05;
  el.style.display = vis ? '' : 'none';
  if (vis) el.style.transform = `translate(${(pv.x * .5 + .5) * innerWidth}px, ${(-pv.y * .5 + .5) * innerHeight}px) translate(-50%, -100%) translateY(-6px)`;
}
let lastUI = -1;
function update(t) {
  // 배
  const cnt = SHIPS.map(() => 0);
  let ci = 0, docked = 0, working = 0, moves = 0;
  for (const B of BERTHS) {
    const v = visitAt(B, t);
    for (const vv of B.visits) { // 오늘 0시부터 지금까지 처리한 이동 수
      const a = Math.max(vv.arr, 0), b = Math.min(vv.dep - .3, t);
      if (b > a) moves += 3 * (b - a) / CP;
    }
    if (!v) { for (let k = 0; k < cargo.maxBays; k++) cargo.setMatrixAt(B.i * cargo.maxBays + k, ZERO); shipLights.setMatrixAt(B.i * 2, ZERO); shipLights.setMatrixAt(B.i * 2 + 1, ZERO); continue; }
    const s = SHIPS[v.s], pose = shipPose(B, v, t);
    if (pose.state === 'docked') docked++;
    setM(hulls[v.s], cnt[v.s]++, pose.x, 0, pose.z, pose.yaw);
    // 화물: 베이별 높이 = 처음 단수 - 양하한 만큼 (+ 적하)
    const ci2 = cycleInfo(B, v, Math.min(Math.max(t, v.arr), v.dep - .3));
    const per = Math.floor(s.bays / 3);
    const r = seeded(B.i * 97 + v.id * 13);
    for (let k = 0; k < cargo.maxBays; k++) {
      const idx = B.i * cargo.maxBays + k;
      const lxk = -s.L / 2 + .62 + k * (CL + .006) + CL / 2, hxk = s.L / 2 - s.L * s.house;
      if (k >= s.bays || Math.abs(lxk - hxk) < .1) { cargo.setMatrixAt(idx, ZERO); r(); continue; }
      let h = Math.max(1, s.tiers - Math.floor(r() * 3));
      if (pose.state !== 'arriving') {
        const q = Math.min(2, Math.floor((k - 2) / Math.max(1, per)));
        if (k >= 2 && q >= 0) {
          const c = ci2.c, base = q * per + 2, span = Math.max(1, per - 3);
          const disc = Math.min(c, ci2.half), done = Math.floor(disc / (s.rows * 3));
          const bk = k - base;
          if (bk >= 0 && bk < span) {
            let hh = h;
            if (bk < done) hh = 1; else if (bk === done) hh = Math.max(1, h - Math.floor((disc % (s.rows * 3)) / s.rows));
            if (c > ci2.half) { const ld = c - ci2.half, ldone = Math.floor(ld / (s.rows * 3)); if (bk < ldone) hh = s.tiers; else if (bk === ldone) hh = Math.max(hh, 1 + Math.floor((ld % (s.rows * 3)) / s.rows)); }
            h = hh;
          }
        }
      }
      const [x, y, z] = shipLocal(B, v, pose, k, 0);
      setM(cargo, idx, x, y, z, pose.yaw, CL, h * TH, s.rows * CW);
    }
    // 항해등
    const cs = Math.cos(pose.yaw), sn = Math.sin(pose.yaw);
    const hx = s.L / 2 - s.L * s.house;
    setM(shipLights, B.i * 2, pose.x + cs * hx, DECK + .46 * VX / 1.8, pose.z - sn * hx, 0);
    setM(shipLights, B.i * 2 + 1, pose.x + cs * (s.L / 2 - .05), DECK + .02, pose.z - sn * (s.L / 2 - .05), 0);
  }
  hulls.forEach((h, k) => { h.count = cnt[k]; h.instanceMatrix.needsUpdate = true; });
  cargo.instanceMatrix.needsUpdate = true; shipLights.instanceMatrix.needsUpdate = true;
  // 안벽크레인
  for (const Q of QCS) {
    const s = qcState(Q, t), t0 = Q.t, H = GY + Q.H;
    if (!s.idle) working++;
    const [hx, hz] = t0.W(Q.u, .05);
    const yaw = t0.yaw + Math.PI / 2; // 로컬 +x가 바다 쪽(-n)으로 가도록
    const yawSea = Math.atan2(t0.n[1], -t0.n[0]);
    setM(qcBoom, Q.i, hx, H + .04, hz, yawSea, 1, 1, 1, s.boom);
    const [tx, tz] = t0.W(Q.u, s.tv);
    const ty = s.idle ? H + .02 : H - .01;
    setM(qcTrolley, Q.i, tx, ty, tz, t0.yaw);
    setM(qcTrolley.sp, Q.i, tx, s.sy, tz, t0.yaw + Math.PI / 2);
    const cabL = Math.max(.001, ty - s.sy - .01);
    for (const k of [0, 1]) { const [cx, cz] = t0.W(Q.u + (k ? .015 : -.015), s.tv); setM(qcTrolley.cab, Q.i * 2 + k, cx, ty, cz, 0, .003, cabL, .003); }
    if (s.has) setM(qcCont, Q.i, tx, s.sy - TH, tz, t0.yaw + Math.PI / 2, CL, TH, CW); else qcCont.setMatrixAt(Q.i, ZERO);
  }
  [qcBoom, qcTrolley, qcTrolley.sp, qcTrolley.cab, qcCont].forEach(m => m.instanceMatrix.needsUpdate = true);
  // 야드트랙터
  for (const Y of YTS) {
    const s = ytState(Y, t);
    setM(ytBody, Y.i, s.x, GY + .006, s.z, s.yaw);
    if (s.has) setM(ytCont, Y.i, s.x - Math.cos(s.yaw) * .025, GY + .028, s.z + Math.sin(s.yaw) * .025, s.yaw, CL, TH, CW); else ytCont.setMatrixAt(Y.i, ZERO);
  }
  ytBody.instanceMatrix.needsUpdate = ytCont.instanceMatrix.needsUpdate = true;
  // 야드크레인: 블록 양 끝에서 오가며 일한다
  for (const Bk of BLOCKS) {
    const t0 = Bk.t, L = Bk.v1 - Bk.v0;
    for (const k of [0, 1]) {
      const f = .5 + .5 * Math.sin(t * (9 + k * 3) + Bk.seed * (k + 1));
      const v = k ? Bk.v1 - .1 - f * L * .45 : Bk.v0 + .1 + f * L * .45;
      const [x, z] = t0.W(Bk.u, v);
      setM(armg, Bk.i * 2 + k, x, GY, z, t0.yaw + Math.PI / 2);
    }
  }
  armg.instanceMatrix.needsUpdate = true;
  // 외부 트럭
  let xi = 0;
  for (const X of XTS) {
    const s = xtState(X, t);
    if (!s.vis) { xtBody.setMatrixAt(xi, ZERO); xtCont.setMatrixAt(xi, ZERO); xi++; continue; }
    setM(xtBody, xi, s.x, GY + .006, s.z, s.yaw);
    if (s.has) setM(xtCont, xi, s.x - Math.cos(s.yaw) * .03, GY + .019, s.z + Math.sin(s.yaw) * .03, s.yaw, CL, TH, CW); else xtCont.setMatrixAt(xi, ZERO);
    xi++;
  }
  // 추적 중인 컨테이너가 게이트를 지날 때 쓰는 트럭
  const tr = TRACKS[trkSel];
  const tp = tr && trackPos(tr, t);
  for (let k = 0; k < 6; k++) { xtBody.setMatrixAt(XTS.length + k, ZERO); xtCont.setMatrixAt(XTS.length + k, ZERO); }
  if (tp && tp.p && ((!tr.exp && tp.step === 5) || (tr.exp && tp.step === 1))) {
    const a = tr.B.t.W(tr.slot.Bk.u, tr.slot.Bk.v1 + .1), g = tr.B.t.W((tr.B.t.u0 + tr.B.t.u1) / 2, tr.B.t.depth + .35);
    const yaw = Math.atan2(-(g[1] - a[1]), g[0] - a[0]) + (tr.exp ? Math.PI : 0);
    setM(xtBody, XTS.length, tp.p[0], GY + .006, tp.p[2], yaw);
    setM(xtCont, XTS.length, tp.p[0] - Math.cos(yaw) * .03, GY + .019, tp.p[2] + Math.sin(yaw) * .03, yaw, CL, TH, CW);
  }
  xtBody.instanceMatrix.needsUpdate = xtCont.instanceMatrix.needsUpdate = true;
  // 표지
  if (tp && tp.p) {
    beacon.visible = beacon.ring.visible = true;
    const pulse = 1 + .25 * Math.sin(K.elapsed * 5);
    beacon.position.set(tp.p[0], tp.p[1] + TH, tp.p[2]); beacon.scale.set(pulse, .6, pulse);
    beacon.ring.position.set(tp.p[0], tp.p[1] + .005, tp.p[2]); beacon.ring.scale.setScalar(pulse * 1.3);
    trkPin.innerHTML = `${tr.id}`;
    place(trkPin, pv.set(tp.p[0], tp.p[1] + .7, tp.p[2]).clone(), true);
    if (follow) { K.controls.target.lerp(new T.Vector3(tp.p[0], tp.p[1], tp.p[2]), .08); }
  } else { beacon.visible = beacon.ring.visible = false; trkPin.style.display = 'none'; }
  for (const p of pins) place(p.el, p.v, labels);
  for (const B of BERTHS) { const v = visitAt(B, t); if (!v) { B.pin.style.display = 'none'; continue; } if (B.pin.v !== v) { B.pin.v = v; B.pin.innerHTML = `${v.name}<br><small>${B.dock} · ${v.r.flag}</small>`; } const ps = shipPose(B, v, t); place(B.pin, B.pv.set(ps.x, .55, ps.z), labels && K.camera.position.distanceTo(B.pv) < 26); }
  // 판
  const now = Math.floor(K.elapsed * 4);
  if (now !== lastUI) {
    lastUI = now;
    $('k1').textContent = `${docked}/${BERTHS.length}`;
    $('k2').textContent = `${working}/${QCS.length}`;
    $('k3').textContent = Math.round(moves * 1.6).toLocaleString('ko-KR');
    if (tr) {
      const steps = trackSteps(tr);
      $('tinfo').innerHTML = `<div class="now"><b>${tp.st}</b><br>${tp.where}</div><div style="opacity:.8">${tr.kind} · ${tr.exp ? '수출(선적) · 번호 모의' : '수입(양하) · 번호 실제'} · ${tr.B.t.k} ${tr.B.dock}${tr.v.box ? ` · 이 배 컨테이너 ${tr.v.box.total.toLocaleString('ko-KR')}개 신고 · ${Object.keys(tr.v.box.lines)[0]}` : ''}</div><ol>${steps.map((s, i) => `<li class="${i < tp.step ? 'done' : i === tp.step ? 'cur' : ''}">${s[0]} <span style="opacity:.75">${s[1]}</span></li>`).join('')}</ol>`;
    }
  }
}

// ---------- 별 ----------
function buildStars() {
  const sp = [];
  for (let i = 0; i < 500; i++) { const th = Math.random() * 6.283, ph = .08 + Math.random() * 1.2, R = 300; sp.push(Math.cos(th) * Math.cos(ph) * R, Math.sin(ph) * R, Math.sin(th) * Math.cos(ph) * R); }
  const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
  const sm = new T.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
  K.scene.add(new T.Points(sg, sm)); K.timeHooks.push(n => sm.opacity = n * .6);
}

// ---------- 판(패널) ----------
function buildPanel() {
  const d = document.createElement('aside'); d.id = 'panel'; d.setAttribute('aria-label', '디지털 트윈 정보');
  d.innerHTML = `<h2>부산항 신항 디지털 트윈</h2>
  <div class="kpi"><div><b id="k1">-</b><span>접안 컨테이너선<span class="tag r">실제</span></span></div><div><b id="k2">-</b><span>작업 중 안벽크레인<span class="tag s">모의</span></span></div><div><b id="k3">-</b><span>오늘 처리 TEU<span class="tag s">모의</span></span></div></div>
  <div style="font-size:12px;opacity:.85">2026년 12월 18일(목) 하루. 선박 이름·선석·입출항 시각은 해양수산부 입출항 신고 자료입니다<span class="tag r">실제</span><br>2026년 11월 부산항 입항 <b>${(REAL.monthly.etr['국적선'] + REAL.monthly.etr['외국선'] + REAL.monthly.etr['연안선']).toLocaleString('ko-KR')}척</b><span class="tag r">실제</span> · 2025년 컨테이너 물동량 2,488만 TEU<span class="tag r">실제</span></div>
  <h3>컨테이너 추적<span class="tag r">번호 실제</span><span class="tag s">위치 모의</span></h3>
  <div id="trk" role="group" aria-label="추적할 컨테이너"></div>
  <div id="tinfo" aria-live="off"></div>
  <button id="follow" aria-pressed="false">카메라 따라가기</button>
  <details><summary>오늘 신항 선석 일정 (입출항 신고)</summary><div id="sched"></div></details>
  <details><summary>무엇이 실제이고 무엇이 모의인가</summary>
  <p><span class="tag r">실제</span> 해안선, 안벽 위치, 숲, 도로, 터미널 밖 건물(Overture Maps · © OpenStreetMap 기여자, ODbL), 산 높이(AWS Terrain Tiles), 터미널 이름과 공개 제원(아래 표), 2025년 부산항 물동량.</p>
  <p><span class="tag r">실제</span> 컨테이너선 이름·국적·총톤수, 부두·선석, 입항·출항 시각: ${REAL.src.vessels}. 배에 실린 컨테이너 수와 번호(수입분 일부): ${REAL.src.containers}. 받은 날 ${REAL.fetched}, 미래 시각은 신고된 예정 시각입니다. 데이터는 페이지에 구워 넣었고 인증키는 들어 있지 않습니다.</p>
  <p><span class="tag s">모의</span> 배 모양(총톤수로 4종 가운데 고름), 접안 방향, 크레인·트랙터·트럭 동작, 야드 적재량, 컨테이너의 야드 위치와 단계별 시각, 수출 컨테이너 번호(SIM·MOK로 시작). 공개 API에는 야드 좌표와 실시간 위치(AIS)가 없습니다. 안벽크레인 시간당 28회, 크레인당 트랙터 3대 규칙으로 움직이므로 타임라인을 되감으면 같은 장면이 나옵니다.</p>
  <table><tr><th>터미널</th><th>단계</th><th>부두·선석</th><th>근거</th></tr>${TERMS.map(t => `<tr><td>${t.k}</td><td>${t.stage}</td><td>${t.dock} ${t.berths}</td><td>${t.src}</td></tr>`).join('')}</table>
  <p style="font-size:12px;opacity:.8">부두 번호와 운영사 대응(1부두 PNIT, 2부두 PNC, 3부두 HJNC, 4부두 HPNT, 5부두 BNCT)은 언론 보도 기준이고, 6부두 BCT는 기사 1건이 근거입니다. 선석 번호의 방향(어느 끝이 1선석인지)과 남컨테이너부두의 터미널 순서는 추정입니다. 야드는 모두 안벽과 직각인 자동화 블록으로 단순화했습니다. 높이는 1.8배 과장.</p>
  </details>`;
  if (innerWidth < 640) d.hidden = true;
  document.body.appendChild(d);
  const fm = h => hm(h).replace('17일 ', '전날 ').replace('19일 ', '다음날 ').replace('20일 ', '모레 ');
  const rows = []; for (const B of BERTHS) for (const v of B.visits) if (v.dep > 0 && v.arr < 24) rows.push(`<tr><td>${B.t.k} ${B.dock}</td><td>${v.name}</td><td>${fm(v.arr)}</td><td>${fm(v.dep)}</td></tr>`);
  const other = [...OFFMODEL, ...OVERLAP, ...NODRAW].filter(o => o.dep > 0 && o.arr < 24);
  $('sched').innerHTML = `<table><tr><th>선석</th><th>배</th><th>입항</th><th>출항</th></tr>${rows.join('')}</table>` +
    `<p style="font-size:12px;opacity:.8">그리지 않은 배 ${other.length}척: ${other.map(o => `${o.r.name}(${o.r.facNm}${o.r.type !== '풀컨테이너선' ? ', ' + o.r.type : ''})`).join(', ')}. 7부두(서컨테이너부두)·다목적부두는 모형 범위 밖이고, 같은 선석에 겹쳐 신고된 소형선과 컨테이너선이 아닌 배는 빼었습니다.</p>`;
  const tb = $('trk');
  TRACKS.forEach((tr, i) => { const b = document.createElement('button'); b.textContent = tr.id.slice(0, 11); b.title = tr.id; b.onclick = () => { trkSel = i; syncTrk(); lastUI = -1; }; tb.appendChild(b); });
  $('follow').onclick = () => { follow = !follow; $('follow').setAttribute('aria-pressed', follow); };
  const cr = document.createElement('div'); cr.className = 'credit';
  cr.innerHTML = '선박 입출항: 해양수산부(공공데이터포털) · 지형·건물·길: <a href="https://overturemaps.org/">Overture Maps</a> (© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 기여자) · 고도: AWS Terrain Tiles · 장비·컨테이너 움직임은 모의';
  document.body.appendChild(cr);
}
function syncTrk() { [...$('trk').children].forEach((b, i) => b.setAttribute('aria-pressed', i === trkSel)); }
function syncSpd() { document.querySelectorAll('[data-sp]').forEach(b => b.setAttribute('aria-pressed', Math.abs(+b.dataset.sp - K.speed) < 1e-4)); }

K.updaters.push(() => update(K.t));
window.twin = { QCS, BERTHS, TRACKS, TERMS, qcState };
K.extra = () => ({ trk: trkSel, view: $('view').value, labels, speed: K.speed });
K.boot(() => {
  build();
  addPins();
  buildPanel();
  const d = window.claude?.hot?.data || {};
  if (typeof d.trk === 'number' && d.trk < TRACKS.length) trkSel = d.trk;
  if (typeof d.labels === 'boolean') labels = d.labels;
  if (typeof d.speed === 'number') K.speed = d.speed;
  syncTrk(); syncSpd(); $('panelBtn').setAttribute('aria-pressed', !$('panel').hidden);
  $('labels').setAttribute('aria-pressed', labels);
  document.querySelectorAll('[data-sp]').forEach(b => b.addEventListener('click', () => { K.speed = +b.dataset.sp; syncSpd(); if (!K.playing) $('play').click(); }));
  $('labels').onclick = () => { labels = !labels; $('labels').setAttribute('aria-pressed', labels); };
  $('panelBtn').onclick = () => { const p = $('panel'); p.hidden = !p.hidden; $('panelBtn').setAttribute('aria-pressed', !p.hidden); };
  const setView = k => { const v = VIEWS[k]; follow = false; $('follow').setAttribute('aria-pressed', false); K.camera.position.set(...v.cam); K.controls.target.set(...v.target); };
  $('view').onchange = () => setView($('view').value);
  if (d.view && VIEWS[d.view]) { $('view').value = d.view; setView(d.view); }
  $('home').addEventListener('click', () => { $('view').value = 'all'; follow = false; });
});

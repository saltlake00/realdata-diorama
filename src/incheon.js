/* 인천신항 컨테이너 실데이터 트윈
   실제: 해안선·숲·건물·도로(Overture Maps / OpenStreetMap), 안벽선(해안선에서 읽음),
         선석 배정과 입출항 시각, 안벽크레인별 본선 작업 시간과 처리 밴 수, 양적하 컨테이너 번호, 반출입 예정 시각, 게이트 혼잡도
         (인천항만공사 공공데이터, 받은 날짜·시각은 DATA.real.day·fetched).
   모의: 배 모양, 크레인 한 사이클씩의 동작, 야드트랙터·트럭 동작, 야드 적재량과 컨테이너의 야드 위치. (시각의 함수라 되감을 수 있다) */
const T = THREE;
const $ = id => document.getElementById(id);
const VX = 1.8;                    // 높이 과장
const TH = 2.6 * VX / 100;         // 컨테이너 한 단 높이(단위: 100 m)
const CL = .122, CW = .0244;       // 40피트 컨테이너 길이·폭
const GY = TH;                     // 부두 바닥 높이 (물 = 0)
const DECK = 5 * TH;               // 배 갑판 높이
const NY = 3;                      // 크레인 한 대에 붙는 야드트랙터 수

K.init({ cam: [-7, 11, 15], target: [0, 0, -.6], fov: 30, shadow: 24, sunAz: .8, maxD: 80, minD: .6, maxPolar: 1.4 });
K.camera.near = .15; K.camera.far = 600; K.camera.updateProjectionMatrix();
K.waveAmp = .004;
K.speed = 1 / 60;
// 시각 기준: 자료 날짜(DATA.real.day) 00:00 KST. 페이지를 열면 지금 한국 시각으로 시작한다.
const DAY0 = Date.parse(DATA.real.day + 'T00:00:00+09:00');
const nowH = () => (Date.now() - DAY0) / 3600e3;
const NOW0 = nowH(), SAME_DAY = NOW0 >= 0 && NOW0 < 24;
const FETCH_H = (Date.parse(DATA.real.fetched.replace(' ', 'T') + ':00+09:00') - DAY0) / 3600e3;
K.t = ((NOW0 % 24) + 24) % 24;
const DAYTXT = (d => `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${'일월화수목금토'[d.getUTCDay()]})`)(new Date(DAY0 + 9 * 3600e3));
const VIEWS = {
  all: { cam: [-7, 11, 15], target: [0, 0, -.6] },
  wide: { cam: [-2, 26, 30], target: [0, 0, -1.2] },
  snct: { cam: [-9, 5.2, 9.5], target: [-3, 0, .4] },
  hjit: { cam: [-1, 5.2, 9.5], target: [5, 0, .4] },
  crane: { cam: [-6.5, 1.5, 3.2], target: [-5.5, .25, -.2] },
};

// ---------- 좌표 ----------
const [LON0, LAT0] = DATA.origin;
const KX = 111320 * Math.cos(LAT0 * Math.PI / 180) / 100, KZ = 111320 / 100;
const P = (lon, lat) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];
const [BW, BS, BE, BN] = DATA.bbox;
const [X0, Z1] = P(BW, BS), [X1, Z0] = P(BE, BN);
const WW = X1 - X0, DD = Z1 - Z0;

// ---------- 터미널 ----------
// 안벽선은 해안선 자료(37.3418°N, 126.6227~126.6408°E, 1.6 km)에서 읽었다. 두 터미널이 800 m씩 나눠 쓴다고 보고,
// 서쪽 SNCT · 동쪽 HJIT 배치와 선석 순서(서→동)는 추정이다. 선석 이름(B1~B3, A~C)과 크레인 번호는 API 값 그대로.
const REAL = DATA.real;
const QUAYS = [
  { a: [126.62268, 37.34182], b: [126.64078, 37.34182], side: -1, depth: 5.6, terms: [
    { k: 'SNCT', code: 'IT001', name: '선광신컨테이너터미널', len: 8, berths: ['B1', 'B2', 'B3'], qcs: ['QC101', 'QC102', 'QC103', 'QC104', 'QC105', 'QC116', 'QC117'], src: '안벽 800 m (보도). 선석·크레인 번호는 인천항만공사 API' },
    { k: 'HJIT', code: 'IT004', name: '한진인천컨테이너터미널', len: 8, berths: ['A', 'B', 'C'], qcs: ['QC101', 'QC102', 'QC103', 'QC104', 'QC105', 'QC106', 'QC107'], src: '안벽 길이는 SNCT와 같다고 보고 나눔. 선석·크레인 번호는 인천항만공사 API' },
  ] },
];
const TERMS = [];
for (const q of QUAYS) {
  const [ax, az] = P(...q.a), [bx, bz] = P(...q.b);
  const L = Math.hypot(bx - ax, bz - az);
  const e = [(bx - ax) / L, (bz - az) / L];
  let n = [-e[1], e[0]]; if (Math.sign(n[1]) !== q.side) n = [-n[0], -n[1]];
  let u0 = 0;
  const tot = q.terms.reduce((s, t) => s + t.len, 0), k = L / tot;
  for (const t of q.terms) {
    t.ax = ax; t.az = az; t.e = e; t.n = n; t.u0 = u0; t.u1 = u0 + t.len * k; t.depth = q.depth;
    t.W = (u, v) => [ax + e[0] * u + n[0] * v, az + e[1] * u + n[1] * v];
    t.yaw = Math.atan2(-e[1], e[0]);
    t.sg = Math.sign(-n[0] * e[1] + n[1] * e[0]) || 1; // 로컬 +z가 육지 쪽이면 1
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
  const base = -.62;
  K.box(0, base - .3, 0, WW + .6, .3, DD + .6, 0x3b2b22);
  K.box(0, base - .42, 0, WW + .8, .12, DD + .8, 0x2c201a);
  K.box(0, base, 0, WW, .04, DD, 0x2a4f63);
  K.water({ W: WW, D: DD, y: 0, baseY: base + .04, color: 0x2a6f93, opacity: .85 });
  for (const ring of DATA.land) {
    const g = new T.ExtrudeGeometry(shapeOf(ring), { depth: GY - base, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2); g.translate(0, base, 0);
    K.put(g, 0xb4ae9b);
  }
  for (const t of TERMS) {
    const pts = [[t.u0, 0], [t.u1, 0], [t.u1, t.depth], [t.u0, t.depth]].map(([u, v]) => t.W(u, v));
    const s = new T.Shape(pts.map(([x, z]) => new T.Vector2(x, -z)));
    const g = new T.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.translate(0, GY + .006, 0);
    K.put(g, 0x6d7177);
    const [cx, cz] = t.W((t.u0 + t.u1) / 2, .015);
    K.box(cx, GY, cz, t.u1 - t.u0, .012, .03, 0xe2c044, t.yaw);
    for (const v of [.05, .35]) { const [rx, rz] = t.W((t.u0 + t.u1) / 2, v); K.box(rx, GY, rz, t.u1 - t.u0, .011, .008, 0x3a3a3a, t.yaw); }
    {
      const pg = new T.ShapeGeometry(s); pg.rotateX(-Math.PI / 2); pg.translate(0, GY + .016, 0);
      const pm = new T.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
      K.timeHooks.push(n => pm.opacity = .22 * n);
      const mesh = new T.Mesh(pg, pm); mesh.renderOrder = 4; K.scene.add(mesh);
    }
    for (const v of [.55, .75, t.depth - .45]) { const [lx, lz] = t.W((t.u0 + t.u1) / 2, v); K.box(lx, GY + .006, lz, t.u1 - t.u0, .004, .006, 0xdadada, t.yaw); }
    // 선석 경계 표시
    t.berths.forEach((b, i) => { if (!i) return; const [x, z] = t.W(t.u0 + (t.u1 - t.u0) * i / t.berths.length, .03); K.box(x, GY + .007, z, .01, .004, .05, 0xffffff, t.yaw); });
  }
  // 두 터미널 경계 울타리
  { const t = TERMS[1], [x, z] = t.W(t.u0, t.depth / 2 + .4); K.box(x, GY, z, .012, .03, t.depth - .8, 0x9aa1a6, t.yaw); }
  for (const ring of DATA.wood) {
    const g = new T.ShapeGeometry(shapeOf(ring)); g.rotateX(-Math.PI / 2); g.translate(0, GY + .005, 0);
    K.put(g, 0x5d8a4a);
  }
  for (const r of DATA.road) {
    for (let i = 0; i < r.p.length - 1; i++) {
      const [x0, z0] = r.p[i], [x1, z1] = r.p[i + 1];
      if (inTerm((x0 + x1) / 2, (z0 + z1) / 2)) continue;
      const L = Math.hypot(x1 - x0, z1 - z0); if (L < .005) continue;
      K.box((x0 + x1) / 2, GY, (z0 + z1) / 2, L + r.w / 200, r.w > 15 ? .011 : .008, r.w / 100, r.w > 15 ? 0x55585e : 0x6a6d72, Math.atan2(-(z1 - z0), x1 - x0));
    }
  }
  // 인천대교: 물 위로 높게
  for (const b of DATA.bridge) for (let i = 0; i < b.p.length - 1; i++) {
    const [x0, z0] = b.p[i], [x1, z1] = b.p[i + 1], L = Math.hypot(x1 - x0, z1 - z0); if (L < .01) continue;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, yaw = Math.atan2(-(z1 - z0), x1 - x0);
    K.box(mx, .55, mz, L + .05, .035, .3, 0x8a8d92, yaw);
    if (i % 2 === 0) K.box(mx, -.6, mz, .06, 1.15, .2, 0x9a9da2, yaw);
  }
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
let qcBody, qcBoom, qcTrolley, qcCont, ytBody, ytCont, armg, stacks, hulls = [], cargo, xtBody, xtCont, shipLights, trkCont;
function seeded(s) { let x = s >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
// 인천신항에 드는 배 크기 3종 (길이·폭 단위 100 m). 어느 종류로 그릴지는 작업량으로 고른다(추정).
const SHIPS = [
  { cls: '2,500~4,000TEU급', L: 2.2, B: .32, rows: 13, tiers: 6, house: .82 },
  { cls: '1,000~2,500TEU급', L: 1.75, B: .27, rows: 10, tiers: 5, house: .84 },
  { cls: '1,000TEU급 미만', L: 1.35, B: .22, rows: 8, tiers: 4, house: .86 },
];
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
// 안벽크레인 몸체(움직이는 것): 로컬 x = 안벽 방향, 로컬 z = 육지 쪽(sg)
function qcBodyGeo(sg) {
  const g = GB(), H = .48 * VX, w = .17, C = 0xcf3e31;
  for (const du of [-w / 2, w / 2]) for (const v of [.05, .35]) g.box(du, 0, v * sg, .016, H, .016, C);
  for (const v of [.05, .35]) { g.box(0, H * .45, v * sg, w + .02, .015, .02, C); g.box(0, 0, v * sg, w + .04, .015, .03, 0x3b4048); }
  for (const du of [-w / 2, w / 2]) g.box(du, H, .2 * sg, .02, .02, .34, C);
  for (const dz of [-.04, .04]) g.box(dz, H, .3 * sg, .012, .04, .5, 0xd94a3a);
  g.box(0, H + .04, .48 * sg, .1, .05, .08, 0xeeeeee);
  for (const du of [-.05, .05]) g.box(du, H, .12 * sg, .014, .2 * VX / 1.8, .014, C);
  g.box(0, H + .2 * VX / 1.8, .12 * sg, .12, .015, .03, C);
  return g.done();
}

function buildPort() {
  const rnd = seeded(77);
  for (const t of TERMS) {
    const bl = (t.u1 - t.u0) / t.berths.length;
    t.berthList = t.berths.map((code, b) => {
      const B = { t, code, i: BERTHS.length, u: t.u0 + bl * (b + .5), len: bl, visits: [], name: `${t.k} ${code}선석` };
      BERTHS.push(B); return B;
    });
    t.qcList = t.qcs.map((id, q) => {
      const Q = { t, id, q, i: QCS.length, H: .48 * VX, home: t.u0 + .5 + (t.u1 - t.u0 - 1) * q / (t.qcs.length - 1) };
      Q.cu = Q.home; QCS.push(Q); return Q;
    });
    // 야드 블록 (안벽과 직각인 자동화 블록으로 단순화)
    const ROWS = 7, span = ROWS * CW + .03, pitch = span + .12;
    const v0 = 1.05, v1 = t.depth - .65, nb = Math.floor((v1 - v0) / (CL + .01));
    t.blocks = [];
    for (let u = t.u0 + .25; u + span / 2 < t.u1 - .15; u += pitch) {
      const Bk = { t, u, v0, v1, nb, rows: ROWS, span, i: BLOCKS.length, fill: .45 + rnd() * .35, seed: rnd() * 100 };
      Bk.name = `${t.k} ${String.fromCharCode(65 + (t.blocks.length % 26))}블록`;
      BLOCKS.push(Bk); t.blocks.push(Bk);
    }
    for (let u = t.u0 + .5; u < t.u1; u += 1.6) for (const v of [.9, t.depth * .55, t.depth - .4]) {
      const [x, z] = t.W(u, v); K.box(x, GY, z, .014, .55 * VX / 1.8, .014, 0x8d9299);
      K.box(x, GY + .55 * VX / 1.8, z, .08, .02, .05, 0xffe7a8, t.yaw, 'glow');
    }
    const [gx, gz] = t.W((t.u0 + t.u1) / 2, t.depth - .2);
    K.box(gx, GY, gz, .9, .1, .12, 0xe0e3e6, t.yaw);
    for (let i = 0; i < 6; i++) { const [x, z] = t.W((t.u0 + t.u1) / 2 - .4 + i * .16, t.depth - .2); K.box(x, GY + .1, z, .05, .012, .14, 0x8fc3ff, t.yaw); }
    const [ox, oz] = t.W(t.u0 + .35, t.depth - .25);
    K.box(ox, GY, oz, .35, .16 * VX, .2, 0xdfe6ec, t.yaw); K.box(ox, GY + .16 * VX, oz, .36, .01, .21, 0x7f8c99, t.yaw);
    { const [x, z] = t.W(t.u1 - .5, t.depth - .25); K.box(x, GY, z, .5, .07, .25, 0xb7c3cc, t.yaw); }
  }
  assignReal();
  const stackList = [];
  for (const Bk of BLOCKS) {
    const t = Bk.t, r = seeded(Bk.i * 31 + 7);
    Bk.slots = [];
    for (let b = 0; b < Bk.nb; b++) for (let w = 0; w < Bk.rows; w++) {
      const v = Bk.v0 + (b + .5) * (CL + .01), du = (w - (Bk.rows - 1) / 2) * CW;
      const edge = Math.min(b, Bk.nb - 1 - b) < 2 ? .5 : 1;
      const h = r() < Bk.fill * edge ? 1 + Math.floor(r() * 5) : 0;
      if (h) stackList.push({ t, u: Bk.u + du, v, h });
      Bk.slots.push({ b, w, u: Bk.u + du, v, h });
    }
  }
  stacks = inst(boxGeo, CONT, stackList.length);
  stackList.forEach((s, i) => { const [x, z] = s.t.W(s.u, s.v); setM(stacks, i, x, GY, z, s.t.yaw + Math.PI / 2, CL, s.h * TH, CW * .97); });
  stacks.instanceMatrix.needsUpdate = true;
  qcBody = inst(qcBodyGeo(TERMS[0].sg), LAMB, QCS.length);
  qcBoom = inst(boomGeo(), LAMB, QCS.length);
  qcTrolley = inst(qcMoveGeo(), LAMB, QCS.length);
  qcTrolley.sp = inst(spreaderGeo(), LAMB, QCS.length);
  const cab = new T.BoxGeometry(1, 1, 1); cab.translate(0, -.5, 0);
  qcTrolley.cab = inst(cab, new T.MeshLambertMaterial({ color: 0x222831 }), QCS.length * 2, false);
  qcTrolley.lamp = inst(towerGlow(), K.mats.glow, QCS.length, false);
  qcCont = inst(boxGeo, CONT, QCS.length);
  for (const Q of QCS) for (let j = 0; j < NY; j++) YTS.push({ Q, j, i: YTS.length });
  ytBody = inst(ytGeo(), LAMB, YTS.length);
  ytCont = inst(boxGeo, CONT, YTS.length);
  armg = inst(armgGeo(BLOCKS[0].span), LAMB, BLOCKS.length * 2);
  let maxBays = 0;
  SHIPS.forEach((s, k) => { s.k = k; s.bays = Math.floor((s.L * .82 - .5) / (CL + .006)); maxBays = Math.max(maxBays, s.bays); hulls.push(inst(hullGeo(s), LAMB, BERTHS.length * 2)); });
  cargo = inst(boxGeo, CONT, BERTHS.length * 2 * maxBays);
  cargo.maxBays = maxBays;
  shipLights = inst(towerGlow(), K.mats.glow, BERTHS.length * 4, false);
  for (const t of TERMS) for (let k = 0; k < 10; k++) XTS.push({ t, k, i: XTS.length, seed: rnd() });
  xtBody = inst(xtGeo(), LAMB, XTS.length + 2);
  xtCont = inst(boxGeo, CONT, XTS.length + 2);
  const tm = new T.MeshBasicMaterial({ color: 0xffd34d });
  trkCont = new T.Mesh(boxGeo, tm); trkCont.scale.set(CL, TH, CW); K.scene.add(trkCont);
  prepTracks();
}

// ---------- 실제 선석 배정·본선 작업 → 일정 ----------
// t=0~24 가 자료 날짜 하루.
const NAMES = {};
for (const v of REAL.visits) if (v.name) NAMES[v.code] = v.name;
for (const w of REAL.qcw) NAMES[w.code] = NAMES[w.code] || w.name;
const shipName = v => v.name || NAMES[v.code] || `${v.code} (이름 미확정)`;
function assignReal() {
  for (const r of REAL.visits) {
    const t = TERMS.find(t => t.code === r.term), B = t && t.berthList.find(b => b.code === r.berth);
    if (!B) continue;
    const recs = REAL.qcw.filter(w => w.term === r.term && w.code === r.code && w.call === r.call);
    const box = REAL.box[`${r.term}:${r.code}:${r.call}`];
    const work = Math.max(recs.reduce((s, w) => s + Math.max(w.dis + w.lod, w.disP + w.lodP), 0), box ? box.n : 0);
    let h = 0; for (const ch of r.code) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const v = { ...r, B, s: work >= 700 ? 0 : work >= 300 ? 1 : 2, dir: h & 1 ? 1 : -1, id: B.visits.length, recs, box, work, nm: shipName(r) };
    v.disT = recs.reduce((s, w) => s + (w.open ? w.disP : w.dis), 0); v.lodT = recs.reduce((s, w) => s + (w.open ? w.lodP : w.lod), 0);
    B.visits.push(v); r.vo = v;
  }
  // 크레인별 작업 기록
  for (const Q of QCS) {
    Q.recs = REAL.qcw.filter(w => w.term === Q.t.code && w.qc === Q.id).map(w => {
      const v = BERTHS.filter(B => B.t === Q.t).flatMap(B => B.visits).find(v => v.code === w.code && v.call === w.call);
      const M = w.open ? w.disP + w.lodP : w.dis + w.lod, nd = w.open ? w.disP : w.dis;
      const per = Math.min(1 / 12, Math.max(1 / 40, (w.t1 - w.t0) / Math.max(1, M)));
      return { ...w, v, M, nd, per };
    }).filter(r => r.v).sort((a, b) => a.t0 - b.t0);
  }
  // 같은 배를 맡은 크레인들의 줄 세우기(번호 순)
  for (const B of BERTHS) for (const v of B.visits) {
    const qs = QCS.filter(Q => Q.recs.some(r => r.v === v)).sort((a, b) => a.q - b.q);
    v.qcIds = qs.map(Q => Q.id); qs.forEach((Q, k) => { (Q.slot || (Q.slot = new Map())).set(v, [k, qs.length]); });
  }
}
const visitsAt = (B, t) => B.visits.filter(v => t >= v.arr - .9 && t <= v.dep + .9);
const ENTRY = [P(126.600, 37.3245), P(126.612, 37.3315), P(126.621, 37.3365)];
function berthPose(B, v) {
  const s = SHIPS[v.s], t = B.t;
  const [x, z] = t.W(B.u, -(s.B / 2 + .045));
  return { x, z, yaw: t.yaw + (v.dir > 0 ? 0 : Math.PI) };
}
const curves = new Map();
function pathFor(B, v) {
  const key = B.i * 100 + v.id; if (curves.has(key)) return curves.get(key);
  const t = B.t, bp = berthPose(B, v), s = SHIPS[v.s];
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
function shipLocal(B, v, pose, bay, tier) {
  const s = SHIPS[v.s];
  const lx = -s.L / 2 + .62 + bay * (CL + .006) + CL / 2;
  const cs = Math.cos(pose.yaw), sn = Math.sin(pose.yaw);
  return [pose.x + cs * lx, DECK + tier * TH, pose.z - sn * lx];
}
// 크레인이 그 시각에 맡은 기록 (실제 작업 시작·끝)
const recAt = (Q, t) => Q.recs.find(r => t >= r.t0 && t <= r.t1 && t >= r.v.arr && t <= r.v.dep);
// 배 위 크레인 자리: 같은 배를 맡은 크레인을 번호 순으로 배 길이에 고르게
function workU(Q, r) {
  const v = r.v, s = SHIPS[v.s], [k, n] = Q.slot.get(v);
  return v.B.u + (n > 1 ? (k / (n - 1) - .5) * s.L * .62 : 0) * 1;
}
// 크레인 위치: 작업 중이면 그 배, 다음 작업 40분 전부터 옮겨 가고, 그 밖에는 마지막 자리에 선다
function qcU(Q, t) {
  const r = recAt(Q, t); if (r) return workU(Q, r);
  const prev = [...Q.recs].reverse().find(r => r.t1 < t), next = Q.recs.find(r => r.t0 > t);
  const from = prev ? workU(Q, prev) : Q.home;
  if (next && next.t0 - t < .67) return K.lerp(from, workU(Q, next), K.smooth(0, 1, 1 - (next.t0 - t) / .67));
  return from;
}
// 한 사이클 동작: 처음 nd번은 양하, 나머지는 적하. 사이클 길이 = 작업 시간 ÷ 실제 처리 밴 수
function qcState(Q, t) {
  const H = GY + Q.H, r = recAt(Q, t);
  if (!r) return { idle: true, tv: .3, sy: H - .05, has: false, boom: 1.25 };
  const n = (t - r.t0) / r.per, c = Math.floor(n), ph = n - c;
  if (c >= r.M) return { idle: true, tv: .3, sy: H - .05, has: false, boom: 0, done: true, r };
  const load = c >= r.nd, p = load ? 1 - ph : ph, s = SHIPS[r.v.s];
  const shipV = -(s.B / 2 + .045) + (((c * 7 + Q.q * 3) % s.rows) - s.rows / 2 + .5) * CW;
  const shipY = DECK + (s.tiers - (c % 3)) * TH, ytY = GY + .03 + TH, top = H - .06;
  const L = K.lerp, sm = K.smooth;
  let tv, sy, has;
  if (p < .12) { tv = shipV; sy = L(top, shipY, sm(0, .12, p)); has = false; }
  else if (p < .25) { tv = shipV; sy = L(shipY, top, sm(.12, .25, p)); has = true; }
  else if (p < .5) { tv = L(shipV, .2, sm(.25, .5, p)); sy = top; has = true; }
  else if (p < .62) { tv = .2; sy = L(top, ytY, sm(.5, .62, p)); has = true; }
  else if (p < .72) { tv = .2; sy = L(ytY, top, sm(.62, .72, p)); has = false; }
  else { tv = L(.2, shipV, sm(.72, 1, p)); sy = top; has = false; }
  return { idle: false, tv, sy, has, boom: 0, r, c, load };
}
// 지금까지 크레인들이 처리한 밴 수(실적 수를 작업 시간에 고르게 나눔)
function movesDone(t, from = 0) {
  let m = 0;
  for (const Q of QCS) for (const r of Q.recs) { const a = Math.max(r.t0, from), b = Math.min(r.t1, t); if (b > a) m += Math.min(r.M, (b - r.t0) / r.per) - Math.min(r.M, Math.max(0, (a - r.t0) / r.per)); }
  return m;
}
function shipProgress(v, t) {
  let d = 0, l = 0;
  for (const Q of QCS) for (const r of Q.recs) if (r.v === v && t > r.t0) { const c = Math.min(r.M, (Math.min(t, r.t1) - r.t0) / r.per); d += Math.min(c, r.nd); l += Math.max(0, c - r.nd); }
  return { fd: v.disT ? Math.min(1, d / v.disT) : 0, fl: v.lodT ? Math.min(1, l / v.lodT) : 0, d, l };
}
// 야드트랙터: 크레인 아래 → 가까운 블록 → 다시 크레인
function mkPath(t, arr) { const pts = arr.map(([u, v]) => t.W(u, v)); const seg = []; let L = 0; for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push({ a: pts[i], b: pts[i + 1], l, s: L }); L += l; } return { seg, L }; }
function blockNear(t, u, j) {
  let bi = 0, best = 1e9; t.blocks.forEach((b, k) => { const d = Math.abs(b.u - u); if (d < best) { best = d; bi = k; } });
  return t.blocks[Math.min(t.blocks.length - 1, Math.max(0, bi + j - 1))];
}
function ytPath(Y, u) {
  if (Y.path && Math.abs(Y.pu - u) < .01) return Y.path;
  const t = Y.Q.t, Bk = blockNear(t, u, Y.j);
  Y.block = Bk; Y.pu = u;
  Y.path = {
    go: mkPath(t, [[u, .2], [u + .1, .55], [Bk.u - .1, .55], [Bk.u - .05, .95], [Bk.u, Bk.v0 - .08]]),
    back: mkPath(t, [[Bk.u, Bk.v0 - .08], [Bk.u + .08, .9], [Bk.u + .12, .75], [u - .12, .75], [u - .1, .3], [u, .2]]),
  };
  return Y.path;
}
function along(p, f) {
  const d = f * p.L; let s = p.seg[p.seg.length - 1];
  for (const g of p.seg) if (d <= g.s + g.l) { s = g; break; }
  const k = s.l ? (d - s.s) / s.l : 0;
  return { x: s.a[0] + (s.b[0] - s.a[0]) * k, z: s.a[1] + (s.b[1] - s.a[1]) * k, yaw: Math.atan2(-(s.b[1] - s.a[1]), s.b[0] - s.a[0]) };
}
function ytState(Y, t, u) {
  const Q = Y.Q, r = recAt(Q, t), p = ytPath(Y, u);
  if (!r || (t - r.t0) / r.per >= r.M) { const [x, z] = Q.t.W(u - .06 + Y.j * .06, .62); return { x, z, yaw: Q.t.yaw + Math.PI / 2, has: false, idle: true }; }
  const n = (t - r.t0) / r.per - .56 - Y.j, loop = n / NY, k = Math.floor(loop), f = loop - k;
  const load = k * NY + Y.j >= r.nd;
  let pos;
  if (f < .05) pos = along(p.go, 0);
  else if (f < .45) pos = along(p.go, K.smooth(.05, .45, f));
  else if (f < .6) pos = along(p.go, 1);
  else if (f < .97) pos = along(p.back, K.smooth(.6, .97, f));
  else pos = along(p.back, 1);
  return { ...pos, has: load ? (f >= .55) : (f > .02 && f < .52) };
}
// 게이트 트럭: 그 시간대 반출입 예정 건수(실제)만큼 트럭 수를 늘린다
function gateCount(t, code) {
  const g = REAL.gate[code]; if (!g) return null;
  const h = Math.floor(t) - REAL.gate0; if (h < 0 || h >= 24) return null;
  return { in: g[h * 2], out: g[h * 2 + 1], h: Math.floor(t) };
}
function xtState(X, t) {
  const tt = X.t, Bk = tt.blocks[(X.k * 5 + 3) % tt.blocks.length];
  const gc = gateCount(t, tt.code), n = gc ? Math.max(1, Math.min(10, Math.round((gc.in + gc.out) / 30))) : 3;
  const per = .45 + X.seed * .3, f = ((t / per + X.seed * 7) % 1 + 1) % 1;
  const g = [tt.W((tt.u0 + tt.u1) / 2 + (X.k - 5) * .08, tt.depth + .25), tt.W((tt.u0 + tt.u1) / 2 + (X.k - 5) * .08, tt.depth - .2), tt.W(Bk.u, tt.depth - .45), tt.W(Bk.u, Bk.v1 + .1)];
  const path = X.path || (X.path = (() => { const seg = []; let L = 0; const arr = [...g, ...g.slice(0, -1).reverse()]; for (let i = 0; i < arr.length - 1; i++) { const l = Math.hypot(arr[i + 1][0] - arr[i][0], arr[i + 1][1] - arr[i][1]); seg.push({ a: arr[i], b: arr[i + 1], l, s: L }); L += l; } return { seg, L }; })());
  return { ...along(path, f), has: f < .48 ? X.k % 2 === 0 : X.k % 2 === 1, vis: X.k < n && f > .03 && f < .97 };
}

// ---------- 컨테이너 추적 (번호·배·크레인·작업 시간대·반출입 예정 시각은 실제) ----------
const TRACKS = [];
const KIND = { '20': '20ft', '40': '40ft', '4H': '40ft 하이큐브', '45': '45ft' };
const TY = { GP: '일반', GE: '일반', RF: '냉동', RE: '냉동', TK: '탱크', FR: '플랫랙', OT: '오픈탑' };
function mkTrack(c) {
  const t = TERMS.find(t => t.code === c.term), Q = t && t.qcList.find(Q => Q.id === c.qc);
  const v = c.vo || (t && t.berthList.flatMap(B => B.visits).find(v => v.code === c.code && v.call === c.call));
  if (!Q || !v) return null;
  let h = 0; for (const ch of c.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const r = Q.recs.find(r => r.v === v) || { per: 1 / 25 };
  const tr = { ...c, t, Q, v, B: v.B, Y: YTS[Q.i * NY], kind: `${KIND[c.sz] || c.sz} ${TY[c.ty] || c.ty}`, per: r.per };
  const w1 = Math.max(c.w0 + .1, Math.min(c.w1 ?? v.dep, v.dep - .4)), gate = c.gate ?? null;
  if (!c.exp) { tr.tPick = c.w0 + (.1 + .6 * (h % 1000) / 1000) * Math.max(.05, Math.min(w1, gate === null ? w1 : gate - .6) - c.w0); tr.tYard = tr.tPick + .3; }
  else { const lo = Math.max(c.w0, v.arr), hi = Math.max(lo + .3, Math.min(w1, 23.5)); tr.tPick = lo + (.1 + .8 * (h % 1000) / 1000) * (hi - lo); tr.tYard = tr.tPick - .3; }
  tr.tDrop = tr.tPick + r.per;
  const Bk = blockNear(t, (Q.home + v.B.u) / 2, h % 3), sl = Bk.slots.filter(s => s.h > 0 && s.b > Bk.nb * .2);
  tr.slot = { Bk, s: sl[h % sl.length] };
  return tr;
}
function prepTracks() { for (const c of REAL.tracks) { const tr = mkTrack(c); if (tr) TRACKS.push(tr); } }
// 받은 컨테이너 전부 (REAL.cn 한 행 -> 추적 입력)
const DIRN = { i: '수입(양하)', e: '수출(선적)', u: '양하·적하 구분 자료 없음' };
function cnInfo(row) {
  const [id, vi, qc, w0, w1, sz, ty, op, dir, gate, pod] = row;
  const r = vi >= 0 ? REAL.visits[vi] : null, sh = vi < 0 ? REAL.ships[-1 - vi] : null;
  const term = r ? r.term : sh[0], code = r ? r.code : sh[1], call = r ? r.call : sh[2];
  const name = r ? (r.vo ? r.vo.nm : shipName(r)) : (sh[3] || sh[1]);
  return { id, vo: r && r.vo, term, code, call, qc, w0, w1, sz, ty, op, dir, exp: dir === 'e', gate, pod, name };
}
const hm0 = h => { let m = Math.round(h * 60); m = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const hm = h => { const n = Math.floor(h / 24), d = new Date(DAY0 + n * 864e5 + 9 * 3600e3); return (n === 0 ? '' : Math.abs(n) === 1 ? `${d.getUTCDate()}일 ` : `${d.getUTCMonth() + 1}/${d.getUTCDate()} `) + hm0(h); };
function trackPos(tr, t) {
  const { B, v, Q, t: t0 } = tr, s = SHIPS[v.s];
  const slotPos = () => { const [x, z] = t0.W(tr.slot.s.u, tr.slot.s.v); return [x, GY + (tr.slot.s.h + .02) * TH, z]; };
  const gatePos = f => { const a = t0.W(tr.slot.Bk.u, tr.slot.Bk.v1 + .1), g = t0.W((t0.u0 + t0.u1) / 2, t0.depth + .35); return [K.lerp(a[0], g[0], f), GY + .02, K.lerp(a[1], g[1], f)]; };
  const u = Q.cu, bay = Math.max(0, Math.min(s.bays - 1, Math.round((u - B.u + s.L / 2 - .62) / (CL + .006))));
  const onShip = () => shipLocal(B, v, shipPose(B, v, t), bay, s.tiers + .1);
  const crane = f => { const sv = -(s.B / 2 + .045), H = GY + Q.H - .06; const tv = K.lerp(sv, .2, K.smooth(.2, .55, f)); const y = f < .2 ? K.lerp(DECK + s.tiers * TH, H, f / .2) : f < .55 ? H : K.lerp(H, GY + TH, (f - .55) / .45); const [x, z] = t0.W(u, tv); return [x, y - TH, z]; };
  const yt = f => { const p = ytPath(tr.Y, u); const a = along(p.go, f); return [a.x, GY + .03, a.z]; };
  const G = tr.gate ?? (tr.exp ? -Infinity : Infinity), noG = tr.gate == null;
  const steps = tr.exp
    ? [['반입 예정 시각 (게이트)', tr.gate, 'r'], ['야드 장치', noG ? null : tr.gate + .25, 's'], ['야드트랙터로 안벽 이동', tr.tYard, 's'], [`${Q.id} 선적`, tr.tPick, 'p'], [`${v.nm} 출항`, v.dep, 'r']]
    : [[`${v.nm} 접안`, v.arr, 'r'], [`${Q.id} 양하`, tr.tPick, 'p'], ['야드트랙터로 이동', tr.tDrop, 's'], ['야드 장치', tr.tYard, 's'], [noG ? '반출 예정 자료 없음' : '반출 예정 시각 (게이트)', tr.gate, 'r']];
  let p = null, st, k;
  if (!tr.exp) {
    if (t < v.arr - .9) { st = '바다 위 · 입항 전'; k = 0; }
    else if (t < tr.tPick) { p = onShip(); st = t < v.arr ? '입항 중 · 배에 실려 있음' : '선상 · 양하 대기'; k = 0; }
    else if (t < tr.tDrop) { p = crane((t - tr.tPick) / (tr.tDrop - tr.tPick)); st = `${Q.id}가 내리는 중`; k = 1; }
    else if (t < tr.tYard) { p = yt((t - tr.tDrop) / (tr.tYard - tr.tDrop)); st = '야드트랙터로 이동 중'; k = 2; }
    else if (t < G) { p = slotPos(); st = `야드 장치 중 · ${tr.slot.Bk.name}`; k = 3; }
    else if (t < G + .25) { p = gatePos((t - G) / .25); st = '외부 트럭으로 반출 중'; k = 4; }
    else { st = '반출 · 터미널 밖'; k = 5; }
  } else {
    if (t < G) { st = '반입 전 · 내륙'; k = 0; }
    else if (t < G + .25) { p = gatePos(1 - (t - G) / .25); st = '외부 트럭으로 반입 중'; k = 0; }
    else if (t < tr.tYard) { p = slotPos(); st = `야드 장치 중 · 선적 대기 · ${tr.slot.Bk.name}`; k = 1; }
    else if (t < tr.tPick) { p = yt(1 - (t - tr.tYard) / (tr.tPick - tr.tYard)); st = '야드트랙터로 안벽 이동 중'; k = 2; }
    else if (t < tr.tDrop) { p = crane(1 - (t - tr.tPick) / (tr.tDrop - tr.tPick)); st = `${Q.id}가 싣는 중`; k = 3; }
    else if (t <= v.dep + .9) { p = onShip(); st = t <= v.dep ? '선적 완료 · 출항 대기' : '출항 중'; k = 4; }
    else { st = `항해 중${tr.pod ? ` · ${tr.pod}로` : ''}`; k = 5; }
  }
  return { p, st, k, steps };
}

// ---------- 그리기 갱신 ----------
let trkSel = 0, cur = null, curInfo = null, follow = false, labels = true;
const pins = [];
let trkPin, beacon;
function addPins() {
  for (const t of TERMS) {
    const [x, z] = t.W((t.u0 + t.u1) / 2, t.depth * .6);
    const el = document.createElement('div'); el.className = 'pin';
    el.innerHTML = `<b>${t.k}</b>${t.name}`;
    document.body.appendChild(el); pins.push({ el, v: new T.Vector3(x, .5, z) });
  }
  for (const B of BERTHS) { B.pins = [0, 1].map(() => { const el = document.createElement('div'); el.className = 'pin ship'; document.body.appendChild(el); return el; }); B.pv = new T.Vector3(); }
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
  const cnt = SHIPS.map(() => 0);
  let docked = 0, working = 0;
  for (const B of BERTHS) {
    const vs = visitsAt(B, t);
    for (let slot = 0; slot < 2; slot++) {
      const v = vs[slot], base = (B.i * 2 + slot) * cargo.maxBays;
      if (!v) { for (let k = 0; k < cargo.maxBays; k++) cargo.setMatrixAt(base + k, ZERO); for (const j of [0, 1]) shipLights.setMatrixAt((B.i * 2 + slot) * 2 + j, ZERO); B.pins[slot].style.display = 'none'; continue; }
      const s = SHIPS[v.s], pose = shipPose(B, v, t);
      if (pose.state === 'docked') docked++;
      setM(hulls[v.s], cnt[v.s]++, pose.x, 0, pose.z, pose.yaw);
      const pr = shipProgress(v, t), r = seeded(B.i * 97 + v.id * 13);
      const hx = s.L / 2 - s.L * s.house;
      for (let k = 0; k < cargo.maxBays; k++) {
        const idx = base + k, lxk = -s.L / 2 + .62 + k * (CL + .006) + CL / 2;
        if (k >= s.bays || Math.abs(lxk - hx) < .1) { cargo.setMatrixAt(idx, ZERO); r(); continue; }
        const h0 = Math.max(1, s.tiers - Math.floor(r() * 3));
        let h = pose.state === 'arriving' ? h0 : Math.max(1, Math.round(h0 * (1 - pr.fd)));
        if (pr.fl > 0) h = Math.max(h, Math.round(s.tiers * pr.fl * (.8 + .4 * ((k * 7) % 5) / 5)));
        const [x, y, z] = shipLocal(B, v, pose, k, 0);
        setM(cargo, idx, x, y, z, pose.yaw, CL, Math.max(1, Math.min(s.tiers, h)) * TH, s.rows * CW);
      }
      const cs = Math.cos(pose.yaw), sn = Math.sin(pose.yaw), li = (B.i * 2 + slot) * 2;
      setM(shipLights, li, pose.x + cs * hx, DECK + .46 * VX / 1.8, pose.z - sn * hx, 0);
      setM(shipLights, li + 1, pose.x + cs * (s.L / 2 - .05), DECK + .02, pose.z - sn * (s.L / 2 - .05), 0);
      const el = B.pins[slot];
      if (el.v !== v) { el.v = v; el.innerHTML = `${v.nm}<br><small>${B.name}${v.atb ? '' : ' · 예정'}</small>`; }
      place(el, B.pv.set(pose.x, .55, pose.z), labels && K.camera.position.distanceTo(B.pv) < 22);
    }
  }
  hulls.forEach((h, k) => { h.count = cnt[k]; h.instanceMatrix.needsUpdate = true; });
  cargo.instanceMatrix.needsUpdate = true; shipLights.instanceMatrix.needsUpdate = true;
  // 크레인끼리 겹치지 않게: 위치 순으로 줄 세워 28 m 이상 띄운다 (쉬는 크레인이 비켜 선다)
  for (const tt of TERMS) {
    const qs = tt.qcList.map(Q => { Q.cu = qcU(Q, t); Q.busy = !!recAt(Q, t); return Q; }).sort((a, b) => a.cu - b.cu || a.q - b.q), G = .28;
    for (let i = 1; i < qs.length; i++) if (qs[i].cu < qs[i - 1].cu + G) { if (qs[i - 1].busy && !qs[i].busy || !qs[i - 1].busy === !qs[i].busy) qs[i].cu = qs[i - 1].cu + G; else { qs[i - 1].cu = qs[i].cu - G; for (let j = i - 1; j > 0; j--) if (qs[j].cu < qs[j - 1].cu + G) qs[j - 1].cu = qs[j].cu - G; } }
    const hi = tt.u1 - .2, lo = tt.u0 + .2;
    for (let i = qs.length - 1; i >= 0; i--) qs[i].cu = Math.min(qs[i].cu, i === qs.length - 1 ? hi : qs[i + 1].cu - G);
    for (let i = 0; i < qs.length; i++) qs[i].cu = Math.max(qs[i].cu, i ? qs[i - 1].cu + G : lo);
  }
  for (const Q of QCS) {
    const s = qcState(Q, t), t0 = Q.t, H = GY + Q.H, u = Q.cu;
    if (!s.idle) working++;
    const [bx, bz] = t0.W(u, 0);
    setM(qcBody, Q.i, bx, GY, bz, t0.yaw);
    const [hx, hz] = t0.W(u, .05);
    const yawSea = Math.atan2(t0.n[1], -t0.n[0]);
    setM(qcBoom, Q.i, hx, H + .04, hz, yawSea, 1, 1, 1, s.boom);
    const [tx, tz] = t0.W(u, s.tv);
    const ty = s.idle ? H + .02 : H - .01;
    setM(qcTrolley, Q.i, tx, ty, tz, t0.yaw);
    setM(qcTrolley.sp, Q.i, tx, s.sy, tz, t0.yaw + Math.PI / 2);
    const [lx, lz] = t0.W(u, .12);
    if (s.idle) qcTrolley.lamp.setMatrixAt(Q.i, ZERO); else setM(qcTrolley.lamp, Q.i, lx, H + .2 * VX / 1.8 + .016, lz, t0.yaw);
    const cabL = Math.max(.001, ty - s.sy - .01);
    for (const k of [0, 1]) { const [cx, cz] = t0.W(u + (k ? .015 : -.015), s.tv); setM(qcTrolley.cab, Q.i * 2 + k, cx, ty, cz, 0, .003, cabL, .003); }
    if (s.has) setM(qcCont, Q.i, tx, s.sy - TH, tz, t0.yaw + Math.PI / 2, CL, TH, CW); else qcCont.setMatrixAt(Q.i, ZERO);
  }
  [qcBody, qcBoom, qcTrolley, qcTrolley.sp, qcTrolley.cab, qcTrolley.lamp, qcCont].forEach(m => m.instanceMatrix.needsUpdate = true);
  for (const Y of YTS) {
    const s = ytState(Y, t, Y.Q.cu);
    setM(ytBody, Y.i, s.x, GY + .006, s.z, s.yaw);
    if (s.has) setM(ytCont, Y.i, s.x - Math.cos(s.yaw) * .025, GY + .028, s.z + Math.sin(s.yaw) * .025, s.yaw, CL, TH, CW); else ytCont.setMatrixAt(Y.i, ZERO);
  }
  ytBody.instanceMatrix.needsUpdate = ytCont.instanceMatrix.needsUpdate = true;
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
  XTS.forEach((X, xi) => {
    const s = xtState(X, t);
    if (!s.vis) { xtBody.setMatrixAt(xi, ZERO); xtCont.setMatrixAt(xi, ZERO); return; }
    setM(xtBody, xi, s.x, GY + .006, s.z, s.yaw);
    if (s.has) setM(xtCont, xi, s.x - Math.cos(s.yaw) * .03, GY + .019, s.z + Math.sin(s.yaw) * .03, s.yaw, CL, TH, CW); else xtCont.setMatrixAt(xi, ZERO);
  });
  const tr = cur, tp = tr && trackPos(tr, t);
  xtBody.setMatrixAt(XTS.length, ZERO);
  if (tp && tp.p && ((!tr.exp && tp.k === 4) || (tr.exp && tp.k === 0))) {
    const a = tr.t.W(tr.slot.Bk.u, tr.slot.Bk.v1 + .1), g = tr.t.W((tr.t.u0 + tr.t.u1) / 2, tr.t.depth + .35);
    const yaw = Math.atan2(-(g[1] - a[1]), g[0] - a[0]) + (tr.exp ? Math.PI : 0);
    setM(xtBody, XTS.length, tp.p[0] + Math.cos(yaw) * .03, GY + .006, tp.p[2] - Math.sin(yaw) * .03, yaw);
  }
  xtBody.instanceMatrix.needsUpdate = xtCont.instanceMatrix.needsUpdate = true;
  if (tp && tp.p) {
    trkCont.visible = beacon.visible = beacon.ring.visible = true;
    const yaw = tr.t.yaw + Math.PI / 2;
    trkCont.position.set(tp.p[0], tp.p[1], tp.p[2]); trkCont.rotation.set(0, tp.k === 1 && !tr.exp || tp.k === 3 && tr.exp ? tr.t.yaw + Math.PI / 2 : yaw, 0);
    const pulse = 1 + .25 * Math.sin(K.elapsed * 5);
    beacon.position.set(tp.p[0], tp.p[1] + TH, tp.p[2]); beacon.scale.set(pulse, .6, pulse);
    beacon.ring.position.set(tp.p[0], tp.p[1] + .005, tp.p[2]); beacon.ring.scale.setScalar(pulse * 1.3);
    trkPin.textContent = tr.id;
    place(trkPin, pv.set(tp.p[0], tp.p[1] + .7, tp.p[2]).clone(), true);
    if (follow) K.controls.target.lerp(new T.Vector3(tp.p[0], tp.p[1], tp.p[2]), .08);
  } else { trkCont.visible = beacon.visible = beacon.ring.visible = false; trkPin.style.display = 'none'; }
  for (const p of pins) place(p.el, p.v, labels);
  const now = Math.floor(K.elapsed * 4);
  if (now !== lastUI) {
    lastUI = now;
    $('k1').textContent = `${docked}/${BERTHS.length}`;
    $('k2').textContent = `${working}/${QCS.length}`;
    $('k3').textContent = Math.round(movesDone(t)).toLocaleString('ko-KR');
    const live = t <= FETCH_H;
    $('klive').innerHTML = live ? '' : `<span class="tag p">${hm0(FETCH_H)} 이후는 예정</span>`;
    gateUI(t);
    if (tr) $('tinfo').innerHTML = `<div class="now"><b>${tr.id}</b> · ${tp.st}</div><div style="opacity:.85">${tr.kind} · ${DIRN[tr.dir || (tr.exp ? 'e' : 'i')]}${tr.dir === 'u' ? ' (양하로 가정해 그림)' : ''} · ${tr.t.k} ${tr.B.code}선석 · ${tr.v.nm} · 운영선사 ${tr.op}${tr.exp && tr.pod ? ` · 양하항 ${tr.pod}` : ''}</div><ol>${tp.steps.map((s, i) => `<li class="${i < tp.k ? 'done' : i === tp.k ? 'cur' : ''}">${s[0]} <span style="opacity:.75">${s[1] == null ? '' : hm(s[1])}</span>${s[1] == null ? '' : `<span class="tag ${s[2] === 'r' ? 'r' : s[2] === 'p' ? 'p' : 's'}">${s[2] === 'r' ? '실제' : s[2] === 'p' ? '시간대 실제' : '모의'}</span>`}</li>`).join('')}</ol>`;
  }
}
// 게이트 반출입 예정(실제)과 혼잡도
function gateUI(t) {
  const h = Math.floor(t);
  for (const tt of TERMS) {
    const g = REAL.gate[tt.code], el = $('g-' + tt.k); if (!g || !el) continue;
    const mx = Math.max(...g.filter((_, i) => i % 2 === 0).map((x, i) => x + g[i * 2 + 1]), 1);
    let bars = '';
    for (let i = 0; i < 24; i++) { const hh = i + REAL.gate0, n = g[i * 2] + g[i * 2 + 1]; bars += `<i class="${hh === h ? 'now' : ''}" style="height:${Math.max(2, n / mx * 100)}%" title="${hm0(hh)} 반입 ${g[i * 2]} · 반출 ${g[i * 2 + 1]}"></i>`; }
    const gc = gateCount(t, tt.code), tf = (REAL.traffic[tt.code] || {})[h];
    el.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:12.5px"><b>${tt.k}</b><span>${gc ? `${hm0(h)}대 반입 ${gc.in} · 반출 ${gc.out}건 예정` : '이 시각 예정 자료 없음'}</span></div><div class="bars" aria-hidden="true">${bars}</div>` +
      `<div style="font-size:12px;opacity:.85">${tf ? `트럭 반입 회전 ${tf.in}분 · 반출 회전 ${tf.out}분 · 시간당 야드 반입 ${tf.yi}·반출 ${tf.yo}대${tf.wait ? ` · 대기 ${tf.wait}대` : ''}` : `혼잡도 자료 없음 (0~${Math.floor(FETCH_H)}시만 받음)`}</div>`;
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

function buildPanel() {
  const d = document.createElement('aside'); d.id = 'panel'; d.setAttribute('aria-label', '디지털 트윈 정보');
  d.innerHTML = `<h2>인천신항 실데이터 트윈</h2>
  <div class="kpi"><div><b id="k1">-</b><span>접안 선박<span class="tag r">실제</span></span></div><div><b id="k2">-</b><span>작업 중 안벽크레인<span class="tag r">실제</span></span></div><div><b id="k3">-</b><span>오늘 처리 밴<span class="tag p">실적 나눔</span></span></div></div>
  <div style="font-size:12px;opacity:.85">${DAYTXT} 하루. 자료는 ${hm0(FETCH_H)}에 받았습니다. ${SAME_DAY ? '지금 시각으로 시작합니다.' : '지금과 같은 시각으로 시작합니다(자료는 그날 것).'} <button id="nowBtn">지금</button> <span id="klive"></span></div>
  <h3>컨테이너 추적<span class="tag r">번호 실제</span></h3>
  <div id="trk" role="group" aria-label="추천 컨테이너"></div>
  <div class="qrow"><input id="q" type="search" placeholder="번호 검색 (예: ${REAL.cn[0] ? REAL.cn[0][0].slice(0, 4) : 'ABCD'})" aria-label="컨테이너 번호 검색" autocomplete="off" spellcheck="false">
  <select id="qf" aria-label="목록 거르기"><option value="">전체</option><option value="now">지금 전후 작업</option><option value="i">수입</option><option value="e">수출</option><option value="u">구분 없음</option><option value="x">장면 밖 배</option></select></div>
  <div id="qn" style="font-size:12px;opacity:.8"></div><div id="qr" role="listbox" aria-label="컨테이너 목록"></div>
  <div id="tinfo" aria-live="off"></div>
  <button id="follow" aria-pressed="false">카메라 따라가기</button>
  <h3>게이트 반출입 예정<span class="tag r">실제</span></h3>
  <div id="g-SNCT"></div><div id="g-HJIT" style="margin-top:6px"></div>
  <details><summary>오늘 선석 배정과 크레인 작업</summary><div id="sched"></div></details>
  <details><summary>무엇이 실제이고 무엇이 모의인가</summary>
  <p><span class="tag r">실제</span> 해안선과 안벽선, 숲, 도로, 터미널 밖 건물, 인천대교(Overture Maps · © OpenStreetMap 기여자, ODbL).</p>
  <p><span class="tag r">실제</span> 선석 배정과 접안·출항 시각, 안벽크레인 번호와 크레인별 작업 시작·끝 시각, 양하·적하 실적 밴 수: ${REAL.src.api1}. 컨테이너 번호·규격·작업 크레인, 반출입 예정 시각, 시간대별 반출입 예정 건수와 트럭 회전 시간: ${REAL.src.api2}. ${hm0(FETCH_H)} 이후는 신고된 예정과 계획 밴 수입니다. 컨테이너 ${REAL.cn.length.toLocaleString('ko-KR')}개는 양적하 자료에 있는 전부이고, 수입·수출 구분은 반출입 예정에 같은 번호가 있을 때만 압니다. 인증키는 페이지에 들어 있지 않습니다.</p>
  <p><span class="tag p">시간대 실제</span> 크레인이 그 컨테이너를 다룬 시간대는 실제이고, 그 안에서 몇 시 몇 분에 다뤘는지는 모의입니다. 처리 밴 수 누계도 실적을 작업 시간에 고르게 나눈 값입니다.</p>
  <p><span class="tag s">모의</span> 배 모양(작업량으로 3종 가운데 고름), 접안 방향, 크레인 한 사이클씩의 동작, 야드트랙터·트럭 동작, 야드 적재량과 장치 위치. 공개 API에는 야드 좌표와 실시간 위치(AIS)가 없습니다.</p>
  <table><tr><th>터미널</th><th>선석</th><th>크레인</th><th>근거</th></tr>${TERMS.map(t => `<tr><td>${t.k}</td><td>${t.berths.join('·')}</td><td>${t.qcs.length}기</td><td>${t.src}</td></tr>`).join('')}</table>
  <p style="font-size:12px;opacity:.8">두 터미널의 동서 배치와 선석 순서는 추정입니다. 야드는 모두 안벽과 직각인 자동화 블록으로 단순화했습니다. 높이는 1.8배 과장.</p>
  </details>`;
  if (innerWidth < 640) d.hidden = true;
  document.body.appendChild(d);
  const fm = h => hm(h).replace('17일 ', '전날 ').replace('19일 ', '다음날 ');
  const rows = [];
  for (const B of BERTHS) for (const v of B.visits) if (v.dep > 0 && v.arr < 24) rows.push(`<tr><td>${B.name}</td><td>${v.nm}</td><td>${fm(v.arr)}${v.atb ? '' : ' 예정'}</td><td>${fm(v.dep)}</td><td>${v.qcIds.join(' ') || '-'}</td><td>${v.disT}/${v.lodT}</td></tr>`);
  $('sched').innerHTML = `<table><tr><th>선석</th><th>배</th><th>접안</th><th>출항</th><th>크레인</th><th>양하/적하</th></tr>${rows.join('')}</table><p style="font-size:12px;opacity:.8">양하/적하는 밴 수. 끝난 작업은 실적, 진행 중이거나 남은 작업은 계획 값입니다.</p>`;
  const tb = $('trk');
  TRACKS.forEach((tr, i) => { const b = document.createElement('button'); b.textContent = tr.id; b.title = `${tr.exp ? '수출' : '수입'} · ${tr.v.nm}`; b.onclick = () => pick(tr); tb.appendChild(b); });
  $('q').oninput = $('qf').onchange = listCn;
  $('nowBtn').onclick = () => K.setTime(nowH());
  listCn();
  $('follow').onclick = () => { follow = !follow; $('follow').setAttribute('aria-pressed', follow); };
  const cr = document.createElement('div'); cr.className = 'credit';
  cr.innerHTML = '선석·작업·컨테이너·반출입: 인천항만공사(공공데이터포털) · 지형·건물·길: <a href="https://overturemaps.org/">Overture Maps</a> (© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 기여자) · 장비 동작은 모의';
  document.body.appendChild(cr);
}
function syncTrk() { [...$('trk').children].forEach((b, i) => b.setAttribute('aria-pressed', TRACKS[i] === cur)); [...$('qr').children].forEach(b => b.setAttribute('aria-selected', !!cur && b.dataset.id === cur.id)); }
function pick(tr, info) {
  cur = tr; curInfo = info || null; lastUI = -1; syncTrk();
  if (!tr && info) {
    const fm = h => h == null ? '-' : hm(h);
    $('tinfo').innerHTML = `<div class="now"><b>${info.id}</b> · 장면 밖 배</div><div style="opacity:.85">${KIND[info.sz] || info.sz} ${TY[info.ty] || info.ty} · ${DIRN[info.dir]} · ${info.term === 'IT001' ? 'SNCT' : info.term === 'IT004' ? 'HJIT' : info.term} · ${info.name} · ${info.qc} · 작업 ${fm(info.w0)}~${fm(info.w1)}${info.gate != null ? ` · 게이트 ${fm(info.gate)}` : ''}</div><p style="font-size:12px;opacity:.8">이 배는 이 장면의 시간대(전날 16시~다음날 8시)에 선석에 없어서 움직임은 그리지 않습니다.</p>`;
  }
}
function pickRow(row) { const c = cnInfo(row); const tr = c.vo ? mkTrack(c) : null; pick(tr, tr ? null : c); }
const win1 = r => r[4] ?? (r[1] >= 0 ? REAL.visits[r[1]].dep : r[3] + 1);
function listCn() {
  const q = $('q').value.trim().toUpperCase().replace(/\s+/g, ''), f = $('qf').value, t = K.t;
  const hit = REAL.cn.filter(r => (!q || r[0].includes(q)) && (!f || (f === 'x' ? r[1] < 0 : f === 'now' ? r[1] >= 0 && r[3] <= t + 3 && win1(r) >= t - 1 : r[8] === f && r[1] >= 0)));
  const gp = r => r[1] < 0 ? 1e6 + Math.abs(r[3] - t) : Math.max(0, r[3] - t, t - win1(r));
  hit.sort((a, b) => gp(a) - gp(b));
  $('qn').textContent = `${hit.length.toLocaleString('ko-KR')}개${hit.length > 60 ? ' 가운데 60개' : ''} · 전체 ${REAL.cn.length.toLocaleString('ko-KR')}개`;
  const box = $('qr'); box.textContent = '';
  for (const r of hit.slice(0, 60)) {
    const c = cnInfo(r), b = document.createElement('button');
    b.dataset.id = r[0]; b.setAttribute('role', 'option');
    b.innerHTML = `<b>${r[0]}</b> <span>${{ i: '수입', e: '수출', u: '구분 없음' }[r[8]]} · ${c.name} · ${r[2]} ${hm(r[3])}</span>`;
    b.onclick = () => pickRow(r); box.appendChild(b);
  }
  syncTrk();
}
function syncSpd() { document.querySelectorAll('[data-sp]').forEach(b => b.setAttribute('aria-pressed', Math.abs(+b.dataset.sp - K.speed) < 1e-4)); }

K.updaters.push(() => update(K.t));
window.twin = { QCS, BERTHS, TRACKS, TERMS, REAL, qcState, qcU, pickRow, get cur() { return cur; } };
K.extra = () => ({ trkId: cur ? cur.id : curInfo ? curInfo.id : null, view: $('view').value, labels, speed: K.speed });
K.boot(() => {
  build();
  addPins();
  buildPanel();
  const d = window.claude?.hot?.data || {};
  // 처음 고르는 컨테이너: 지금 크레인이 다루는 것(장면 안 배), 없으면 추천 목록 첫 번째
  cur = TRACKS[0] || null;
  { const gap = r => Math.max(0, r[3] - K.t, K.t - win1(r)) + (r[8] === 'u' ? .5 : 0); let r = null; for (const x of REAL.cn) if (x[1] >= 0 && REAL.visits[x[1]].vo && (!r || gap(x) < gap(r))) r = x; if (r) { const tr = mkTrack(cnInfo(r)); if (tr) cur = tr; } }
  if (typeof d.trkId === 'string') { const r = REAL.cn.find(r => r[0] === d.trkId); const ft = TRACKS.find(x => x.id === d.trkId); if (ft) cur = ft; else if (r) pickRow(r); }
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

// 소희재 3D 테이블 스튜디오
// 미리보기: three.js WebGPURenderer(WebGPU 없으면 WebGL2로 자동 대체)
// 고품질 렌더: three-gpu-pathtracer(WebGPU 경로 추적) — 렌더 버튼을 누를 때만 불러옴
import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const MM = 0.001;
const form = document.getElementById("cfg");
const canvas = document.getElementById("view");
const stage = canvas.parentElement;
const labelsEl = stage.querySelector(".labels");
const msg = stage.querySelector(".stage-msg");

/* ---------- 데이터 ---------- */
const WOODS = {
  walnut:   { ko: "월넛", en: "Walnut", base: "#5b3a25", dark: "#2c1a10", sap: "#c9a77a", rings: 18, warp: .9, rough: .42 },
  ewalnut:  { ko: "잉글리쉬 월넛", en: "English Walnut", base: "#7a5233", dark: "#3a2312", sap: "#d3b287", rings: 14, warp: 1.4, rough: .4 },
  whiteoak: { ko: "화이트 오크", en: "White Oak", base: "#c4a274", dark: "#8c6a43", sap: "#dcc49f", rings: 26, warp: .6, rough: .5 },
  zelkova:  { ko: "느티나무", en: "Zelkova", base: "#a5683c", dark: "#62351a", sap: "#d8b48a", rings: 22, warp: 1.2, rough: .45 },
  pecan:    { ko: "피칸", en: "Pecan", base: "#ad7548", dark: "#673c22", sap: "#e0c49d", rings: 20, warp: 1.0, rough: .45 },
  raintree: { ko: "레인트리", en: "Raintree", base: "#8c5a35", dark: "#452814", sap: "#dcc199", rings: 12, warp: 1.8, rough: .42 },
  camphor:  { ko: "캄포", en: "Camphor", base: "#c39963", dark: "#86602f", sap: "#e2cba3", rings: 16, warp: 1.3, rough: .48 },
  teak:     { ko: "티크", en: "Teak", base: "#a5733f", dark: "#64411e", sap: "#cfae7a", rings: 24, warp: .7, rough: .4 },
  newpine:  { ko: "뉴송", en: "New Pine", base: "#d8b07a", dark: "#a8763f", sap: "#ead2a6", rings: 30, warp: .5, rough: .55 },
};
const TYPES = { dining: { ko: "다이닝 테이블", h: 740, clear: [600, 750] }, living: { ko: "거실 테이블", h: 400, clear: [450, 450] }, bench: { ko: "벤치", h: 450, clear: [300, 450] } };
const LEGS = { v: "V 레그", box: "ㅁ자 프레임", trap: "사다리꼴", slab: "원목 통다리" };
const LEGC = { black: ["매트 블랙", 0x1c1b1a, .55, .5], brass: ["브라스", 0xb48f58, 1, .32], white: ["화이트", 0xe9e6e0, .2, .5] };
const FLOORS = { oak: "오크 마루", tile: "포세린 타일", concrete: "콘크리트" };
const WALLS = { white: ["웜 화이트", "#efebe4"], greige: ["그레이지", "#d6cec2"], sage: ["세이지", "#b9bfae"] };

/* 수종 선택 버튼 */
const sw = form.querySelector(".swatches");
sw.innerHTML = Object.entries(WOODS).map(([k, w], i) =>
  `<label title="${w.en}"><input type="radio" name="wood" value="${k}"${i ? "" : " checked"}><i style="background:linear-gradient(135deg,${w.sap},${w.base} 45%,${w.dark})"></i><b>${w.ko}</b></label>`).join("");

/* ---------- 상태 (폼 ↔ URL 해시) ---------- */
const state = () => Object.fromEntries(new FormData(form));
const fromHash = () => {
  const p = new URLSearchParams(location.hash.slice(1));
  for (const [k, v] of p) {
    const els = form.elements[k];
    if (!els) continue;
    if (els instanceof RadioNodeList) { for (const r of els) if (r.value === v) r.checked = true; }
    else if (els.type === "checkbox") els.checked = v === "on";
    else els.value = v;
  }
  if (p.size && !p.has("chairs")) form.elements.chairs.checked = false;
};

/* ---------- 절차적 원목 텍스처 ---------- */
// 값 노이즈(외부 텍스처 없이 수종별 결을 생성)
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const fbm = (x, y) => vnoise(x, y) * .5 + vnoise(x * 2.1, y * 2.1) * .25 + vnoise(x * 4.3, y * 4.3) * .125 + vnoise(x * 8.7, y * 8.7) * .0625;
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const texCache = new Map();
function woodTexture(key, live) {
  const id = key + live;
  if (texCache.has(id)) return texCache.get(id);
  const w = WOODS[key], W = 1024, H = 384;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d"), img = ctx.createImageData(W, H), d = img.data;
  const base = hex(w.base), dark = hex(w.dark), sap = hex(w.sap), seed = key.length * 7.3;
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      // 길이 방향(u)으로 흐르는 결: 폭 방향 위치(v)에 노이즈 왜곡을 더해 나이테 띠를 만듦
      const warp = fbm(u * 3 + seed, v * 2) * w.warp * 2.2 + fbm(u * 12, v * 6 + seed) * .15;
      const ring = Math.sin((v * w.rings + warp * 3.2) * Math.PI * 2) * .5 + .5;
      const late = Math.pow(ring, 3.5);
      const fiber = (hash(Math.floor(x / 2), y) - .5) * .06 + (fbm(u * 80, v * 3) - .5) * .12;
      let t = Math.min(1, Math.max(0, late * .95 + fiber + (fbm(u * 2 + 9, v * 2) - .5) * .35));
      let r = base[0] + (dark[0] - base[0]) * t, g = base[1] + (dark[1] - base[1]) * t, b = base[2] + (dark[2] - base[2]) * t;
      if (live) { // 라이브엣지: 가장자리 변재(밝은 띠)와 수피 쪽 어두운 테두리
        const e = Math.min(v, 1 - v) + (fbm(u * 6, v) - .5) * .05;
        const s = 1 - Math.min(1, Math.max(0, (e - .02) / .07));
        r += (sap[0] - r) * s * .85; g += (sap[1] - g) * s * .85; b += (sap[2] - b) * s * .85;
        if (e < .012) { r *= .55; g *= .5; b *= .45; }
      }
      const i = (y * W + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  texCache.set(id, tex);
  return tex;
}
const floorCache = new Map();
function floorTexture(kind, Wm, Dm) {
  const key = `${kind}|${Wm}|${Dm}`;
  if (floorCache.has(key)) return floorCache.get(key);
  if (floorCache.size > 6) { for (const t of floorCache.values()) t.dispose(); floorCache.clear(); }
  const ppm = kind === "concrete" ? 90 : 160, W = Math.round(Wm * ppm), H = Math.round(Dm * ppm);
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d");
  if (kind === "oak") { // 폭 180mm 마루, 길이 1.2m 엇갈림
    const pw = .18 * ppm, pl = 1.2 * ppm;
    for (let row = 0, y = 0; y < H; row++, y += pw) {
      for (let x = -((row * 0.37) % 1) * pl; x < W; x += pl) {
        const k = hash(row, Math.round(x)) * 18 - 9;
        c.fillStyle = `rgb(${196 + k},${166 + k},${126 + k})`; c.fillRect(x, y, pl, pw);
        c.strokeStyle = "rgba(90,60,30,.18)";
        for (let s = 0; s < 6; s++) { c.beginPath(); const yy = y + hash(row, s) * pw; c.moveTo(x, yy); c.bezierCurveTo(x + pl * .3, yy + 2, x + pl * .6, yy - 2, x + pl, yy + 1); c.stroke(); }
        c.strokeStyle = "rgba(60,40,20,.35)"; c.strokeRect(x, y, pl, pw);
      }
    }
  } else if (kind === "tile") { // 600각 포세린
    const t = .6 * ppm;
    for (let y = 0; y < H; y += t) for (let x = 0; x < W; x += t) { const k = hash(x, y) * 8; c.fillStyle = `rgb(${214 + k},${211 + k},${205 + k})`; c.fillRect(x, y, t, t); c.strokeStyle = "rgba(120,115,105,.5)"; c.lineWidth = 2; c.strokeRect(x, y, t, t); }
  } else {
    c.fillStyle = "#a9a49c"; c.fillRect(0, 0, W, H);
    const id = c.getImageData(0, 0, W, H), d = id.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const n = (fbm(x / 34, y / 34) - .5) * 40 + (hash(x, y) - .5) * 10, i = (y * W + x) * 4; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    c.putImageData(id, 0, 0);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  floorCache.set(key, tex);
  return tex;
}

/* ---------- 장면 ---------- */
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14110e);
// 하늘빛 그라데이션 환경광(경로 추적기에서도 그대로 쓰도록 Equirect 텍스처로 생성)
{
  const W = 256, H = 128, data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const t = 1 - y / (H - 1); // DataTexture 첫 줄이 아래쪽: t 0 = 위, 1 = 아래
    const top = [255, 247, 236], hor = [236, 228, 216], bot = [70, 62, 54];
    const c = t < .5 ? top.map((a, i) => a + (hor[i] - a) * (t / .5)) : hor.map((a, i) => a + (bot[i] - a) * ((t - .5) / .5));
    for (let x = 0; x < W; x++) data.set([c[0], c[1], c[2], 255], (y * W + x) * 4);
  }
  const env = new THREE.DataTexture(data, W, H);
  env.mapping = THREE.EquirectangularReflectionMapping; env.colorSpace = THREE.SRGBColorSpace; env.needsUpdate = true;
  scene.environment = env;
  scene.environmentIntensity = .75;
}
const sun = new THREE.DirectionalLight(0xfff1dd, 2.2);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.radius = 4;
scene.add(sun, sun.target);

const camera = new THREE.PerspectiveCamera(38, 1, .05, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = .08;
controls.maxPolarAngle = Math.PI * .495; controls.minDistance = 1;

const roomG = new THREE.Group(), furnG = new THREE.Group();
scene.add(roomG, furnG);
const clearGroup = g => { g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.userData.own) o.material.dispose(); } }); g.clear(); };
const mesh = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; return m; };
const own = m => (m.userData.own = true, m);

/* 두 점 사이를 잇는 사각 단면 부재 */
function bar(a, b, t, mat) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
  const m = mesh(new THREE.BoxGeometry(t, len, t), mat);
  m.position.copy(a).addScaledVector(dir, .5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/* 상판: 라이브엣지는 노이즈로 굴곡진 외곽선, UV는 위에서 본 평면 투영 */
function slabGeometry(L, W, T, live, seed) {
  const shape = new THREE.Shape(), N = 80, edge = (u, side) => live ? (fbm(u * 3 + side * 13 + seed, side * 5) - .5) * W * .16 + Math.sin(u * Math.PI) * W * .04 : 0;
  for (let i = 0; i <= N; i++) { const u = i / N; shape[i ? "lineTo" : "moveTo"](-L / 2 + u * L, W / 2 + edge(u, 1)); }
  for (let i = N; i >= 0; i--) { const u = i / N; shape.lineTo(-L / 2 + u * L, -W / 2 - edge(u, 2)); }
  const bev = live ? Math.min(T * .35, .012) : .003;
  const g = new THREE.ExtrudeGeometry(shape, { depth: T - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: live ? 3 : 1, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); g.translate(0, bev, 0);
  g.computeBoundingBox();
  const bb = g.boundingBox, pos = g.attributes.position, uv = g.attributes.uv;
  const zs = bb.max.z - bb.min.z;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + L / 2) / L, (pos.getZ(i) - bb.min.z) / zs);
  uv.needsUpdate = true;
  return g;
}

let fitInfo = {};
function build() {
  const s = state(), Wr = +s.roomW, Dr = +s.roomD, Hr = +s.roomH;
  const L = s.len * MM, W = s.wid * MM, H = s.hgt * MM, T = s.thk * MM, live = s.edge === "live";

  /* 방: 방 관련 값이 바뀔 때만 다시 만듦 */
  const roomKey = [Wr, Dr, Hr, s.floor, s.wall].join();
  if (roomKey !== lastRoom) { lastRoom = roomKey; buildRoom(s, Wr, Dr, Hr); }
  buildFurniture(s, Wr, Dr, Hr, L, W, H, T, live);
}
let lastRoom = "";
function buildRoom(s, Wr, Dr, Hr) {
  clearGroup(roomG);
  const floor = mesh(new THREE.PlaneGeometry(Wr, Dr), own(new THREE.MeshStandardMaterial({ map: floorTexture(s.floor, Wr, Dr), roughness: s.floor === "tile" ? .35 : .7 })), false);
  floor.rotation.x = -Math.PI / 2; roomG.add(floor);
  const wallMat = own(new THREE.MeshStandardMaterial({ color: WALLS[s.wall][1], roughness: .92 }));
  const wall = (w, h, x, z, ry) => { const m = mesh(new THREE.BoxGeometry(w, h, .1), wallMat, false); m.position.set(x, h / 2, z); m.rotation.y = ry; roomG.add(m); };
  wall(Wr + .2, Hr, 0, -Dr / 2 - .05, 0);
  wall(Dr, Hr, -Wr / 2 - .05, 0, Math.PI / 2);
  wall(Dr, Hr, Wr / 2 + .05, 0, Math.PI / 2);
  const baseMat = own(new THREE.MeshStandardMaterial({ color: 0xf4f1ec, roughness: .6 }));
  const skirt = (w, x, z, ry) => { const m = mesh(new THREE.BoxGeometry(w, .08, .015), baseMat, false); m.position.set(x, .04, z); m.rotation.y = ry; roomG.add(m); };
  skirt(Wr, 0, -Dr / 2 + .008, 0); skirt(Dr, -Wr / 2 + .008, 0, Math.PI / 2); skirt(Dr, Wr / 2 - .008, 0, Math.PI / 2);
  // 뒷벽 창(빛이 들어오는 면)
  const winW = Math.min(Wr * .5, 2.4), winH = Math.min(Hr * .6, 1.6);
  const win = mesh(new THREE.PlaneGeometry(winW, winH), own(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 2.2 })), false);
  win.position.set(0, Hr * .55, -Dr / 2 + .002); roomG.add(win);
  const frameMat = own(new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: .5, metalness: .3 }));
  [[0, winH / 2, winW + .06, .04], [0, -winH / 2, winW + .06, .04], [-winW / 2, 0, .04, winH], [winW / 2, 0, .04, winH], [0, 0, .025, winH]].forEach(([x, y, w, h]) => {
    const f = mesh(new THREE.BoxGeometry(w, h, .04), frameMat, false); f.position.set(x, Hr * .55 + y, -Dr / 2 + .02); roomG.add(f);
  });
  sun.position.set(Wr * .3, Hr + 2.5, Dr * .2 + 1.5); sun.target.position.set(0, 0, 0);
  const sc = sun.shadow.camera, ext = Math.max(Wr, Dr) * .7; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = .5; sc.far = 20; sc.updateProjectionMatrix();
}
function buildFurniture(s, Wr, Dr, Hr, L, W, H, T, live) {
  /* 가구 */
  clearGroup(furnG);
  const tex = woodTexture(s.wood, live), w = WOODS[s.wood];
  const woodMat = own(new THREE.MeshPhysicalMaterial({ map: tex, roughness: w.rough, clearcoat: .12, clearcoatRoughness: .6 }));
  const top = mesh(slabGeometry(L, W, T, live, s.wood.length * 3.1), woodMat);
  top.position.y = H - T; furnG.add(top);

  const [lname, lcol, metal, rough] = LEGC[s.legc];
  const steel = own(new THREE.MeshStandardMaterial({ color: lcol, metalness: metal, roughness: rough }));
  const under = H - T, inset = Math.min(Math.max(L * .12, .12), .35), t = .04;
  for (const sx of [-1, 1]) {
    const x = sx * (L / 2 - inset), zw = W / 2 - .06;
    const P = (z, y) => new THREE.Vector3(x, y, z);
    if (s.leg === "v") {
      furnG.add(bar(P(-zw, under), P(-.03, t / 2), t, steel), bar(P(zw, under), P(.03, t / 2), t, steel));
      furnG.add(bar(P(-W * .18, t / 2), P(W * .18, t / 2), t, steel), bar(P(-zw, under - t / 2), P(zw, under - t / 2), t, steel));
    } else if (s.leg === "box") {
      furnG.add(bar(P(-zw, 0), P(-zw, under), t, steel), bar(P(zw, 0), P(zw, under), t, steel));
      furnG.add(bar(P(-zw - t / 2, under - t / 2), P(zw + t / 2, under - t / 2), t, steel), bar(P(-zw - t / 2, t / 2), P(zw + t / 2, t / 2), t, steel));
    } else if (s.leg === "trap") {
      const zt = W / 2 - .14;
      furnG.add(bar(P(-zw, t / 2), P(-zt, under), t, steel), bar(P(zw, t / 2), P(zt, under), t, steel));
      furnG.add(bar(P(-zt, under - t / 2), P(zt, under - t / 2), t, steel), bar(P(-zw, t / 2), P(zw, t / 2), t, steel));
    } else {
      const leg = mesh(new THREE.BoxGeometry(.07, under, W - .14), woodMat);
      leg.position.set(x, under / 2, 0); furnG.add(leg);
    }
  }
  if (s.leg === "slab") { const st = mesh(new THREE.BoxGeometry(L - inset * 2, .06, .05), woodMat); st.position.set(0, under * .25, 0); furnG.add(st); }

  /* 의자(다이닝만) */
  let chairs = 0;
  if (s.type === "dining" && s.chairs) {
    const fab = own(new THREE.MeshStandardMaterial({ color: 0x8c8478, roughness: .95 }));
    const oak = own(new THREE.MeshStandardMaterial({ color: 0xb48a5a, roughness: .55 }));
    const per = Math.max(1, Math.floor((L - inset * 2 + .3) / .62)), gap = (L - .2) / per;
    for (const side of [-1, 1]) for (let i = 0; i < per; i++) {
      const c = new THREE.Group(), cx = -L / 2 + .1 + gap * (i + .5);
      const seat = mesh(new THREE.BoxGeometry(.44, .05, .42), fab); seat.position.y = .45; c.add(seat);
      const back = mesh(new THREE.BoxGeometry(.42, .3, .03), fab); back.position.set(0, .68, -.2); back.rotation.x = -.12; c.add(back);
      for (const [lx, lz] of [[-.19, -.18], [.19, -.18], [-.19, .18], [.19, .18]]) { const l = mesh(new THREE.CylinderGeometry(.014, .012, .43, 10), oak); l.position.set(lx, .215, lz); c.add(l); }
      c.position.set(cx, 0, side * (W / 2 + .28)); c.rotation.y = side > 0 ? Math.PI : 0;
      furnG.add(c); chairs++;
    }
  }

  /* 공간 여유 확인 */
  const [ce, cs] = TYPES[s.type].clear.map(v => v * MM);
  const okL = L + ce * 2 <= Wr, okW = W + cs * 2 <= Dr;
  fitInfo = { okL, okW, maxL: Math.round((Wr - ce * 2) * 1000 / 50) * 50, ce: ce * 1000, cs: cs * 1000 };
  const fit = form.querySelector(".fit");
  fit.className = "fit " + (okL && okW ? "ok" : "warn");
  fit.textContent = okL && okW
    ? `통로 여유 충분: 양 끝 ${fitInfo.ce}mm, 양옆 ${fitInfo.cs}mm 이상 확보됩니다.`
    : !okL ? `방 가로 대비 길이가 깁니다. 양 끝 통로 ${fitInfo.ce}mm를 두려면 최대 ${Math.max(fitInfo.maxL, 0)}mm를 권장합니다.`
           : `방 세로 대비 폭이 넓습니다. 의자·통로 ${fitInfo.cs}mm를 두기 어렵습니다.`;

  /* 요약 */
  const rows = [["공간", `${(+Wr).toFixed(1)} × ${(+Dr).toFixed(1)}m · 천장 ${(+Hr).toFixed(2)}m`], ["종류", TYPES[s.type].ko + (chairs ? ` · 의자 ${chairs}개` : "")], ["사이즈", `${s.len} × ${s.wid} × ${s.hgt}mm`], ["상판", `${w.ko}(${w.en}) · ${s.thk}T · ${live ? "라이브엣지" : "직선 엣지"}`], ["다리", `${LEGS[s.leg]} · ${s.leg === "slab" ? w.ko : lname}`]];
  document.querySelectorAll(".summary").forEach(dl => dl.innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join(""));
  summaryText = rows.map(([k, v]) => `${k}: ${v}`).join("\n");

  dims = [
    [new THREE.Vector3(0, H + .02, W / 2 + .02), `${s.len}mm`],
    [new THREE.Vector3(L / 2 + .02, H + .02, 0), `${s.wid}mm`],
    [new THREE.Vector3(0, .02, Dr / 2), `가로 ${(+Wr).toFixed(1)}m`],
    [new THREE.Vector3(-Wr / 2, .02, 0), `세로 ${(+Dr).toFixed(1)}m`],
  ];
  labelsEl.innerHTML = dims.map(d => `<span>${d[1]}</span>`).join("");
  history.replaceState(null, "", "#" + new URLSearchParams(s));
}
let dims = [], summaryText = "";

/* ---------- 카메라 ---------- */
function setView(kind) {
  const s = state(), Wr = +s.roomW, Dr = +s.roomD, H = s.hgt * MM;
  controls.target.set(0, H * .6, 0);
  const fit = Math.max(Wr, Dr);
  if (kind === "top") camera.position.set(0, fit * 1.9, .01);
  else if (kind === "front") camera.position.set(0, 1.5, Dr / 2 + fit * .95);
  else camera.position.set(Wr * .55, 1.9, Dr / 2 + fit * .75);
  controls.maxDistance = fit * 3;
  controls.update();
}

/* ---------- 렌더 루프 ---------- */
function resize() {
  const r = stage.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
}
const v3 = new THREE.Vector3();
function placeLabels() {
  const show = document.getElementById("dims").checked, r = canvas.getBoundingClientRect();
  labelsEl.hidden = !show;
  if (!show) return;
  [...labelsEl.children].forEach((el, i) => {
    v3.copy(dims[i][0]).project(camera);
    el.style.transform = `translate(${(v3.x * .5 + .5) * r.width}px,${(-v3.y * .5 + .5) * r.height}px) translate(-50%,-50%)`;
    el.style.opacity = v3.z < 1 ? 1 : 0;
  });
}
let live = true;
const loop = () => { if (!live) return; controls.update(); renderer.render(scene, camera); placeLabels(); };

/* ---------- 고품질 렌더링 ---------- */
const dlg = document.getElementById("result");
const prog = dlg.querySelector(".result-progress span"), statusEl = dlg.querySelector(".result-status");
const outImg = dlg.querySelector("img"), dlBtn = dlg.querySelector(".dl-btn");
let tracer = null, rendering = false;
async function hqRender() {
  if (rendering) return;
  rendering = true;
  outImg.hidden = true; dlBtn.hidden = true; prog.style.transform = "scaleX(0)";
  dlg.showModal();
  const sms = `[소희재 3D 스튜디오 상담]\n${summaryText}\n${location.href}`;
  dlg.querySelector(".sms-btn").href = `sms:010-3679-1482${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(sms)}`;
  let url;
  try {
    if (!renderer.backend.isWebGPUBackend) throw new Error("no-webgpu");
    statusEl.textContent = "렌더 엔진을 불러오는 중입니다…";
    if (!tracer) {
      const { WebGPUPathTracer } = await import("three-gpu-pathtracer/webgpu");
      tracer = new WebGPUPathTracer(renderer);
      tracer.minSamples = 1; tracer.renderDelay = 0; tracer.fadeDuration = 0; tracer.dynamicLowRes = false;
    }
    live = false; renderer.setAnimationLoop(null);
    statusEl.textContent = "빛과 그림자를 계산하고 있습니다…";
    await tracer.setScene(scene, camera);
    const target = 160, t0 = performance.now();
    for (let f = 1; ; f++) {
      tracer.renderSample();
      await new Promise(r => requestAnimationFrame(r));
      if (f % 10 === 0) { // 샘플 수 조회는 GPU 읽기라 10프레임마다
        const c = await tracer.getSampleCountsAsync();
        const p = Math.min(1, c.avg / target);
        prog.style.transform = `scaleX(${p})`;
        statusEl.textContent = `빛과 그림자를 계산하고 있습니다… ${Math.round(p * 100)}%`;
        if (c.avg >= target || performance.now() - t0 > (window.__maxRender || 45000)) break;
      }
    }
    tracer.renderTo(null);
    url = canvas.toDataURL("image/png");
    statusEl.textContent = "경로 추적 렌더링이 완료되었습니다.";
  } catch (e) {
    console.warn(e);
    // WebGPU가 없거나 실패하면 미리보기 품질로 고해상도 캡처
    live = false; renderer.setAnimationLoop(null);
    const pr = renderer.getPixelRatio(); renderer.setPixelRatio(2); resize();
    renderer.render(scene, camera);
    url = canvas.toDataURL("image/png");
    renderer.setPixelRatio(pr); resize();
    statusEl.textContent = e.message === "no-webgpu"
      ? "이 브라우저는 WebGPU를 지원하지 않아 미리보기 품질로 저장했습니다. 최신 크롬·엣지·사파리에서 고품질 렌더링을 이용해 보세요."
      : "고품질 렌더링에 실패해 미리보기 품질로 저장했습니다.";
  }
  prog.style.transform = "scaleX(1)";
  outImg.src = url; outImg.hidden = false;
  dlBtn.href = url; dlBtn.hidden = false;
  live = true; renderer.setAnimationLoop(loop);
  rendering = false;
}

/* ---------- 연결 ---------- */
const syncOutputs = () => form.querySelectorAll("output").forEach(o => {
  const inp = form.elements[o.dataset.for], v = +inp.value;
  o.textContent = (o.dataset.unit === "m" ? v.toFixed(o.dataset.for === "roomH" ? 2 : 1) : v) + o.dataset.unit;
  inp.style.setProperty("--p", (v - inp.min) / (inp.max - inp.min) * 100 + "%");
});
form.addEventListener("input", e => {
  if (e.target.name === "type") { form.elements.hgt.value = TYPES[e.target.value].h; if (e.target.value !== "dining") form.elements.chairs.checked = false; else form.elements.chairs.checked = true; }
  syncOutputs(); build();
});
form.querySelector(".render-btn").addEventListener("click", hqRender);
form.querySelector(".share-btn").addEventListener("click", async e => {
  try { await navigator.clipboard.writeText(location.href); e.target.textContent = "링크를 복사했습니다"; }
  catch { prompt("아래 링크를 복사하세요", location.href); }
  setTimeout(() => e.target.textContent = "이 사양 링크 복사", 2000);
});
dlg.querySelector(".close-btn").addEventListener("click", () => dlg.close());
stage.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));
new ResizeObserver(resize).observe(stage);

fromHash();
syncOutputs();
try {
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) { msg.hidden = false; msg.textContent = "WebGPU 미지원 브라우저: 미리보기는 가능하지만 고품질 렌더링은 미리보기 품질로 저장됩니다."; setTimeout(() => msg.hidden = true, 6000); }
  build(); resize(); setView("corner");
  renderer.setAnimationLoop(loop);
} catch (e) {
  msg.hidden = false; msg.textContent = "이 브라우저에서는 3D 미리보기를 표시할 수 없습니다.";
  console.error(e);
}
window.__studio = { scene, renderer, build, state }; // 점검용

// 未來科技展覽館 — Three.js 主程式
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import gsap from 'gsap';
import { WORKS } from './works.js';
import { Music } from './audio.js';
import { Dashboard, makeCanvas, canvasTexture, ellipsis, FONT, MONO } from './dashboards.js';
import { Student, Robot, Drone } from './people.js';

// ======================================================================
// 基本設定
// ======================================================================
const $ = (s) => document.querySelector(s);
const isTouch = matchMedia('(pointer: coarse)').matches;
const N = WORKS.length;
const RING_R = 27;          // 展板環半徑
const HALL_R = 36;          // 展館半徑
const HALL_H = 21;
const PANEL_W = 1.8;
const PANEL_BASE = 1.8;     // 圖片底部高度
const AUTO_INTERVAL = 8;    // 自動展示秒數
const TAU = Math.PI * 2;
const panelAngle = (i) => -Math.PI / 2 + (i * TAU) / N;
const yawTo = (dx, dz) => Math.atan2(dx, dz);

const music = new Music();
// 測試模式（?sim）：以計時器驅動畫面，供背景分頁自動化測試使用
const SIM = new URLSearchParams(location.search).has('sim');
const raf = SIM ? (f) => setTimeout(() => f(performance.now()), 33) : (f) => requestAnimationFrame(f);
if (SIM) gsap.ticker.remove(gsap.updateRoot);

const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02040b);
scene.fog = new THREE.FogExp2(0x030712, 0.012);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 220);
const isPortrait = () => innerHeight > innerWidth;
const overview = () => isPortrait()
  ? { pos: new THREE.Vector3(0, 22, 31), target: new THREE.Vector3(0, 3, 0) }
  : { pos: new THREE.Vector3(0, 16.5, 26), target: new THREE.Vector3(0, 3.2, 0) };
camera.position.set(0, 30, 33);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 2;
controls.maxDistance = 36;
controls.maxPolarAngle = Math.PI * 0.495;
controls.zoomSpeed = 0.9;
controls.rotateSpeed = isTouch ? 0.6 : 0.8;
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
controls.target.set(0, 3, 0);
controls.enabled = false;

// 後製：泛光
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: isTouch ? 0 : 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.35, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ======================================================================
// 共用材質 / 工具
// ======================================================================
const neon = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false });
const NEON = {
  cyan: neon(0.4, 2.2, 3.2),
  mag: neon(2.8, 0.5, 2.4),
  gold: neon(3.0, 2.1, 0.6),
  blue: neon(0.4, 1.0, 3.2),
  white: neon(2.5, 2.8, 3.0),
};
const metal = new THREE.MeshStandardMaterial({ color: 0x1a2235, metalness: 0.85, roughness: 0.32 });
const metalLight = new THREE.MeshStandardMaterial({ color: 0x8b99b3, metalness: 0.8, roughness: 0.25 });
const darkGlass = new THREE.MeshStandardMaterial({ color: 0x050a16, metalness: 0.6, roughness: 0.15, transparent: true, opacity: 0.92 });

const beamVS = `varying vec2 vUv; void main(){ vUv = uv; vec4 p = vec4(position,1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * p; }`;
function beamMaterial(color, strength = 0.35, invert = false) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(...color) }, uTime: { value: 0 }, uStrength: { value: strength } },
    vertexShader: beamVS,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uStrength; varying vec2 vUv;
      void main(){ float y = ${invert ? '1.0 - vUv.y' : 'vUv.y'};
        float a = pow(clamp(1.0 - y, 0.0, 1.0), 1.6) * uStrength * (0.82 + 0.18 * sin(uTime * 3.0 + y * 14.0));
        a *= 0.75 + 0.25 * sin(vUv.x * 62.8 + uTime * 2.0);
        gl_FragColor = vec4(uColor * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}
const animatedUniforms = [];

// ======================================================================
// 展館建築：地板、牆面、穹頂、柱子、天花光環
// ======================================================================
function gridTexture(size, draw) {
  const c = makeCanvas(size, size);
  draw(c.getContext('2d'), size);
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
{
  // 地板
  const floorEm = gridTexture(512, (x, s) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, s, s);
    x.strokeStyle = 'rgba(60,210,255,0.55)'; x.lineWidth = 3; x.strokeRect(0, 0, s, s);
    x.strokeStyle = 'rgba(60,210,255,0.13)'; x.lineWidth = 1;
    for (let i = 1; i < 8; i++) { x.beginPath(); x.moveTo(i * s / 8, 0); x.lineTo(i * s / 8, s); x.moveTo(0, i * s / 8); x.lineTo(s, i * s / 8); x.stroke(); }
    x.fillStyle = 'rgba(120,240,255,0.9)';
    [[0, 0], [s, 0], [0, s], [s, s]].forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 7, 0, TAU); x.fill(); });
  });
  floorEm.repeat.set(24, 24);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(HALL_R, 128), new THREE.MeshStandardMaterial({
    color: 0x0a1222, metalness: 0.75, roughness: 0.28, emissive: new THREE.Color(0.25, 0.55, 0.8), emissiveMap: floorEm, emissiveIntensity: 0.35,
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // 地面流光環
  const flowMat = (color, speed, count) => {
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(...color) } },
      vertexShader: `varying float vA; void main(){ vA = atan(position.y, position.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying float vA;
        void main(){ float f = fract(vA / 6.28318 * ${count.toFixed(1)} - uTime * ${speed.toFixed(3)});
          float a = smoothstep(0.0, 0.5, f) * smoothstep(1.0, 0.55, f); gl_FragColor = vec4(uColor * (0.25 + a * 1.4), 1.0); }`,
      side: THREE.DoubleSide, toneMapped: false,
    });
    animatedUniforms.push(m.uniforms.uTime);
    return m;
  };
  [[7.0, 7.12, [0.3, 1.8, 2.8], 0.15, 6], [12.0, 12.14, [2.2, 0.4, 2.0], -0.08, 18], [25.3, 25.42, [0.3, 1.8, 2.8], 0.04, 61], [30.2, 30.3, [0.3, 0.9, 2.6], -0.03, 40]]
    .forEach(([a, b, c, sp, n]) => {
      const r = new THREE.Mesh(new THREE.RingGeometry(a, b, 256), flowMat(c, sp, n));
      r.rotation.x = -Math.PI / 2; r.position.y = 0.012;
      scene.add(r);
    });
  // 放射光路
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 13), NEON.blue);
    strip.rotation.x = -Math.PI / 2; strip.rotation.z = -a + Math.PI / 2;
    strip.position.set(Math.cos(a) * 18.7, 0.011, Math.sin(a) * 18.7);
    scene.add(strip);
  }

  // 牆面
  const wallEm = gridTexture(512, (x, s) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, s, s);
    x.fillStyle = 'rgba(40,140,255,0.5)'; x.fillRect(0, 0, 4, s);
    x.fillStyle = 'rgba(40,200,255,0.25)';
    [0.18, 0.62, 0.92].forEach((v) => x.fillRect(0, v * s, s, 2));
    x.fillStyle = 'rgba(255,80,220,0.35)'; x.fillRect(s * 0.3, s * 0.62 - 6, s * 0.4, 3);
  });
  wallEm.repeat.set(20, 1);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(HALL_R, HALL_R, HALL_H, 128, 1, true), new THREE.MeshStandardMaterial({
    color: 0x0b1426, metalness: 0.7, roughness: 0.45, side: THREE.BackSide, emissive: new THREE.Color(0.4, 0.7, 1), emissiveMap: wallEm, emissiveIntensity: 0.3,
  }));
  wall.position.y = HALL_H / 2;
  scene.add(wall);

  // 穹頂
  const domeEm = gridTexture(512, (x, s) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, s, s);
    x.strokeStyle = 'rgba(60,170,255,0.35)'; x.lineWidth = 2;
    const r = s / 4, hgt = Math.sqrt(3) * r / 2;
    for (let row = -1; row < 6; row++) for (let col = -1; col < 4; col++) {
      const cx = col * r * 1.5 * 2 + (row % 2 ? r * 1.5 : 0), cy = row * hgt;
      x.beginPath();
      for (let k = 0; k <= 6; k++) { const a = (k / 6) * TAU; x.lineTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95); }
      x.stroke();
    }
  });
  domeEm.repeat.set(16, 6);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(HALL_R, 96, 24, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({
    color: 0x070c18, metalness: 0.5, roughness: 0.6, side: THREE.BackSide, emissive: new THREE.Color(0.3, 0.6, 1), emissiveMap: domeEm, emissiveIntensity: 0.35,
  }));
  dome.scale.y = 0.42; dome.position.y = HALL_H;
  scene.add(dome);
}

// 柱子 + LED 燈條
const pillarLeds = [];
{
  const pg = new THREE.BoxGeometry(1.1, HALL_H, 1.1);
  const lg = new THREE.BoxGeometry(0.09, HALL_H - 1.5, 0.09);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + TAU / 32;
    const g = new THREE.Group();
    g.position.set(Math.cos(a) * 33.4, HALL_H / 2, Math.sin(a) * 33.4);
    g.rotation.y = yawTo(-Math.cos(a), -Math.sin(a));
    const p = new THREE.Mesh(pg, metal);
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    [-0.38, 0.38].forEach((x) => { const l = new THREE.Mesh(lg, m); l.position.set(x, 0, 0.56); g.add(l); });
    g.add(p);
    scene.add(g);
    pillarLeds.push({ m, off: i / 16 });
  }
}

// 天花板旋轉光環
const ceiling = new THREE.Group();
{
  ceiling.position.y = HALL_H - 0.6;
  const r1 = new THREE.Mesh(new THREE.TorusGeometry(11, 0.1, 10, 160), NEON.cyan);
  const r2 = new THREE.Mesh(new THREE.TorusGeometry(21.5, 0.12, 10, 200), NEON.mag);
  const r3 = new THREE.Mesh(new THREE.TorusGeometry(21.9, 0.05, 6, 200), NEON.blue);
  [r1, r2, r3].forEach((r) => { r.rotation.x = Math.PI / 2; ceiling.add(r); });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.18, 0.3), metal);
    spoke.position.set(Math.cos(a) * 16.25, 0, Math.sin(a) * 16.25);
    spoke.rotation.y = -a;
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 0.4, 16), metalLight);
    lamp.position.set(Math.cos(a) * 21.7, -0.35, Math.sin(a) * 21.7);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.33, 20), NEON.white);
    lens.rotation.x = Math.PI / 2; lens.position.set(lamp.position.x, -0.56, lamp.position.z);
    ceiling.add(spoke, lamp, lens);
  }
  scene.add(ceiling);
}

// 燈光
scene.add(new THREE.HemisphereLight(0x9cc8ff, 0x10121e, 0.5));
scene.add(new THREE.AmbientLight(0x3050a0, 0.18));
const centerLight = new THREE.PointLight(0x55ddff, 30, 30, 1.6);
centerLight.position.set(0, 7, 0);
scene.add(centerLight);

// 搖頭聚光燈 + 可見光束
const movers = [];
{
  const coneGeo = new THREE.ConeGeometry(1, 1, 32, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, 0.5);
  const colors = [[0.3, 0.9, 1.0], [1.0, 0.35, 0.9], [0.4, 0.6, 1.0], [1.0, 0.8, 0.3]];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const pos = new THREE.Vector3(Math.cos(a) * 20, HALL_H - 1.2, Math.sin(a) * 20);
    const col = new THREE.Color(...colors[i]);
    const light = new THREE.SpotLight(col, 220, 45, 0.3, 0.6, 1.6);
    light.position.copy(pos);
    scene.add(light, light.target);
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 0.8, 16), metalLight);
    housing.position.copy(pos);
    scene.add(housing);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: col.clone().multiplyScalar(1.2) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; varying vec2 vUv; void main(){ float a = pow(clamp(vUv.y, 0.0, 1.0), 2.0) * 0.06; gl_FragColor = vec4(uColor * a, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const cone = new THREE.Mesh(coneGeo, mat);
    cone.position.copy(pos);
    scene.add(cone);
    movers.push({ light, housing, cone, a, phase: i * 1.7 });
  }
}

// 漂浮粒子
const dust = (() => {
  const n = isTouch ? 350 : 700;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(Math.random()) * 33, a = Math.random() * TAU;
    p[i * 3] = Math.cos(a) * r; p[i * 3 + 1] = Math.random() * 15; p[i * 3 + 2] = Math.sin(a) * r;
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.PointsMaterial({ color: new THREE.Color(0.6, 1.4, 2.0), size: 0.07, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const pts = new THREE.Points(g, m);
  scene.add(pts);
  return pts;
})();

// ======================================================================
// 展板：全息懸浮螢幕 × N
// ======================================================================
const loader = new THREE.TextureLoader();
const thumbTextures = new Array(N);
const thumbImages = new Array(N);
const panels = [];
const panelHits = [];

function frameTexture() {
  const c = makeCanvas(360, 520), x = c.getContext('2d');
  x.strokeStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 14;
  x.lineWidth = 4; x.strokeRect(14, 14, 332, 492);
  x.lineWidth = 11; const L = 54;
  [[14, 14, 1, 1], [346, 14, -1, 1], [14, 506, 1, -1], [346, 506, -1, -1]].forEach(([px, py, sx, sy]) => {
    x.beginPath(); x.moveTo(px, py + sy * L); x.lineTo(px, py); x.lineTo(px + sx * L, py); x.stroke();
  });
  return canvasTexture(c);
}
const FRAME_TEX = frameTexture();
const frameMat = new THREE.MeshBasicMaterial({ map: FRAME_TEX, color: new THREE.Color(0.35, 1.7, 2.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
const frameHoverMat = frameMat.clone(); frameHoverMat.color = new THREE.Color(1.2, 2.8, 3.6);
const backMat = new THREE.MeshStandardMaterial({ color: 0x060c1a, metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide });

function labelTexture(w) {
  const c = makeCanvas(512, 150), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0, 'rgba(0,40,80,0.92)'); g.addColorStop(1, 'rgba(2,10,28,0.78)');
  x.fillStyle = g; x.fillRect(0, 0, 512, 150);
  x.fillStyle = '#33e6ff'; x.fillRect(0, 0, 512, 3); x.fillRect(0, 0, 6, 150);
  x.fillStyle = 'rgba(51,230,255,0.15)'; x.fillRect(0, 147, 512, 3);
  // 編號
  x.textBaseline = 'middle'; x.textAlign = 'center';
  x.font = `700 20px ${MONO}`; x.fillStyle = '#7fd8ff'; x.fillText('NO.', 62, 42);
  x.font = `900 58px ${MONO}`; x.fillStyle = '#ffd166'; x.fillText(w.no, 62, 92);
  x.fillStyle = 'rgba(51,230,255,0.35)'; x.fillRect(122, 20, 2, 110);
  // 姓名與資訊
  x.textAlign = 'left';
  x.font = `900 44px ${FONT}`; x.fillStyle = '#ffffff';
  x.fillText(ellipsis(x, w.name, 370), 138, 44);
  x.font = `500 24px ${FONT}`; x.fillStyle = '#9fe9ff';
  x.fillText(`${w.year}｜${w.clsShort}｜座號 ${w.seat}`, 138, 90);
  x.font = `400 20px ${FONT}`; x.fillStyle = '#8fb0cc';
  x.fillText(ellipsis(x, w.topic ? '主題：' + w.topic : '資訊圖表 · 自主學習成果', 362), 138, 124);
  return canvasTexture(c);
}

function buildPanels() {
  // 底座（Instanced）
  const pedGeo = new THREE.CylinderGeometry(0.42, 0.58, 0.7, 28);
  const ringGeo = new THREE.TorusGeometry(0.42, 0.028, 8, 40); ringGeo.rotateX(Math.PI / 2);
  const beamGeo = new THREE.CylinderGeometry(0.95, 0.38, 1.0, 28, 1, true); beamGeo.translate(0, 0.5, 0);
  const beamMat = beamMaterial([0.3, 1.4, 2.2], 0.32, false);
  animatedUniforms.push(beamMat.uniforms.uTime);
  const peds = new THREE.InstancedMesh(pedGeo, metal, N);
  const rings = new THREE.InstancedMesh(ringGeo, NEON.cyan, N);
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, N);
  const d = new THREE.Object3D();

  WORKS.forEach((w, i) => {
    const a = panelAngle(i);
    const x = Math.cos(a) * RING_R, z = Math.sin(a) * RING_R;
    d.position.set(x, 0.35, z); d.rotation.set(0, 0, 0); d.updateMatrix(); peds.setMatrixAt(i, d.matrix);
    d.position.y = 0.72; d.updateMatrix(); rings.setMatrixAt(i, d.matrix);
    d.position.y = 0.72; d.scale.set(1, PANEL_BASE - 0.72 + 0.6, 1); d.updateMatrix(); beams.setMatrixAt(i, d.matrix); d.scale.set(1, 1, 1);

    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yawTo(-x, -z);
    const float = new THREE.Group();
    g.add(float);
    const ph = PANEL_W / w.aspect;
    const cy = PANEL_BASE + ph / 2;

    const img = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, ph), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.93, 0.93, 0.93), toneMapped: false }));
    img.position.y = cy;
    img.userData.panelIndex = i;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W + 0.26, ph + 0.26), backMat);
    back.position.set(0, cy, -0.035);
    const fr = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W + 0.2, ph + 0.2), frameMat);
    fr.position.set(0, cy, 0.012);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 1.95 * 150 / 512), new THREE.MeshBasicMaterial({ map: labelTexture(w), transparent: true, toneMapped: false, color: new THREE.Color(0.95, 0.95, 0.95) }));
    label.position.set(0, PANEL_BASE - 0.36, 0.06);
    label.rotation.x = -0.12;
    label.userData.panelIndex = i;
    // 背面標誌
    float.add(img, back, fr, label);
    scene.add(g);
    panels.push({ group: g, float, img, frame: fr, label, a, cy, ph, phase: Math.random() * TAU, hover: 0 });
    panelHits.push(img, label);
  });
  peds.instanceMatrix.needsUpdate = rings.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
  scene.add(peds, rings, beams);
}

// 精選展品標示：金色外框 + 天光
const highlight = (() => {
  const mat = frameMat.clone();
  mat.color = new THREE.Color(3.2, 2.2, 0.6);
  const fr = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  const pillarMat = beamMaterial([2.4, 1.6, 0.4], 0.55, true);
  animatedUniforms.push(pillarMat.uniforms.uTime);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.9, 1, 24, 1, true), pillarMat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.04, 8, 48), NEON.gold);
  ring.rotation.x = Math.PI / 2;
  scene.add(pillar, ring);
  return { fr, pillar, ring };
})();

// ======================================================================
// 中央全息舞台
// ======================================================================
const holoUniforms = {
  uA: { value: null }, uB: { value: null }, uMix: { value: 0 }, uTime: { value: 0 },
};
const holoMat = new THREE.ShaderMaterial({
  uniforms: holoUniforms,
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D uA; uniform sampler2D uB; uniform float uMix; uniform float uTime; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      float tr = 1.0 - abs(uMix * 2.0 - 1.0);
      float row = floor(uv.y * 54.0);
      float on = step(0.55, h(vec2(row * 1.7, floor(uTime * 14.0))));
      uv.x += (h(vec2(row, floor(uTime * 30.0))) - 0.5) * 0.14 * tr * on;
      float idle = step(0.985, h(vec2(floor(uTime * 3.0), 1.0))) * step(0.8, h(vec2(row, floor(uTime * 20.0))));
      uv.x += idle * 0.01;
      float n = h(floor(vUv * vec2(22.0, 32.0)));
      float m = smoothstep(n - 0.1, n + 0.1, uMix * 1.2 - 0.1);
      vec3 a = texture2D(uA, uv).rgb;
      vec3 b = texture2D(uB, uv).rgb;
      vec3 c = mix(a, b, m);
      c *= 0.94 + 0.06 * sin(vUv.y * 820.0 - uTime * 9.0);
      c = mix(c, c * vec3(0.8, 1.0, 1.12), 0.4);
      float bd = (vUv.y - fract(uTime * 0.16)) * 26.0; float band = exp(-bd * bd);
      c += vec3(0.2, 0.9, 1.3) * band * 0.35;
      float e = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
      c += vec3(0.3, 1.6, 2.4) * smoothstep(0.016, 0.0, e);
      c += vec3(0.4, 1.2, 1.8) * tr * 0.35 * n;
      c *= 0.97 + 0.03 * sin(uTime * 41.0) * sin(uTime * 17.0);
      gl_FragColor = vec4(c * 0.92, 1.0);
      #include <colorspace_fragment>
    }`,
  toneMapped: false,
});

const stage = new THREE.Group();
scene.add(stage);
const prism = new THREE.Group();
const gyro = [];
let infoBand, infoBandCtx, infoBandTex;
const robotArms = [];
let columnParticles;
{
  const base = new THREE.Mesh(new THREE.CylinderGeometry(6.3, 6.8, 0.5, 96), metal);
  base.position.y = 0.25;
  const step = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 7.1, 0.22, 96), metalLight);
  step.position.y = 0.11;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(6.32, 0.05, 8, 160), NEON.cyan);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.5;
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(7.02, 0.04, 8, 160), NEON.mag);
  rim2.rotation.x = Math.PI / 2; rim2.position.y = 0.23;
  stage.add(base, step, rim, rim2);

  // 投影發射器（上下）
  const emitter = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 0.5, 64), metalLight);
  emitter.position.y = 0.75;
  const emRing = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.06, 8, 96), NEON.cyan);
  emRing.rotation.x = Math.PI / 2; emRing.position.y = 1.0;
  const emGlow = new THREE.Mesh(new THREE.CircleGeometry(2.2, 64), neon(0.2, 0.9, 1.4));
  emGlow.rotation.x = -Math.PI / 2; emGlow.position.y = 1.01;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.6, 0.6, 64), metal);
  top.position.y = 11.1;
  const topRing = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.06, 8, 96), NEON.mag);
  topRing.rotation.x = Math.PI / 2; topRing.position.y = 10.8;
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, HALL_H - 11.4, 12), metal);
  cable.position.y = (HALL_H + 11.4) / 2;
  stage.add(emitter, emRing, emGlow, top, topRing, cable);

  // 光柱
  const coneMat = beamMaterial([0.2, 1.0, 1.6], 0.22, false);
  animatedUniforms.push(coneMat.uniforms.uTime);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.2, 9.6, 64, 1, true), coneMat);
  cone.position.y = 5.8;
  stage.add(cone);

  // 三面全息稜鏡
  const sw = 3.5, sh = 5.0, ap = sw / (2 * Math.sqrt(3)) + 0.02;
  for (let k = 0; k < 3; k++) {
    const phi = (k / 3) * TAU;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), holoMat);
    s.position.set(Math.sin(phi) * ap, 0, Math.cos(phi) * ap);
    s.rotation.y = phi;
    s.userData.prism = true;
    prism.add(s);
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, sh + 0.2, 6), NEON.cyan);
    const ea = phi + Math.PI / 3, er = ap * 2;
    edge.position.set(Math.sin(ea) * er, 0, Math.cos(ea) * er);
    prism.add(edge);
  }
  prism.position.y = 5.5;
  stage.add(prism);

  // 陀螺儀光環
  [[3.4, NEON.cyan, [1, 0.3, 0]], [3.8, NEON.mag, [0.2, 1, 0.4]], [4.2, NEON.gold, [0.6, 0, 1]]].forEach(([r, m, ax]) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 8, 140), m);
    t.position.y = 5.5;
    stage.add(t);
    gyro.push({ t, ax: new THREE.Vector3(...ax).normalize() });
  });

  // 資訊環帶
  const c = makeCanvas(2048, 96);
  infoBandCtx = c.getContext('2d');
  infoBandTex = canvasTexture(c);
  infoBand = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.62, 96, 1, true), new THREE.MeshBasicMaterial({ map: infoBandTex, color: new THREE.Color(0.95, 0.95, 0.95), transparent: true, side: THREE.FrontSide, toneMapped: false, depthWrite: false }));
  infoBand.position.y = 2.05;
  stage.add(infoBand);

  // 粒子柱
  const n = isTouch ? 260 : 520;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3), sp = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, r = 1.2 + Math.random() * 1.3;
    p[i * 3] = Math.cos(a) * r; p[i * 3 + 1] = 1 + Math.random() * 9.6; p[i * 3 + 2] = Math.sin(a) * r;
    sp[i] = 0.4 + Math.random() * 1.2;
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  columnParticles = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(0.6, 1.8, 2.6), size: 0.08, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  columnParticles.userData.speed = sp;
  stage.add(columnParticles);

  // 機械手臂 ×2
  for (let k = 0; k < 2; k++) {
    const a = Math.PI / 6 + k * Math.PI;
    const arm = new THREE.Group();
    arm.position.set(Math.cos(a) * 4.9, 0.5, Math.sin(a) * 4.9);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.35, 24), metal);
    b.position.y = 0.17;
    const yawG = new THREE.Group(); yawG.position.y = 0.35;
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.4, 20), metalLight); turret.position.y = 0.2;
    const sh = new THREE.Group(); sh.position.y = 0.45;
    const j1 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), metal);
    const up = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 0.22), new THREE.MeshStandardMaterial({ color: 0xff8a2a, metalness: 0.5, roughness: 0.35 })); up.position.y = 0.75;
    const el = new THREE.Group(); el.position.y = 1.5;
    const j2 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), metal);
    const fo = new THREE.Mesh(new THREE.BoxGeometry(0.17, 1.15, 0.17), new THREE.MeshStandardMaterial({ color: 0xf2f4f8, metalness: 0.4, roughness: 0.3 })); fo.position.y = 0.58;
    const wr = new THREE.Group(); wr.position.y = 1.15;
    const tool = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.25, 12), metal); tool.position.y = 0.12;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), NEON.mag); tip.position.y = 0.28;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.05, 0.23), NEON.cyan); stripe.position.y = 1.2;
    wr.add(tool, tip); el.add(j2, fo, wr); sh.add(j1, up, el, stripe); yawG.add(turret, sh); arm.add(b, yawG);
    stage.add(arm);
    robotArms.push({ yawG, sh, el, wr, baseYaw: yawTo(-Math.cos(a), -Math.sin(a)) + Math.PI, ph: k * 2.1 });
  }
}

function drawInfoBand(w) {
  const x = infoBandCtx, W = 2048, H = 96;
  x.clearRect(0, 0, W, H);
  x.fillStyle = 'rgba(0,30,60,0.55)'; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(51,230,255,0.9)'; x.fillRect(0, 0, W, 3); x.fillRect(0, H - 3, W, 3);
  const text = `No.${w.no}  ${w.name}  ｜  ${w.clsShort}  座號 ${w.seat}  ｜  ${w.year}`;
  x.textBaseline = 'middle'; x.textAlign = 'center';
  for (let k = 0; k < 2; k++) {
    x.font = `900 46px ${FONT}`; x.fillStyle = '#ffffff';
    x.shadowColor = '#33e6ff'; x.shadowBlur = 12;
    x.fillText(ellipsis(x, text, 980), 512 + k * 1024, H / 2 + 2);
    x.shadowBlur = 0;
    x.fillStyle = '#ffd166'; x.fillRect(k * 1024 + 4, 30, 8, 36);
  }
  infoBandTex.needsUpdate = true;
}

// ======================================================================
// 頂部跑馬燈環、標題、牆面大螢幕、資訊站
// ======================================================================
const dashboards = [];
const ticker = (() => {
  const c = makeCanvas(4096, 96), x = c.getContext('2d');
  const tex = canvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.3, 128, 1, true), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.FrontSide, color: new THREE.Color(0.9, 0.9, 0.9) }));
  mesh.position.y = 12.6;
  const frameT = new THREE.Mesh(new THREE.TorusGeometry(9.02, 0.05, 6, 160), NEON.cyan);
  frameT.rotation.x = Math.PI / 2; frameT.position.y = 13.27;
  const frameB = frameT.clone(); frameB.position.y = 11.93;
  scene.add(mesh, frameT, frameB);
  let start = 0;
  function draw() {
    x.fillStyle = '#020a18'; x.fillRect(0, 0, 4096, 96);
    x.textBaseline = 'middle';
    for (let k = 0; k < 8; k++) {
      const w = WORKS[(start + k) % N], ox = k * 512;
      x.fillStyle = '#ffd166'; x.font = `700 30px ${MONO}`; x.textAlign = 'left';
      x.fillText(w.no, ox + 18, 50);
      x.fillStyle = '#e8fbff'; x.font = `900 42px ${FONT}`;
      x.fillText(ellipsis(x, w.name, 250), ox + 80, 50);
      x.fillStyle = '#33e6ff'; x.font = `500 26px ${FONT}`;
      x.fillText(w.clsShort, ox + 345, 52);
      x.fillStyle = 'rgba(51,230,255,0.5)'; x.fillRect(ox + 506, 22, 3, 52);
    }
    tex.needsUpdate = true;
  }
  draw();
  let off = 0;
  return {
    update(dt) {
      off += dt * 0.012;
      if (off >= 0.125) { off -= 0.125; start = (start + 1) % N; draw(); }
      tex.offset.x = off;
    },
  };
})();

{
  // 標題橫幅
  const c = makeCanvas(2048, 256), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 2048, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.2, 'rgba(0,40,90,0.85)'); g.addColorStop(0.8, 'rgba(0,40,90,0.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 2048, 256);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `700 40px ${MONO}`; x.fillStyle = '#33e6ff'; x.fillText('FUTURE  TECH  EXPO  ·  114', 1024, 52);
  x.font = `900 104px ${FONT}`; x.fillStyle = '#ffffff'; x.shadowColor = '#33e6ff'; x.shadowBlur = 24;
  x.fillText('114年度 自主學習成果 · 未來科技展覽館', 1024, 160);
  x.shadowBlur = 0;
  x.fillStyle = '#ff4fd8'; x.fillRect(700, 230, 648, 5);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.25), new THREE.MeshBasicMaterial({ map: canvasTexture(c), color: new THREE.Color(0.95, 0.95, 0.95), transparent: true, toneMapped: false, depthWrite: false }));
  banner.position.set(0, 15.2, -34.6);
  scene.add(banner);
}

function screenFrame(w, h, mat = NEON.cyan) {
  const g = new THREE.Group();
  const t = 0.06;
  [[0, h / 2, w + t, t], [0, -h / 2, w + t, t], [-w / 2, 0, t, h], [w / 2, 0, t, h]].forEach(([x, y, ww, hh]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, 0.05), mat);
    m.position.set(x, y, 0.02);
    g.add(m);
  });
  return g;
}

// 牆面大螢幕
[[-Math.PI / 2, 'now'], [0, 'classes'], [Math.PI, 'stats'], [Math.PI / 2, 'system']].forEach(([a, type]) => {
  const d = new Dashboard(type, 1024, 512);
  dashboards.push(d);
  const g = new THREE.Group();
  const r = 35.0;
  g.position.set(Math.cos(a) * r, 9.6, Math.sin(a) * r);
  g.rotation.y = yawTo(-Math.cos(a), -Math.sin(a));
  const W = 9, H = 4.5;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: d.texture, toneMapped: false, color: new THREE.Color(0.95, 0.95, 0.95) }));
  const back = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, H + 0.4, 0.2), metal);
  back.position.z = -0.12;
  g.add(back, scr, screenFrame(W, H, type === 'now' ? NEON.gold : NEON.cyan));
  scene.add(g);
});

// 互動資訊站
const kiosks = [];
[[Math.PI / 4, 'stats', 'audio'], [(3 * Math.PI) / 4, 'system', 'now'], [(5 * Math.PI) / 4, 'audio', 'classes'], [(7 * Math.PI) / 4, 'now', 'stats']].forEach(([a, t1, t2]) => {
  const g = new THREE.Group();
  g.position.set(Math.cos(a) * 15, 0, Math.sin(a) * 15);
  g.rotation.y = yawTo(Math.cos(a), Math.sin(a)); // 正面朝外
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.7), metal);
  base.position.y = 0.5;
  const strip = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.05, 0.72), NEON.cyan);
  strip.position.y = 0.98;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.0, 12), metalLight);
  pole.position.y = 1.45;
  g.add(base, strip, pole);
  [[t1, 0], [t2, Math.PI]].forEach(([type, ry]) => {
    const d = new Dashboard(type, 512, 320);
    dashboards.push(d);
    const s = new THREE.Group();
    s.rotation.y = ry;
    const holder = new THREE.Group();
    holder.position.set(0, 1.95, 0.14);
    holder.rotation.x = -0.18;
    const W = 1.7, H = 1.06;
    const back = new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, H + 0.12, 0.08), metal);
    back.position.z = -0.05;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: d.texture, toneMapped: false, color: new THREE.Color(0.95, 0.95, 0.95) }));
    holder.add(back, scr, screenFrame(W, H, type === 'audio' ? NEON.mag : NEON.cyan));
    s.add(holder);
    g.add(s);
  });
  scene.add(g);
  kiosks.push({ g, a });
});

// ======================================================================
// 科技展品：旋轉地球、DNA、齒輪機構
// ======================================================================
const spinners = [];
const clickables = [];
function plinth(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.9, 40), metal);
  p.position.y = 0.45;
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.035, 8, 60), NEON.cyan);
  r.rotation.x = Math.PI / 2; r.position.y = 0.9;
  g.add(p, r);
  scene.add(g);
  return g;
}
{
  // 全息地球
  const a = 0;
  const g = plinth(Math.cos(a) * 10.8, Math.sin(a) * 10.8);
  const globe = new THREE.Group();
  globe.position.y = 2.3;
  const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.5, 2.4), wireframe: true, transparent: true, opacity: 0.55, toneMapped: false }));
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.93, 32, 24), new THREE.MeshStandardMaterial({ color: 0x04203a, emissive: 0x0a3a66, emissiveIntensity: 0.6, metalness: 0.3, roughness: 0.4, transparent: true, opacity: 0.85 }));
  const ptsG = new THREE.BufferGeometry();
  const pp = [];
  for (let i = 0; i < 500; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * TAU, s = Math.sqrt(1 - u * u);
    // 粗略模擬大陸分佈
    if (Math.sin(th * 3) * Math.cos(u * 4) > 0.1) pp.push(Math.cos(th) * s * 1.01, u * 1.01, Math.sin(th) * s * 1.01);
  }
  ptsG.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
  const pts = new THREE.Points(ptsG, new THREE.PointsMaterial({ color: new THREE.Color(1.6, 2.4, 1.2), size: 0.05, toneMapped: false }));
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.02, 6, 100), NEON.mag);
  orbit.rotation.x = Math.PI / 2.4;
  const sat = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), NEON.gold);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
  globe.add(core, wire, pts, orbit, sat, hit);
  g.add(globe);
  const sp = { obj: globe, speed: 0.4, boost: 0, sat, orbit, kind: 'globe' };
  spinners.push(sp);
  hit.userData.spinner = sp;
  clickables.push(hit);
}
{
  // DNA 雙螺旋
  const a = Math.PI;
  const g = plinth(Math.cos(a) * 10.8, Math.sin(a) * 10.8);
  const dna = new THREE.Group();
  dna.position.y = 1.0;
  const sg = new THREE.SphereGeometry(0.09, 12, 8);
  const rodG = new THREE.CylinderGeometry(0.025, 0.025, 1, 6);
  const rodMat = new THREE.MeshStandardMaterial({ color: 0xaad8ff, metalness: 0.4, roughness: 0.3 });
  for (let i = 0; i < 28; i++) {
    const y = i * 0.12, th = i * 0.45;
    const p1 = new THREE.Vector3(Math.cos(th) * 0.55, y, Math.sin(th) * 0.55);
    const p2 = new THREE.Vector3(Math.cos(th + Math.PI) * 0.55, y, Math.sin(th + Math.PI) * 0.55);
    const s1 = new THREE.Mesh(sg, NEON.cyan); s1.position.copy(p1);
    const s2 = new THREE.Mesh(sg, NEON.mag); s2.position.copy(p2);
    const rod = new THREE.Mesh(rodG, rodMat);
    rod.position.copy(p1).add(p2).multiplyScalar(0.5);
    rod.scale.y = p1.distanceTo(p2);
    rod.lookAt(p2); rod.rotateX(Math.PI / 2);
    dna.add(s1, s2, rod);
  }
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 3.6, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
  hit.position.y = 1.7;
  dna.add(hit);
  g.add(dna);
  const sp = { obj: dna, speed: 0.6, boost: 0, kind: 'dna' };
  spinners.push(sp);
  hit.userData.spinner = sp;
  clickables.push(hit);
}
const gears = [];
{
  // 齒輪傳動展示
  const a = Math.PI / 2;
  const g = new THREE.Group();
  g.position.set(Math.cos(a) * 11, 0, Math.sin(a) * 11);
  g.rotation.y = yawTo(Math.cos(a), Math.sin(a));
  const board = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.0, 0.2), metal);
  board.position.y = 2.2;
  const legs = [-1.6, 1.6].map((x) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.8, 0.5), metal); l.position.set(x, 0.4, 0); return l; });
  const edge = screenFrame(4.2, 3.0, NEON.cyan); edge.position.set(0, 2.2, 0.08);
  g.add(board, edge, ...legs);
  function gearGeo(teeth, r, depth) {
    const s = new THREE.Shape();
    const ri = r - 0.13;
    for (let i = 0; i < teeth * 4; i++) {
      const ang = (i / (teeth * 4)) * TAU;
      const rr = (i % 4 === 0 || i % 4 === 1) ? r : ri;
      i === 0 ? s.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr) : s.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    s.closePath();
    const hole = new THREE.Path(); hole.absarc(0, 0, r * 0.22, 0, TAU, true); s.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 16 });
    geo.translate(0, 0, -depth / 2);
    return geo;
  }
  const gm1 = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.9, roughness: 0.25 });
  const gm2 = new THREE.MeshStandardMaterial({ color: 0xb9c6d8, metalness: 0.9, roughness: 0.2 });
  const defs = [[18, 0.95, -0.85, 2.3, gm1, 1], [10, 0.56, 0.43, 2.75, gm2, -1.8], [14, 0.76, 1.12, 1.55, gm1, 1.8 * 10 / 14]];
  defs.forEach(([t, r, x, y, m, ratio], k) => {
    const gear = new THREE.Mesh(gearGeo(t, r, 0.16), m);
    gear.position.set(x, y, 0.22);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 12), NEON.cyan);
    axle.rotation.x = Math.PI / 2; axle.position.set(x, y, 0.22);
    g.add(gear, axle);
    gears.push({ gear, ratio, off: k * 0.13 });
  });
  scene.add(g);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3, 0.8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
  hit.position.y = 2.2;
  g.add(hit);
  const sp = { obj: null, speed: 1, boost: 0, kind: 'gears' };
  spinners.push(sp);
  hit.userData.spinner = sp;
  clickables.push(hit);
}

// ======================================================================
// 人物：學生、導覽機器人、無人機
// ======================================================================
const blobTex = (() => {
  const c = makeCanvas(64, 64), x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
const blobGeo = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);

const students = [];
const studentOpts = { panelCount: N, panelAngle };
function addStudent(opts) {
  const s = new Student({ ...studentOpts, ...opts });
  const blob = new THREE.Mesh(blobGeo, blobMat);
  blob.position.y = 0.015;
  s.group.add(blob);
  scene.add(s.group);
  students.push(s);
  return s;
}
const BROWSERS = isTouch ? 12 : 16;
for (let i = 0; i < BROWSERS; i++) addStudent({ theta: panelAngle(Math.floor((i / BROWSERS) * N)) + 0.02 });
// 圍觀中央全息投影
for (let i = 0; i < 4; i++) {
  const a = -Math.PI / 2 + (i - 1.5) * 0.32 + (i > 1 ? Math.PI : 0);
  const s = addStudent({ mode: 'watch' });
  s.group.position.set(Math.cos(a) * 8.3, 0, Math.sin(a) * 8.3);
  s.yaw = s.targetYaw = yawTo(-Math.cos(a), -Math.sin(a));
}
// 操作資訊站
kiosks.forEach((k, i) => {
  if (i % 2) return;
  const s = addStudent({ mode: 'kiosk' });
  s.group.position.set(Math.cos(k.a) * 16.15, 0, Math.sin(k.a) * 16.15);
  s.yaw = s.targetYaw = yawTo(-Math.cos(k.a), -Math.sin(k.a));
});

const robot = new Robot();
scene.add(robot.group);
const drones = [];
for (let i = 0; i < 6; i++) { const d = new Drone(i, 6); drones.push(d); scene.add(d.group); }

// ======================================================================
// 狀態 / 介面
// ======================================================================
const classCounts = {};
WORKS.forEach((w) => (classCounts[w.clsShort] = (classCounts[w.clsShort] || 0) + 1));
const gradeCounts = {};
WORKS.forEach((w) => (gradeCounts[w.grade] = (gradeCounts[w.grade] || 0) + 1));
const S = {
  t: 0,
  works: WORKS,
  featured: 0,
  progress: 0,
  visitors: 1200 + Math.floor(Math.random() * 300),
  classCount: Object.keys(classCounts).length,
  classStats: Object.entries(classCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
  gradeStats: ['高一', '高二', '高三', '其他'].filter((g) => gradeCounts[g]).map((g) => [g, gradeCounts[g]]),
  hist: { fps: Array(40).fill(60), power: Array(40).fill(42), holo: Array(40).fill(98) },
  temp: 24.6, humid: 55,
  thumbImages,
  spectrum: null, waveform: null, musicOn: false,
};
const ui = {
  auto: true, tour: false, elapsed: 0, focused: -1, viewer: false, hovered: -1, flying: false,
};

const midCache = new Map();
function loadMid(i) {
  if (midCache.has(i)) return midCache.get(i);
  const p = new Promise((res) => {
    loader.load(WORKS[i].mid, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, () => res(thumbTextures[i]));
  });
  midCache.set(i, p);
  if (midCache.size > 5) {
    const [k, old] = midCache.entries().next().value;
    midCache.delete(k);
    old.then((t) => { if (t !== thumbTextures[k] && holoUniforms.uA.value !== t && holoUniforms.uB.value !== t) t.dispose(); });
  }
  return p;
}

let holoTween;
let featureToken = 0;
async function setFeatured(i, opts = {}) {
  i = ((i % N) + N) % N;
  const token = ++featureToken;
  S.featured = i;
  ui.elapsed = 0;
  const w = WORKS[i];
  // HUD
  $('#now-no').textContent = `No.${w.no} · ${w.year}`;
  $('#now-name').textContent = w.name;
  $('#now-meta').textContent = `班級 ${w.clsLabel}　座號 ${w.seat}`;
  $('#now-topic').textContent = w.topic ? '主題：' + w.topic : '資訊圖表 · 自主學習成果';
  document.querySelectorAll('.card.active').forEach((c) => c.classList.remove('active'));
  const card = document.querySelector(`.card[data-i="${i}"]`);
  if (card) card.classList.add('active');
  drawInfoBand(w);
  // 精選標示
  const p = panels[i];
  p.float.add(highlight.fr);
  highlight.fr.scale.set(PANEL_W + 0.55, p.ph + 0.55, 1);
  highlight.fr.position.set(0, p.cy, 0.02);
  const top = PANEL_BASE + p.ph + 0.3;
  highlight.pillar.scale.set(1, HALL_H - top, 1);
  highlight.pillar.position.set(p.group.position.x, top + (HALL_H - top) / 2, p.group.position.z);
  highlight.ring.position.set(p.group.position.x, 0.03, p.group.position.z);
  gsap.fromTo(highlight.fr.scale, { x: (PANEL_W + 0.55) * 1.25, y: (p.ph + 0.55) * 1.25 }, { x: PANEL_W + 0.55, y: p.ph + 0.55, duration: 0.6, ease: 'back.out(2)' });

  if (opts.fly || ui.tour) focusPanel(i, opts.openViewer);
  if (ui.viewer) fillViewer(i);
  if (opts.sound !== false) music.sfx('whoosh');

  // 全息稜鏡轉場
  const tex = await Promise.race([loadMid(i), new Promise((r) => setTimeout(() => r(thumbTextures[i]), 1500))]);
  if (token !== featureToken) return;
  if (holoTween) holoTween.kill();
  if (!holoUniforms.uA.value) { holoUniforms.uA.value = holoUniforms.uB.value = tex; return; }
  holoUniforms.uA.value = holoUniforms.uMix.value > 0.5 ? holoUniforms.uB.value : holoUniforms.uA.value;
  holoUniforms.uB.value = tex;
  holoUniforms.uMix.value = 0;
  holoTween = gsap.to(holoUniforms.uMix, { value: 1, duration: 1.4, ease: 'power2.inOut', onComplete: () => { holoUniforms.uA.value = tex; holoUniforms.uMix.value = 0; } });
}

function flyTo(pos, target, dur = 1.8, done) {
  ui.flying = true;
  controls.enabled = false;
  gsap.killTweensOf(camera.position); gsap.killTweensOf(controls.target);
  gsap.to(controls.target, { x: target.x, y: target.y, z: target.z, duration: dur, ease: 'power3.inOut' });
  gsap.to(camera.position, {
    x: pos.x, y: pos.y, z: pos.z, duration: dur, ease: 'power3.inOut',
    onComplete: () => { ui.flying = false; controls.enabled = true; done && done(); },
  });
}

function focusPanel(i, openViewer = false) {
  const p = panels[i];
  const a = p.a;
  const vf = THREE.MathUtils.degToRad(camera.fov / 2);
  const dV = 1.85 / Math.tan(vf);
  const dH = 1.15 / (Math.tan(vf) * camera.aspect);
  const dist = Math.max(dV, dH) * 1.08;
  const ty = (PANEL_BASE - 0.55 + PANEL_BASE + p.ph) / 2;
  const target = new THREE.Vector3(Math.cos(a) * RING_R, ty, Math.sin(a) * RING_R);
  const pos = new THREE.Vector3(Math.cos(a) * (RING_R - dist), ty + 0.35, Math.sin(a) * (RING_R - dist));
  ui.focused = i;
  flyTo(pos, target, 1.7, () => { if (openViewer) openViewerFor(i); });
}

function goHome() {
  closeViewer();
  setTour(false);
  ui.focused = -1;
  const o = overview();
  flyTo(o.pos, o.target, 2.0);
  music.sfx('click');
}

function setAuto(v) {
  ui.auto = v;
  const b = document.querySelector('[data-act="auto"]');
  b.classList.toggle('on', v);
  b.querySelector('.ic').textContent = v ? '⏸' : '▶';
  $('#now-mode').textContent = ui.tour ? '鏡頭導覽 · 自動展示' : v ? '全息投影 · 自動展示' : '全息投影 · 手動瀏覽';
}
function setTour(v) {
  ui.tour = v;
  document.querySelector('[data-act="tour"]').classList.toggle('on', v);
  if (v) { setAuto(true); focusPanel(S.featured); } else setAuto(ui.auto);
}

// 檢視器
function fillViewer(i) {
  const w = WORKS[i];
  const img = $('#viewer-img');
  img.src = w.mid;
  const full = new Image();
  full.onload = () => { if (S.featured === i || ui.viewerIndex === i) img.src = full.src; };
  full.src = w.src;
  ui.viewerIndex = i;
  img.alt = `${w.name} 的作品`;
  $('#viewer-no').textContent = `No.${w.no}`;
  $('#viewer-name').textContent = w.name;
  $('#viewer-year').textContent = w.year;
  $('#viewer-class').textContent = w.clsLabel;
  $('#viewer-seat').textContent = w.seatLabel;
  $('#viewer-topic').textContent = w.topic || '資訊圖表 · 自主學習成果';
  $('#viewer-open').href = w.src;
}
function openViewerFor(i) {
  fillViewer(i);
  ui.viewer = true;
  $('#viewer').classList.add('open');
  music.sfx('chime');
}
function closeViewer() {
  ui.viewer = false;
  $('#viewer').classList.remove('open');
}

// 作品列表
function buildList() {
  const grid = $('#list-grid');
  $('#list-count').textContent = `${N} 件`;
  grid.innerHTML = WORKS.map((w, i) => `
    <div class="card" data-i="${i}">
      <img loading="lazy" src="${w.thumb}" alt="">
      <div class="c-info"><div class="c-no">No.${w.no}</div><div class="c-name">${w.name}</div><div class="c-cls">${w.clsShort}・${w.seat}號</div></div>
    </div>`).join('');
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('.card');
    if (!c) return;
    const i = +c.dataset.i;
    $('#list-drawer').classList.remove('open');
    setAuto(false);
    setFeatured(i, { fly: true, openViewer: true });
  });
  $('#list-search').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    grid.querySelectorAll('.card').forEach((c) => {
      c.style.display = !q || WORKS[+c.dataset.i].search.includes(q) ? '' : 'none';
    });
  });
}

// 工具列
$('#toolbar').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const act = b.dataset.act;
  music.sfx('click');
  if (act === 'prev') { setAuto(false); setFeatured(S.featured - 1, { fly: ui.focused >= 0 }); }
  if (act === 'next') { setAuto(false); setFeatured(S.featured + 1, { fly: ui.focused >= 0 }); }
  if (act === 'auto') setAuto(!ui.auto);
  if (act === 'tour') setTour(!ui.tour);
  if (act === 'home') goHome();
  if (act === 'list') $('#list-drawer').classList.toggle('open');
  if (act === 'music') {
    const on = await music.toggle();
    b.classList.toggle('on', on);
    S.musicOn = on;
  }
});
document.querySelector('[data-close="list"]').addEventListener('click', () => $('#list-drawer').classList.remove('open'));
$('#viewer').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (e.target.id === 'viewer') { closeViewer(); return; }
  if (!b) return;
  if (b.dataset.act === 'vclose') closeViewer();
  if (b.dataset.act === 'vprev') { setAuto(false); setFeatured(S.featured - 1, { fly: true }); fillViewer(S.featured); }
  if (b.dataset.act === 'vnext') { setAuto(false); setFeatured(S.featured + 1, { fly: true }); fillViewer(S.featured); }
});
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowRight') { setAuto(false); setFeatured(S.featured + 1, { fly: ui.focused >= 0 }); }
  else if (e.key === 'ArrowLeft') { setAuto(false); setFeatured(S.featured - 1, { fly: ui.focused >= 0 }); }
  else if (e.key === ' ') { e.preventDefault(); setAuto(!ui.auto); }
  else if (e.key === 'Escape') { if (ui.viewer) closeViewer(); else goHome(); }
});
controls.addEventListener('start', () => { if (ui.tour && !ui.flying) setTour(false); });

// ======================================================================
// 對話泡泡
// ======================================================================
const bubbles = [];
function say(target, html, cls = '', dur = 3.6) {
  const old = bubbles.find((b) => b.target === target);
  if (old) { old.el.remove(); bubbles.splice(bubbles.indexOf(old), 1); }
  const el = document.createElement('div');
  el.className = 'bubble ' + cls;
  el.innerHTML = html;
  $('#bubbles').appendChild(el);
  bubbles.push({ el, target, until: S.t + dur });
}
const v3 = new THREE.Vector3();
function updateBubbles() {
  for (let k = bubbles.length - 1; k >= 0; k--) {
    const b = bubbles[k];
    if (S.t > b.until) { b.el.remove(); bubbles.splice(k, 1); continue; }
    b.target.headWorldPos(v3);
    const dist = v3.distanceTo(camera.position);
    v3.project(camera);
    const vis = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 && dist < 40;
    b.el.style.display = vis ? '' : 'none';
    if (vis) {
      b.el.style.left = ((v3.x + 1) / 2) * innerWidth + 'px';
      b.el.style.top = ((1 - v3.y) / 2) * innerHeight + 'px';
      b.el.style.opacity = Math.min(1, (b.until - S.t) * 2);
    }
  }
}
const LINES_WORK = [
  (w) => `<b>${w.name}</b> 的資訊圖表配色好舒服！`,
  (w) => `No.${w.no} 的版面設計好專業 👍`,
  (w) => w.topic ? `「${w.topic.slice(0, 14)}」這個主題好有趣！` : `${w.name} 的數據整理得好清楚！`,
  (w) => `原來 ${w.clsShort} 也有這麼厲害的作品！`,
  (w) => `我也想做跟 <b>${w.name}</b> 一樣的主題～`,
  () => '這張圖表的重點一目了然耶！',
  () => '全息投影看起來好立體喔！',
];
const LINES_FREE = ['哇～這個展覽館好未來感！', '中央的全息投影好酷！', '那台無人機在拍我們嗎？', '我們去看下一件作品吧！', '這裡的音樂好放鬆～', '嗨！你也來看展嗎？😄'];
function studentTalk(s) {
  const w = s.viewing >= 0 ? WORKS[s.viewing] : null;
  const html = w && Math.random() < 0.85 ? LINES_WORK[Math.floor(Math.random() * LINES_WORK.length)](w) : LINES_FREE[Math.floor(Math.random() * LINES_FREE.length)];
  say(s, html);
}

// ======================================================================
// 點擊 / 滑鼠移入
// ======================================================================
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downPos = null;
const pickTargets = () => [...panelHits, ...students.map((s) => s.hit), robot.hit, ...drones.map((d) => d.hit), ...clickables, ...prism.children.filter((c) => c.userData.prism)];
function pick(cx, cy) {
  ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(pickTargets(), false);
  return hits[0]?.object || null;
}
canvas.addEventListener('pointerdown', (e) => { downPos = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (e) => {
  if (!downPos) return;
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  const dt = performance.now() - downPos.t;
  downPos = null;
  if (moved > 8 || dt > 600) return;
  const o = pick(e.clientX, e.clientY);
  if (!o) return;
  const u = o.userData;
  if (u.panelIndex !== undefined) {
    setAuto(false); setTour(false);
    if (ui.focused === u.panelIndex && !ui.flying) openViewerFor(u.panelIndex);
    else setFeatured(u.panelIndex, { fly: true, openViewer: true });
  } else if (u.student) {
    u.student.react(); studentTalk(u.student); music.sfx('chime');
  } else if (u.robot) {
    robot.react(); music.sfx('robot');
    const w = WORKS[S.featured];
    const tips = [
      `歡迎光臨！我是導覽機器人 <b>NOVA</b> 🤖 本館共展出 ${N} 件資訊圖表作品。`,
      `目前中央全息投影正在展示 No.${w.no} <b>${w.name}</b>（${w.clsShort}）的作品！`,
      '小提示：點擊任一懸浮螢幕，就能放大欣賞作品喔！',
      '按下「導覽」按鈕，我會帶你的鏡頭逐一參觀每件作品～',
    ];
    say(robot, tips[(robot.tipIndex = ((robot.tipIndex ?? -1) + 1) % tips.length)], 'robot', 5);
  } else if (u.drone) {
    u.drone.react(); music.sfx('whoosh');
  } else if (u.spinner) {
    u.spinner.boost = 6; music.sfx('whoosh');
  } else if (u.prism) {
    openViewerFor(S.featured);
  }
});
let hoverT = 0;
canvas.addEventListener('pointermove', (e) => {
  if (isTouch || e.buttons) return;
  const now = performance.now();
  if (now - hoverT < 50) return;
  hoverT = now;
  const o = pick(e.clientX, e.clientY);
  const tip = $('#tooltip');
  let idx = -1, text = '';
  if (o) {
    const u = o.userData;
    if (u.panelIndex !== undefined) { idx = u.panelIndex; const w = WORKS[idx]; text = `No.${w.no}　${w.name}　${w.clsShort}・${w.seat}號`; }
    else if (u.student) text = '👋 點我打招呼';
    else if (u.robot) text = '🤖 導覽機器人 NOVA';
    else if (u.drone) text = '🚁 點我翻滾';
    else if (u.spinner) text = '⚙️ 點我加速運轉';
    else if (u.prism) text = '🔍 點擊放大目前展示作品';
  }
  if (idx !== ui.hovered) { if (idx >= 0) music.sfx('hover'); ui.hovered = idx; }
  canvas.style.cursor = o ? 'pointer' : '';
  tip.classList.toggle('show', !!text);
  if (text) { tip.textContent = text; tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; }
});

// ======================================================================
// 視窗尺寸
// ======================================================================
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  bloom.setSize(innerWidth, innerHeight);
});

// ======================================================================
// 動畫主迴圈
// ======================================================================
const clock = new THREE.Clock();
let fpsFrames = 0, fpsTime = 0, chatterT = 4, visitorT = 0;
const camR = new THREE.Vector3();
function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = (S.t += dt);

  animatedUniforms.forEach((u) => (u.value = t));
  holoUniforms.uTime.value = t;

  // 自動播放
  if (ui.auto && !ui.viewer) {
    ui.elapsed += dt;
    if (ui.elapsed >= AUTO_INTERVAL) setFeatured(S.featured + 1);
  }
  S.progress = Math.min(1, ui.elapsed / AUTO_INTERVAL);
  $('#now-bar').style.width = (ui.auto ? S.progress * 100 : 0) + '%';

  // 展板浮動 / 懸停
  panels.forEach((p, i) => {
    const target = i === ui.hovered ? 1 : 0;
    p.hover += (target - p.hover) * Math.min(1, dt * 10);
    p.float.position.y = Math.sin(t * 0.9 + p.phase) * 0.05;
    const s = 1 + p.hover * 0.05 + (i === S.featured ? 0.03 : 0);
    p.float.scale.setScalar(s);
    p.frame.material = p.hover > 0.5 ? frameHoverMat : frameMat;
  });
  highlight.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.08);

  // 中央舞台
  prism.rotation.y += dt * 0.18;
  prism.position.y = 5.5 + Math.sin(t * 0.8) * 0.08;
  gyro.forEach((g, k) => g.t.rotateOnAxis(g.ax, dt * (0.4 + k * 0.15)));
  infoBand.rotation.y -= dt * 0.12;
  {
    const pos = columnParticles.geometry.attributes.position, sp = columnParticles.userData.speed;
    for (let k = 0; k < sp.length; k++) {
      let y = pos.getY(k) + sp[k] * dt;
      if (y > 10.6) y = 1;
      pos.setY(k, y);
    }
    pos.needsUpdate = true;
    columnParticles.rotation.y += dt * 0.25;
  }
  robotArms.forEach((r) => {
    r.yawG.rotation.y = r.baseYaw + Math.sin(t * 0.5 + r.ph) * 0.9;
    r.sh.rotation.x = -0.35 + Math.sin(t * 0.7 + r.ph) * 0.35;
    r.el.rotation.x = 0.9 + Math.sin(t * 0.9 + r.ph) * 0.45;
    r.wr.rotation.y += dt * 3;
  });
  ceiling.rotation.y += dt * 0.03;
  dust.rotation.y += dt * 0.01;
  dust.position.y = Math.sin(t * 0.2) * 0.3;
  ticker.update(dt);

  // 柱燈色彩循環
  pillarLeds.forEach((l) => l.m.color.setHSL((t * 0.04 + l.off) % 1, 0.9, 0.55).multiplyScalar(2.4));

  // 搖頭燈
  movers.forEach((m) => {
    const a = m.a + Math.sin(t * 0.25 + m.phase) * 0.9;
    const r = 18 + Math.sin(t * 0.37 + m.phase) * 8;
    m.light.target.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    m.light.target.updateMatrixWorld();
    m.cone.lookAt(m.light.target.position);
    const len = m.light.position.distanceTo(m.light.target.position);
    const rad = Math.tan(m.light.angle) * len * 0.8;
    m.cone.scale.set(rad, rad, len);
    m.housing.lookAt(m.light.target.position);
    m.housing.rotateX(Math.PI / 2);
  });

  // 科技展品
  spinners.forEach((s) => {
    s.boost = Math.max(0, s.boost - dt * 2.5);
    const sp = s.speed * (1 + s.boost);
    if (s.kind === 'globe') {
      s.obj.rotation.y += dt * sp;
      const ang = t * 1.2 * (1 + s.boost * 0.5);
      s.sat.position.set(Math.cos(ang) * 1.45, Math.sin(ang) * 1.45 * Math.cos(Math.PI / 2.4), Math.sin(ang) * 1.45 * Math.sin(Math.PI / 2.4) * -1);
      s.obj.position.y = 2.3 + Math.sin(t) * 0.08;
    } else if (s.kind === 'dna') s.obj.rotation.y += dt * sp;
    else if (s.kind === 'gears') { s.angle = (s.angle || 0) + dt * 0.6 * (1 + s.boost); gears.forEach((g) => (g.gear.rotation.z = s.angle * g.ratio + g.off)); }
  });

  // 人物
  students.forEach((s) => s.update(dt, t));
  robot.update(dt, t);
  drones.forEach((d) => d.update(dt, t));
  chatterT -= dt;
  if (chatterT <= 0) {
    chatterT = 5 + Math.random() * 5;
    const cands = students.filter((s) => s.mode === 'browse' && s.state === 'view' && !bubbles.find((b) => b.target === s));
    if (cands.length) studentTalk(cands[Math.floor(Math.random() * cands.length)]);
  }
  updateBubbles();

  // 儀表板資料
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 1) {
    const fps = fpsFrames / fpsTime; fpsFrames = 0; fpsTime = 0;
    const push = (arr, v) => { arr.push(v); arr.shift(); };
    push(S.hist.fps, fps);
    push(S.hist.power, 38 + Math.sin(t * 0.3) * 6 + Math.random() * 4);
    push(S.hist.holo, 94 + Math.random() * 5);
    S.temp = 24.3 + Math.sin(t * 0.05) * 0.6 + Math.random() * 0.1;
    S.humid = 54 + Math.sin(t * 0.07) * 3;
  }
  visitorT -= dt;
  if (visitorT <= 0) { visitorT = 1.5 + Math.random() * 3; S.visitors += 1 + Math.floor(Math.random() * 3); $('#stat-visitors').textContent = S.visitors; }
  S.musicOn = music.playing;
  S.spectrum = music.spectrum();
  S.waveform = music.waveform();
  dashboards.forEach((d) => d.update(t, S));

  // 鏡頭範圍限制
  controls.update();
  if (!ui.flying) {
    const cp = camera.position;
    const rr = Math.hypot(cp.x, cp.z);
    if (rr > 34.5) { cp.x *= 34.5 / rr; cp.z *= 34.5 / rr; }
    cp.y = THREE.MathUtils.clamp(cp.y, 0.5, 18);
    const tg = controls.target;
    const tr = Math.hypot(tg.x, tg.z);
    if (tr > 30) { tg.x *= 30 / tr; tg.z *= 30 / tr; }
    tg.y = THREE.MathUtils.clamp(tg.y, 0, 12);
  }

  if (SIM) gsap.updateRoot(performance.now() / 1000);
  composer.render();
  raf(tick);
}

// 時鐘
setInterval(() => { $('#stat-clock').textContent = new Date().toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' }); }, 1000);

// ======================================================================
// 載入流程
// ======================================================================
async function boot() {
  const bar = $('#load-bar'), txt = $('#load-text');
  try {
    const fontLoad = Promise.all([document.fonts.load(`900 40px "Noto Sans TC"`), document.fonts.load(`700 40px "Orbitron"`)]);
    await Promise.race([fontLoad, new Promise((r) => setTimeout(r, 3000))]);
  } catch (e) { /* 字型載入失敗則使用系統字型 */ }
  txt.textContent = '建構展館結構…';
  buildPanels();
  buildList();
  $('#stat-works').textContent = N;
  $('#stat-visitors').textContent = S.visitors;

  let done = 0;
  await Promise.all(WORKS.map((w, i) => new Promise((res) => {
    loader.load(w.thumb, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      thumbTextures[i] = t;
      thumbImages[i] = t.image;
      panels[i].img.material.map = t;
      panels[i].img.material.needsUpdate = true;
      done++;
      bar.style.width = (done / N) * 100 + '%';
      txt.textContent = `載入展品影像 ${done} / ${N}`;
      res();
    }, undefined, () => { done++; res(); });
  })));
  await setFeatured(0, { sound: false });
  // 預先編譯著色器
  renderer.compile(scene, camera);
  txt.textContent = `全息系統就緒 · 共 ${N} 件作品`;
  $('#btn-enter').disabled = $('#btn-enter-mute').disabled = false;
  raf(tick);
}

async function enter(withMusic) {
  $('#intro').classList.add('gone');
  ['#hud-top', '#now-card', '#toolbar', '#hint'].forEach((s) => $(s).classList.remove('hidden'));
  const hint = $('#hint');
  hint.textContent = isTouch ? '單指旋轉 · 雙指縮放 · 點擊作品放大' : '拖曳旋轉 · 滾輪縮放 · 右鍵平移 · 點擊作品放大';
  setTimeout(() => hint.classList.add('hidden'), 6000);
  const o = overview();
  flyTo(o.pos, o.target, 3.2);
  if (withMusic) {
    try {
      await music.play();
      document.querySelector('[data-act="music"]').classList.add('on');
    } catch (e) { console.warn('音訊無法啟動', e); }
  }
  setTimeout(() => say(robot, `歡迎來到 <b>114年度 未來科技展覽館</b>！點擊我可以聽導覽喔 🤖`, 'robot', 6), 3400);
}
$('#btn-enter').addEventListener('click', () => enter(true));
$('#btn-enter-mute').addEventListener('click', () => enter(false));

boot();
if (SIM) window.__expo = { renderer, composer, scene, S, ui, camera, controls, setFeatured, focusPanel, goHome, students, enter };

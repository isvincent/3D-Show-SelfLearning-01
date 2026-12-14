// 看展的學生、導覽機器人、無人機
import * as THREE from 'three';
import gsap from 'gsap';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const SKIN = [0xf1c9a5, 0xe8b894, 0xd9a47c, 0xf5d3b8];
const HAIR = [0x111111, 0x1d1410, 0x2b1d14, 0x3a2a1e];
const SHIRT = [0xf4f7fb, 0xeef3fa, 0xdfe8f5];
const BOTTOM = [0x1c2a4a, 0x22305a, 0x1a1f33];
const JACKET = [0x1f4fa8, 0x2a62c9, 0x8a1f3d, 0x2d2d38];

const matCache = new Map();
function mat(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.05, ...opts }));
  return matCache.get(k);
}
const G = {
  limb: new THREE.CapsuleGeometry(0.06, 0.42, 4, 8),
  leg: new THREE.CapsuleGeometry(0.075, 0.62, 4, 8),
  torso: new THREE.CapsuleGeometry(0.17, 0.34, 6, 12),
  head: new THREE.SphereGeometry(0.125, 20, 16),
  hair: new THREE.SphereGeometry(0.135, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
  eye: new THREE.SphereGeometry(0.016, 8, 6),
  skirt: new THREE.CylinderGeometry(0.17, 0.26, 0.36, 16, 1, true),
  bag: new THREE.BoxGeometry(0.28, 0.34, 0.12),
  pony: new THREE.CapsuleGeometry(0.045, 0.16, 4, 8),
  shoe: new THREE.BoxGeometry(0.1, 0.07, 0.2),
  hit: new THREE.CylinderGeometry(0.32, 0.32, 1.8, 8),
};
const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

export class Student {
  constructor(opts) {
    this.opts = opts;
    this.girl = Math.random() < 0.5;
    this.height = this.girl ? rand(0.93, 1.0) : rand(0.98, 1.08);
    this.group = new THREE.Group();
    this.build();
    this.mode = opts.mode || 'browse'; // browse | watch | kiosk
    this.r = opts.r ?? rand(23.4, 24.9);
    this.theta = opts.theta ?? rand(0, Math.PI * 2);
    this.speed = rand(0.9, 1.35);
    this.state = 'idle';
    this.timer = rand(0.5, 3);
    this.walkPhase = rand(0, 10);
    this.yaw = 0;
    this.targetYaw = 0;
    this.viewing = -1;
    this.busy = false;
    this.place();
  }

  build() {
    const g = this.group;
    const s = this.height;
    const skin = mat(pick(SKIN));
    const hair = mat(pick(HAIR), { roughness: 0.9 });
    const hasJacket = Math.random() < 0.35;
    const shirt = mat(hasJacket ? pick(JACKET) : pick(SHIRT));
    const bottom = mat(pick(BOTTOM));
    const shoe = mat(0x15151a);

    this.body = new THREE.Group();
    g.add(this.body);
    this.body.scale.setScalar(s);

    const hipY = 0.82;
    // 腿
    this.legs = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.09, hipY, 0);
      const leg = new THREE.Mesh(G.leg, this.girl ? skin : bottom);
      leg.position.y = -0.38;
      const sh = new THREE.Mesh(G.shoe, shoe);
      sh.position.set(0, -0.78, 0.04);
      pivot.add(leg, sh);
      this.body.add(pivot);
      return pivot;
    });
    if (this.girl) {
      const skirt = new THREE.Mesh(G.skirt, bottom);
      skirt.position.y = hipY - 0.1;
      this.body.add(skirt);
    }
    // 軀幹
    this.torso = new THREE.Group();
    this.torso.position.y = hipY;
    this.body.add(this.torso);
    const torso = new THREE.Mesh(G.torso, shirt);
    torso.scale.set(1, 1, 0.68);
    torso.position.y = 0.3;
    this.torso.add(torso);
    if (Math.random() < 0.5) {
      const bag = new THREE.Mesh(G.bag, mat(pick([0x222a3a, 0x3b2a5a, 0x1f5c4a, 0x5a2a2a])));
      bag.position.set(0, 0.32, -0.17);
      this.torso.add(bag);
    }
    // 手臂
    this.arms = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.22, 0.55, 0);
      const arm = new THREE.Mesh(G.limb, shirt);
      arm.position.y = -0.25;
      const hand = new THREE.Mesh(G.eye, skin);
      hand.scale.setScalar(3.2);
      hand.position.y = -0.52;
      pivot.add(arm, hand);
      pivot.rotation.z = side * 0.08;
      this.torso.add(pivot);
      return pivot;
    });
    // 頭
    this.head = new THREE.Group();
    this.head.position.y = 0.78;
    this.torso.add(this.head);
    const head = new THREE.Mesh(G.head, skin);
    const hr = new THREE.Mesh(G.hair, hair);
    hr.position.set(0, 0.01, -0.012);
    hr.rotation.x = -0.25;
    this.head.add(head, hr);
    if (this.girl) {
      const p = new THREE.Mesh(G.pony, hair);
      p.position.set(0, -0.02, -0.14);
      p.rotation.x = 0.35;
      this.head.add(p);
      const back = new THREE.Mesh(G.hair, hair);
      back.geometry = G.head;
      back.scale.set(1.1, 1.3, 0.85);
      back.position.set(0, -0.06, -0.05);
      this.head.add(back);
    }
    [-1, 1].forEach((side) => {
      const e = new THREE.Mesh(G.eye, mat(0x0a0a0a));
      e.position.set(side * 0.045, 0.01, 0.112);
      this.head.add(e);
    });
    // 點擊判定
    const hit = new THREE.Mesh(G.hit, hitMat);
    hit.position.y = 0.9;
    hit.userData.student = this;
    g.add(hit);
    this.hit = hit;
    g.traverse((o) => { if (o.isMesh && o !== hit) { o.castShadow = true; } });
  }

  place() {
    if (this.mode === 'browse') {
      this.group.position.set(Math.cos(this.theta) * this.r, 0, Math.sin(this.theta) * this.r);
    }
  }

  chooseTarget() {
    const { panelCount, panelAngle } = this.opts;
    let k;
    const cur = this.viewing >= 0 ? this.viewing : Math.round(wrapAngle(this.theta + Math.PI / 2) / (Math.PI * 2 / panelCount) + panelCount) % panelCount;
    if (Math.random() < 0.8) k = (cur + (Math.random() < 0.5 ? -1 : 1) * Math.ceil(rand(0.01, 4)) + panelCount) % panelCount;
    else k = Math.floor(Math.random() * panelCount);
    this.targetIndex = k;
    this.targetTheta = panelAngle(k) + rand(-0.035, 0.035);
    this.state = 'walk';
  }

  update(dt, t) {
    const g = this.group;
    if (this.mode === 'browse') this.updateBrowse(dt, t);
    else this.updateIdle(dt, t);
    // 轉向平滑
    const d = wrapAngle(this.targetYaw - this.yaw);
    this.yaw += d * Math.min(1, dt * 6);
    g.rotation.y = this.yaw;
  }

  updateBrowse(dt, t) {
    if (this.busy) { this.animIdle(dt, t); return; }
    if (this.state === 'idle' || this.state === 'view') {
      this.timer -= dt;
      this.animIdle(dt, t);
      if (this.timer <= 0) this.chooseTarget();
    } else if (this.state === 'walk') {
      const d = wrapAngle(this.targetTheta - this.theta);
      const step = (this.speed * dt) / this.r;
      const dir = Math.sign(d) || 1;
      if (Math.abs(d) <= step) {
        this.theta = this.targetTheta;
        this.state = 'view';
        this.viewing = this.targetIndex;
        this.timer = rand(5, 13);
        this.pointAt = Math.random() < 0.45 ? rand(1, 3) : -1;
        this.targetYaw = Math.atan2(Math.cos(this.theta), Math.sin(this.theta));
      } else {
        this.theta += dir * step;
        this.targetYaw = Math.atan2(-Math.sin(this.theta) * dir, Math.cos(this.theta) * dir);
        this.viewing = -1;
      }
      this.place();
      this.animWalk(dt);
    }
  }

  updateIdle(dt, t) {
    this.animIdle(dt, t);
    if (this.mode === 'kiosk') {
      this.arms[1].rotation.x = -1.0 + Math.sin(t * 3 + this.walkPhase) * 0.12;
    }
  }

  animWalk(dt) {
    this.walkPhase += dt * this.speed * 6.2;
    const s = Math.sin(this.walkPhase);
    this.legs[0].rotation.x = s * 0.5;
    this.legs[1].rotation.x = -s * 0.5;
    this.arms[0].rotation.x = -s * 0.45;
    this.arms[1].rotation.x = s * 0.45;
    this.body.position.y = Math.abs(Math.cos(this.walkPhase)) * 0.035;
    this.head.rotation.set(0, 0, 0);
  }

  animIdle(dt, t) {
    const k = Math.min(1, dt * 5);
    this.legs[0].rotation.x *= 1 - k;
    this.legs[1].rotation.x *= 1 - k;
    this.body.position.y *= 1 - k;
    const ph = this.walkPhase;
    // 呼吸與東張西望
    this.torso.scale.y = 1 + Math.sin(t * 2 + ph) * 0.008;
    this.head.rotation.y = Math.sin(t * 0.5 + ph) * 0.35;
    this.head.rotation.x = -0.12 + Math.sin(t * 0.37 + ph * 2) * 0.08;
    if (this.busy) return;
    if (this.state === 'view' && this.pointAt > 0) {
      this.pointAt -= dt;
      this.arms[1].rotation.x += (-1.35 - this.arms[1].rotation.x) * k;
    } else if (this.mode !== 'kiosk') {
      this.arms[1].rotation.x += (Math.sin(t * 1.3 + ph) * 0.05 - this.arms[1].rotation.x) * k;
    }
    this.arms[0].rotation.x += (Math.sin(t * 1.1 + ph) * 0.05 - this.arms[0].rotation.x) * k;
  }

  // 互動：揮手、跳一下
  react() {
    if (this.busy) return;
    this.busy = true;
    const arm = this.arms[1];
    const tl = gsap.timeline({ onComplete: () => { this.busy = false; } });
    tl.to(this.body.position, { y: 0.22, duration: 0.18, ease: 'power2.out' })
      .to(this.body.position, { y: 0, duration: 0.25, ease: 'bounce.out' })
      .to(arm.rotation, { x: -2.6, z: 0.4, duration: 0.25 }, 0)
      .to(arm.rotation, { z: -0.1, duration: 0.18, yoyo: true, repeat: 5, ease: 'sine.inOut' }, 0.25)
      .to(arm.rotation, { x: 0, z: 0.08, duration: 0.35 }, '>');
  }

  headWorldPos(v) {
    return this.head.getWorldPosition(v).add(new THREE.Vector3(0, 0.38, 0));
  }
}

// ---------------- 導覽機器人 ----------------
export class Robot {
  constructor() {
    this.group = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xeef4ff, roughness: 0.25, metalness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0a1020, roughness: 0.2, metalness: 0.6 });
    this.glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 3.0), toneMapped: false });
    this.body = new THREE.Group();
    this.group.add(this.body);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.55, 8, 20), white);
    torso.position.y = 1.05;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.03, 8, 40), this.glow);
    belt.rotation.x = Math.PI / 2; belt.position.y = 0.95;
    const chest = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), this.glow);
    chest.position.set(0, 1.18, 0.425);
    this.head = new THREE.Group();
    this.head.position.y = 1.85;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 28, 20), white);
    head.scale.set(1.15, 0.9, 1);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.3, 28, 16, Math.PI / 2 - 0.9, 1.8, 1.0, 1.0), dark);
    visor.scale.set(1.2, 0.95, 1.08);
    visor.rotation.y = 0;
    this.eyes = [-1, 1].map((s) => {
      const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.05, 4, 8), this.glow);
      e.position.set(s * 0.11, 0.02, 0.33);
      this.head.add(e);
      return e;
    });
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.25), dark);
    ant.position.y = 0.38;
    const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), this.glow);
    antTip.position.y = 0.52;
    this.head.add(head, visor, ant, antTip);
    this.arms = [-1, 1].map((s) => {
      const p = new THREE.Group();
      p.position.set(s * 0.5, 1.35, 0);
      const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.45, 4, 10), white);
      a.position.y = -0.3;
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), dark);
      h.position.y = -0.6;
      p.add(a, h);
      p.rotation.z = s * 0.25;
      this.body.add(p);
      return p;
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.25, 32), dark);
    base.position.y = 0.42;
    this.hover = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.035, 8, 48), this.glow);
    this.hover.rotation.x = Math.PI / 2; this.hover.position.y = 0.18;
    this.body.add(torso, belt, chest, this.head, base);
    this.group.add(this.hover);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 2.4, 8), hitMat);
    hit.position.y = 1.2;
    hit.userData.robot = this;
    this.group.add(hit);
    this.hit = hit;
    this.group.traverse((o) => { if (o.isMesh && o !== hit) o.castShadow = true; });
    this.theta = 0;
    this.r = 17.5;
    this.busy = false;
  }

  update(dt, t) {
    if (!this.busy) this.theta += dt * 0.045;
    const x = Math.cos(this.theta) * this.r, z = Math.sin(this.theta) * this.r;
    this.group.position.set(x, 0, z);
    if (!this.busy) this.group.rotation.y = Math.atan2(-Math.sin(this.theta), Math.cos(this.theta));
    this.body.position.y = 0.12 + Math.sin(t * 2) * 0.06;
    this.head.rotation.y = Math.sin(t * 0.8) * 0.6;
    this.hover.scale.setScalar(1 + Math.sin(t * 6) * 0.06);
    const blink = (t % 3.3) < 0.12 ? 0.1 : 1;
    this.eyes.forEach((e) => (e.scale.y = blink));
    this.arms[0].rotation.x = Math.sin(t * 1.6) * 0.25;
    if (!this.busy) this.arms[1].rotation.x = -Math.sin(t * 1.6) * 0.25;
  }

  react() {
    if (this.busy) return;
    this.busy = true;
    const tl = gsap.timeline({ onComplete: () => { this.busy = false; } });
    tl.to(this.group.rotation, { y: '+=' + Math.PI * 2, duration: 1.1, ease: 'power2.inOut' })
      .to(this.arms[1].rotation, { x: -2.8, duration: 0.3 }, 0.2)
      .to(this.arms[1].rotation, { z: -0.6, duration: 0.2, yoyo: true, repeat: 5 }, 0.5)
      .to(this.arms[1].rotation, { x: 0, z: 0.25, duration: 0.4 }, '+=0.6');
  }

  headWorldPos(v) {
    return this.head.getWorldPosition(v).add(new THREE.Vector3(0, 0.75, 0));
  }
}

// ---------------- 無人機 ----------------
export class Drone {
  constructor(i, n) {
    this.group = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a2133, roughness: 0.3, metalness: 0.7 });
    const hue = [0.52, 0.85, 0.12, 0.45, 0.62, 0.95][i % 6];
    const c = new THREE.Color().setHSL(hue, 1, 0.55).multiplyScalar(3);
    this.led = new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false });
    this.ledBase = c.clone();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), dark);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.led);
    dome.position.y = 0.06;
    this.group.add(body, dome);
    this.rotors = [];
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.06), dark);
      arm.position.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
      arm.rotation.y = -a;
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.01, 0.05), new THREE.MeshBasicMaterial({ color: 0x99bbdd, transparent: true, opacity: 0.6 }));
      rotor.position.set(Math.cos(a) * 0.5, 0.06, Math.sin(a) * 0.5);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 6, 24), this.led);
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(rotor.position);
      this.group.add(arm, rotor, ring);
      this.rotors.push(rotor);
    }
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), hitMat);
    hit.userData.drone = this;
    this.group.add(hit);
    this.hit = hit;
    this.phase = (i / n) * Math.PI * 2;
    this.rad = 9 + (i % 3) * 4.5;
    this.h = 8.5 + (i % 3) * 1.4;
    this.speed = (0.12 + (i % 2) * 0.05) * (i % 2 ? -1 : 1);
    this.busy = false;
  }
  update(dt, t) {
    const a = this.phase + t * this.speed;
    const r = this.rad + Math.sin(t * 0.4 + this.phase) * 1.5;
    this.group.position.set(Math.cos(a) * r, this.h + Math.sin(t * 1.3 + this.phase) * 0.5, Math.sin(a) * r);
    if (!this.busy) {
      this.group.rotation.y = -a + (this.speed > 0 ? 0 : Math.PI);
      this.group.rotation.z = Math.sin(t * 0.8 + this.phase) * 0.08;
    }
    this.rotors.forEach((ro, k) => (ro.rotation.y += dt * 40 * (k % 2 ? 1 : -1)));
    this.led.color.copy(this.ledBase);
    if ((t * 2 + this.phase) % 1 < 0.15) this.led.color.multiplyScalar(2);
  }
  react() {
    if (this.busy) return;
    this.busy = true;
    gsap.to(this.group.rotation, { x: '+=' + Math.PI * 2, duration: 0.9, ease: 'power2.inOut', onComplete: () => { this.group.rotation.x = 0; this.busy = false; } });
  }
}

// 各式儀表板 / 顯示器（Canvas 動態繪製 → Three.js 貼圖）
import * as THREE from 'three';

export const FONT = '"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';
export const MONO = '"Orbitron","Noto Sans TC",sans-serif';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
export function canvasTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
export function ellipsis(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}
export function wrapLines(ctx, text, maxW, maxLines) {
  const lines = [];
  let cur = '';
  for (const ch of text) {
    if (ctx.measureText(cur + ch).width > maxW) { lines.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const l = lines.slice(0, maxLines);
    l[maxLines - 1] = ellipsis(ctx, l[maxLines - 1] + '……', maxW);
    return l;
  }
  return lines;
}

const COL = {
  cyan: '#33e6ff', blue: '#2b8cff', mag: '#ff4fd8', gold: '#ffd166', green: '#4dffb5',
  text: '#e6f7ff', dim: '#7fa8c8', bg0: '#030914', bg1: '#071a33',
};

function frame(ctx, w, h, title, accent = COL.cyan) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, COL.bg1); g.addColorStop(1, COL.bg0);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // 網格
  ctx.strokeStyle = 'rgba(51,230,255,0.06)'; ctx.lineWidth = 1;
  const s = Math.round(h / 12);
  ctx.beginPath();
  for (let x = 0; x < w; x += s) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, h); }
  for (let y = 0; y < h; y += s) { ctx.moveTo(0, y + .5); ctx.lineTo(w, y + .5); }
  ctx.stroke();
  // 標題列
  const hh = Math.round(h * 0.13);
  const hg = ctx.createLinearGradient(0, 0, w, 0);
  hg.addColorStop(0, accent + '55'); hg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hg; ctx.fillRect(0, 0, w, hh);
  ctx.fillStyle = accent; ctx.fillRect(0, hh - 2, w * 0.35, 2);
  ctx.font = `700 ${Math.round(hh * 0.52)}px ${FONT}`;
  ctx.fillStyle = COL.text; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(title, hh * 0.5, hh / 2);
  const now = new Date();
  ctx.font = `500 ${Math.round(hh * 0.4)}px ${MONO}`; ctx.textAlign = 'right'; ctx.fillStyle = accent;
  ctx.fillText(now.toLocaleTimeString('zh-TW', { hour12: false }), w - hh * 0.4, hh / 2);
  // 邊框角
  ctx.strokeStyle = accent; ctx.lineWidth = 3;
  const k = h * 0.08;
  ctx.beginPath();
  ctx.moveTo(2, k); ctx.lineTo(2, 2); ctx.lineTo(k, 2);
  ctx.moveTo(w - k, h - 2); ctx.lineTo(w - 2, h - 2); ctx.lineTo(w - 2, h - k);
  ctx.stroke();
  return hh;
}

function ring(ctx, x, y, r, v, color, label, valText) {
  ctx.lineWidth = r * 0.22; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath(); ctx.arc(x, y, r, Math.PI * 0.75, Math.PI * 2.25); ctx.stroke();
  ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 12;
  ctx.beginPath(); ctx.arc(x, y, r, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * v)); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = COL.text; ctx.font = `700 ${Math.round(r * 0.45)}px ${MONO}`;
  ctx.fillText(valText, x, y);
  ctx.fillStyle = COL.dim; ctx.font = `500 ${Math.round(r * 0.3)}px ${FONT}`;
  ctx.fillText(label, x, y + r * 1.05);
}

function lineChart(ctx, x, y, w, h, data, color, label) {
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  const max = Math.max(1, ...data);
  ctx.beginPath();
  data.forEach((d, i) => {
    const px = x + (i / (data.length - 1)) * w;
    const py = y + h - (d / max) * h * 0.9;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  });
  ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0;
  ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath();
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, color + '55'); g.addColorStop(1, color + '00');
  ctx.fillStyle = g; ctx.fill();
  ctx.fillStyle = COL.dim; ctx.font = `500 ${Math.round(h * 0.2)}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(label, x + 6, y + 4);
  ctx.fillStyle = color; ctx.font = `700 ${Math.round(h * 0.22)}px ${MONO}`; ctx.textAlign = 'right';
  ctx.fillText(data[data.length - 1].toFixed(0), x + w - 6, y + 4);
}

export class Dashboard {
  constructor(type, w, h) {
    this.type = type;
    this.canvas = makeCanvas(w, h);
    this.ctx = this.canvas.getContext('2d');
    this.texture = canvasTexture(this.canvas);
    this.w = w; this.h = h;
    this.next = Math.random() * 0.2;
  }

  update(t, S) {
    if (t < this.next) return;
    this.next = t + (this.type === 'audio' ? 0.08 : 0.2);
    const { ctx, w, h } = this;
    ctx.save();
    switch (this.type) {
      case 'stats': this.drawStats(ctx, w, h, S); break;
      case 'audio': this.drawAudio(ctx, w, h, S, t); break;
      case 'system': this.drawSystem(ctx, w, h, S); break;
      case 'now': this.drawNow(ctx, w, h, S); break;
      case 'classes': this.drawClasses(ctx, w, h, S); break;
    }
    ctx.restore();
    this.texture.needsUpdate = true;
  }

  drawStats(ctx, w, h, S) {
    const hh = frame(ctx, w, h, '展覽數據中心', COL.cyan);
    const tiles = [
      ['展出作品', S.works.length, COL.cyan],
      ['參與班級', S.classCount, COL.gold],
      ['今日參觀', S.visitors, COL.mag],
    ];
    const tw = (w - 40) / 3;
    tiles.forEach(([k, v, c], i) => {
      const x = 10 + i * (tw + 10), y = hh + 12;
      ctx.fillStyle = 'rgba(255,255,255,0.04)'; ctx.fillRect(x, y, tw, h * 0.26);
      ctx.fillStyle = c; ctx.fillRect(x, y, 4, h * 0.26);
      ctx.fillStyle = COL.dim; ctx.font = `500 ${h * 0.055}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(k, x + 12, y + 8);
      ctx.fillStyle = COL.text; ctx.font = `700 ${h * 0.11}px ${MONO}`;
      ctx.shadowColor = c; ctx.shadowBlur = 10; ctx.fillText(String(v), x + 12, y + h * 0.1); ctx.shadowBlur = 0;
    });
    // 年級長條
    const top = hh + h * 0.32, bh = h - top - 14;
    const grades = S.gradeStats;
    const max = Math.max(...grades.map((g) => g[1]));
    const bw = (w - 40) / grades.length;
    grades.forEach(([g, n], i) => {
      const x = 20 + i * bw + bw * 0.2, ww = bw * 0.6;
      const hv = (n / max) * (bh - 40) * (0.85 + 0.15 * Math.sin(S.t * 2 + i));
      const y = top + bh - 22 - hv;
      const gr = ctx.createLinearGradient(0, y, 0, y + hv);
      gr.addColorStop(0, [COL.cyan, COL.mag, COL.gold, COL.green][i % 4]); gr.addColorStop(1, 'rgba(0,80,160,0.3)');
      ctx.fillStyle = gr; ctx.fillRect(x, y, ww, hv);
      ctx.fillStyle = COL.text; ctx.font = `700 ${h * 0.06}px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(n, x + ww / 2, y - 4);
      ctx.fillStyle = COL.dim; ctx.font = `500 ${h * 0.055}px ${FONT}`; ctx.textBaseline = 'top';
      ctx.fillText(g, x + ww / 2, top + bh - 18);
    });
  }

  drawAudio(ctx, w, h, S, t) {
    const hh = frame(ctx, w, h, S.musicOn ? '音訊頻譜 · 輕音樂播放中' : '音訊頻譜 · 待機', COL.mag);
    let spec = S.spectrum;
    if (!spec) spec = Array.from({ length: 64 }, (_, i) => 0.12 + 0.1 * Math.abs(Math.sin(t * 1.5 + i * 0.35)));
    const n = 40, bw = (w - 30) / n;
    const base = hh + (h - hh) * 0.62;
    for (let i = 0; i < n; i++) {
      const v = spec[Math.min(spec.length - 1, Math.floor(i * 1.3) + 1)];
      const bhh = v * (base - hh - 14);
      const c = `hsl(${190 + i * 3.2},100%,${55 + v * 20}%)`;
      ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 8;
      ctx.fillRect(15 + i * bw, base - bhh, bw * 0.7, bhh);
      ctx.globalAlpha = 0.25; ctx.fillRect(15 + i * bw, base + 2, bw * 0.7, bhh * 0.35); ctx.globalAlpha = 1;
    }
    ctx.shadowBlur = 0;
    // 波形
    const wf = S.waveform;
    const y0 = base + (h - base) * 0.6;
    ctx.beginPath();
    for (let i = 0; i <= 128; i++) {
      const v = wf ? wf[Math.min(127, i)] * 2.2 : Math.sin(i * 0.25 + t * 4) * 0.25 * Math.sin(t * 0.7);
      const x = 15 + (i / 128) * (w - 30), y = y0 + v * (h - base) * 0.35;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.strokeStyle = COL.cyan; ctx.lineWidth = 2; ctx.shadowColor = COL.cyan; ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0;
  }

  drawSystem(ctx, w, h, S) {
    const hh = frame(ctx, w, h, '全息投影系統監控', COL.green);
    const cw = w * 0.58, ch = (h - hh - 34) / 3;
    lineChart(ctx, 12, hh + 10, cw, ch - 6, S.hist.fps, COL.green, '畫面更新率 FPS');
    lineChart(ctx, 12, hh + 10 + ch + 4, cw, ch - 6, S.hist.power, COL.gold, '能源負載 kW');
    lineChart(ctx, 12, hh + 10 + ch * 2 + 8, cw, ch - 6, S.hist.holo, COL.cyan, '投影穩定度 %');
    const rx = cw + (w - cw) / 2 + 6;
    const r = Math.min((w - cw) * 0.28, (h - hh) * 0.16);
    ring(ctx, rx, hh + (h - hh) * 0.27, r, S.temp / 40, COL.mag, '館內溫度', S.temp.toFixed(1) + '°');
    ring(ctx, rx, hh + (h - hh) * 0.72, r, S.humid / 100, COL.cyan, '相對濕度', S.humid.toFixed(0) + '%');
  }

  drawNow(ctx, w, h, S) {
    const hh = frame(ctx, w, h, '現正全息展示 NOW SHOWING', COL.gold);
    const wk = S.works[S.featured];
    const img = S.thumbImages[S.featured];
    const ih = h - hh - 24, iw = ih * 0.7;
    if (img) {
      ctx.drawImage(img, 14, hh + 12, iw, ih);
    }
    ctx.strokeStyle = COL.gold; ctx.lineWidth = 2; ctx.strokeRect(14, hh + 12, iw, ih);
    const x = 14 + iw + 18, mw = w - x - 14;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = COL.gold; ctx.font = `700 ${h * 0.065}px ${MONO}`;
    ctx.fillText(`No.${wk.no}  ·  ${wk.year}`, x, hh + 14);
    ctx.fillStyle = COL.text; ctx.font = `900 ${h * 0.12}px ${FONT}`;
    ctx.fillText(ellipsis(ctx, wk.name, mw), x, hh + 14 + h * 0.09);
    ctx.fillStyle = COL.cyan; ctx.font = `500 ${h * 0.058}px ${FONT}`;
    ctx.fillText(`班級 ${wk.clsShort}　座號 ${wk.seat}`, x, hh + 14 + h * 0.25);
    if (wk.topic) {
      ctx.fillStyle = COL.dim; ctx.font = `500 ${h * 0.05}px ${FONT}`;
      wrapLines(ctx, '主題：' + wk.topic, mw, 3).forEach((l, i) => ctx.fillText(l, x, hh + 14 + h * 0.35 + i * h * 0.065));
    }
    // 進度
    const py = h - h * 0.15;
    ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(x, py, mw, 6);
    ctx.fillStyle = COL.gold; ctx.fillRect(x, py, mw * S.progress, 6);
    const nx = S.works[(S.featured + 1) % S.works.length];
    ctx.fillStyle = COL.dim; ctx.font = `500 ${h * 0.048}px ${FONT}`;
    ctx.fillText(ellipsis(ctx, `下一件：No.${nx.no} ${nx.name}`, mw), x, py + 12);
  }

  drawClasses(ctx, w, h, S) {
    const hh = frame(ctx, w, h, '各班參展件數', COL.blue);
    const data = S.classStats.slice(0, 12);
    const max = Math.max(...data.map((d) => d[1]));
    const rowH = (h - hh - 16) / data.length;
    data.forEach(([c, n], i) => {
      const y = hh + 8 + i * rowH;
      ctx.fillStyle = COL.dim; ctx.font = `500 ${rowH * 0.55}px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(c, w * 0.2, y + rowH / 2);
      const bw = (w * 0.7) * (n / max) * (0.92 + 0.08 * Math.sin(S.t * 1.7 + i));
      const g = ctx.createLinearGradient(w * 0.22, 0, w * 0.22 + bw, 0);
      g.addColorStop(0, 'rgba(43,140,255,0.4)'); g.addColorStop(1, COL.cyan);
      ctx.fillStyle = g; ctx.fillRect(w * 0.22, y + rowH * 0.2, bw, rowH * 0.6);
      ctx.fillStyle = COL.text; ctx.font = `700 ${rowH * 0.5}px ${MONO}`; ctx.textAlign = 'left';
      ctx.fillText(n, w * 0.22 + bw + 8, y + rowH / 2);
    });
  }
}

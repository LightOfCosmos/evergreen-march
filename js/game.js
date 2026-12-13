/* =========================================================
   翡翠边境 · Evergreen March
   A hand-drawn tower defense written for the browser.
   No external assets: every pixel is drawn with Canvas 2D.
   ========================================================= */
(() => {
  'use strict';

  // -------------------------------------------------------
  // Core constants & tiny helpers
  // -------------------------------------------------------
  const W = 1280;
  const H = 720;
  const TAU = Math.PI * 2;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const clamp = (v, min, max) => v < min ? min : v > max ? max : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
  const dist2 = (x1, y1, x2, y2) => (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
  const nowMs = () => performance.now();
  const fmt = (n) => Math.max(0, Math.round(n)).toLocaleString('zh-CN');

  function rgba(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function ellipse(c, x, y, rx, ry, fill, stroke, lw) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1.5; c.stroke(); }
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pointInCircle(px, py, cx, cy, r) {
    return dist2(px, py, cx, cy) <= r * r;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  // -------------------------------------------------------
  // Data: towers
  // -------------------------------------------------------
  const TOWER_ICONS = {
    archer: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M15 42h18v-7H15z" fill="#8f7352"/><path d="M18 35V17h12v18" fill="#765334"/><path d="M15 18h18l-3-8H18l-3 8Z" fill="#4f8b4c"/><path d="M20 10h8v4h-8z" fill="#d8b36c"/><path d="M24 20v9M20 23h8" stroke="#f1d9a5" stroke-width="2"/></svg>`,
    barracks: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 42V23l14-7 14 7v19" fill="#855f40"/><path d="M8 23 24 13l16 10H8Z" fill="#a9473b"/><path d="M17 42V29h14v13" fill="#3d2d22"/><path d="M20 33h8v9h-8z" fill="#c9a36a"/><path d="M24 12V5M24 4l7 2-7 3V4Z" fill="#d8b96b"/></svg>`,
    mage: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 42h20l-3-18H17l-3 18Z" fill="#6d5a8e"/><path d="M17 24h14l-2-9h-10l-2 9Z" fill="#8b76b1"/><path d="m24 5 5 11-5 6-5-6 5-11Z" fill="#8fe1ef"/><circle cx="24" cy="13" r="2" fill="#fff"/></svg>`,
    artillery: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M9 36h30v6H9z" fill="#6b4a2f"/><circle cx="19" cy="34" r="9" fill="#75604d"/><circle cx="19" cy="34" r="4" fill="#34291e"/><path d="m24 30 16-10 4 6-16 9-4-5Z" fill="#434b4c"/><path d="M37 20l5-3 3 5-4 4-4-6Z" fill="#d8b36c"/></svg>`
  };

  const TOWER_TYPES = {
    archer: {
      name: '精灵箭塔',
      short: '箭塔',
      tag: '对空 · 速射',
      desc: '精灵射手驻守的木塔。射速快、费用低，能够攻击飞行敌人。',
      cost: 75,
      upgradeCost: [105, 185],
      color: '#5b8f47',
      levels: [
        { damage: 11, range: 165, cooldown: 0.95, projSpeed: 760, extra: '单体' },
        { damage: 19, range: 184, cooldown: 0.76, projSpeed: 820, extra: '单体' },
        { damage: 31, range: 202, cooldown: 0.59, projSpeed: 880, extra: '双箭齐发' }
      ]
    },
    barracks: {
      name: '铁卫兵营',
      short: '兵营',
      tag: '拦截 · 近战',
      desc: '训练王国步兵，在道路上拖住敌人。士兵阵亡后会回到兵营重整。',
      cost: 95,
      upgradeCost: [120, 200],
      color: '#a34e3d',
      levels: [
        { count: 2, hp: 105, damage: 11, attackRate: 1.05, range: 142, respawn: 9 },
        { count: 2, hp: 155, damage: 18, attackRate: 0.92, range: 158, respawn: 7.5 },
        { count: 3, hp: 225, damage: 27, attackRate: 0.78, range: 176, respawn: 6 }
      ]
    },
    mage: {
      name: '秘法塔',
      short: '法塔',
      tag: '破甲 · 魔法',
      desc: '蓝晶法师引导奥术飞弹。魔法伤害无视护甲，三级后产生溅射。',
      cost: 110,
      upgradeCost: [140, 220],
      color: '#7b5ba4',
      levels: [
        { damage: 27, range: 158, cooldown: 1.62, projSpeed: 380, splash: 0, extra: '无视护甲' },
        { damage: 43, range: 176, cooldown: 1.38, projSpeed: 410, splash: 0, extra: '无视护甲' },
        { damage: 64, range: 194, cooldown: 1.12, projSpeed: 440, splash: 48, extra: '溅射 + 减速' }
      ]
    },
    artillery: {
      name: '矮人炮台',
      short: '炮台',
      tag: '范围 · 攻城',
      desc: '矮人工程师的杰作。炸弹造成范围伤害，但无法攻击飞行单位。',
      cost: 130,
      upgradeCost: [160, 250],
      color: '#7a6750',
      levels: [
        { damage: 40, range: 180, cooldown: 2.15, splash: 58, extra: '仅地面' },
        { damage: 63, range: 201, cooldown: 1.88, splash: 67, extra: '仅地面' },
        { damage: 92, range: 224, cooldown: 1.58, splash: 80, extra: '仅地面' }
      ]
    }
  };

  const TOWER_ORDER = ['archer', 'barracks', 'mage', 'artillery'];

  // -------------------------------------------------------
  // Data: enemies
  // -------------------------------------------------------
  const ENEMY_TYPES = {
    orc: {
      name: '兽人步兵', hp: 64, speed: 48, armor: 0, reward: 9,
      damage: 9, attackRate: 1.05, radius: 12, scale: 1, leak: 1,
      body: '#5f843e', dark: '#3d5a2a', accent: '#c6a15a'
    },
    wolf: {
      name: '荒野狼骑', hp: 46, speed: 86, armor: 0, reward: 8,
      damage: 7, attackRate: 0.8, radius: 11, scale: 0.92, leak: 1,
      body: '#77746a', dark: '#4c4a43', accent: '#b8a77e'
    },
    armored: {
      name: '铁甲兽人', hp: 172, speed: 37, armor: 8, reward: 16,
      damage: 15, attackRate: 1.18, radius: 14, scale: 1.06, leak: 2,
      body: '#6a7540', dark: '#414b2b', accent: '#a7a08b'
    },
    shaman: {
      name: '兽人萨满', hp: 112, speed: 43, armor: 2, reward: 17,
      damage: 10, attackRate: 1.3, radius: 12, scale: 0.98, leak: 1,
      body: '#6f558c', dark: '#45335c', accent: '#d6b05d', healer: true
    },
    gargoyle: {
      name: '石像鬼', hp: 96, speed: 66, armor: 3, reward: 14,
      damage: 11, attackRate: 1.1, radius: 12, scale: 1, leak: 1,
      body: '#617985', dark: '#394b54', accent: '#a8bcc1', flying: true
    },
    troll: {
      name: '苔原巨魔', hp: 620, speed: 27, armor: 5, reward: 46,
      damage: 27, attackRate: 1.6, radius: 20, scale: 1.25, leak: 3,
      body: '#5f7247', dark: '#39462d', accent: '#c5aa6f', regen: 5
    },
    boss: {
      name: '格罗姆·碎盾', hp: 3400, speed: 23, armor: 13, reward: 220,
      damage: 46, attackRate: 1.7, radius: 26, scale: 1.55, leak: 6,
      body: '#41643b', dark: '#283f26', accent: '#d0a64f', regen: 7, boss: true
    }
  };

  // -------------------------------------------------------
  // Data: waves
  // -------------------------------------------------------
  const CAMPAIGN_WAVES = [
    { name: '兽人斥候', reward: 38, groups: [{ type: 'orc', count: 7, gap: 0.92, delay: 0.4 }] },
    { name: '饿狼来袭', reward: 42, groups: [
      { type: 'orc', count: 8, gap: 0.82, delay: 0.2 },
      { type: 'wolf', count: 4, gap: 0.7, delay: 5.5 }
    ] },
    { name: '铁甲前锋', reward: 47, groups: [
      { type: 'orc', count: 8, gap: 0.82, delay: 0.2 },
      { type: 'armored', count: 4, gap: 1.55, delay: 3.2 }
    ] },
    { name: '狼群狂奔', reward: 51, groups: [
      { type: 'wolf', count: 12, gap: 0.46, delay: 0.2 },
      { type: 'orc', count: 7, gap: 1.0, delay: 2.2 }
    ] },
    { name: '萨满的低语', reward: 56, groups: [
      { type: 'orc', count: 9, gap: 0.78, delay: 0.2 },
      { type: 'shaman', count: 2, gap: 2.1, delay: 4.2 },
      { type: 'armored', count: 4, gap: 1.6, delay: 7.4 }
    ] },
    { name: '部族集结', reward: 61, groups: [
      { type: 'orc', count: 14, gap: 0.55, delay: 0.2 },
      { type: 'wolf', count: 6, gap: 0.72, delay: 4.6 },
      { type: 'armored', count: 3, gap: 2.0, delay: 9.1 }
    ] },
    { name: '来自天空', reward: 66, groups: [
      { type: 'gargoyle', count: 6, gap: 1.2, delay: 0.4 },
      { type: 'orc', count: 10, gap: 0.7, delay: 1.8 }
    ] },
    { name: '重甲战团', reward: 71, groups: [
      { type: 'armored', count: 8, gap: 1.35, delay: 0.3 },
      { type: 'shaman', count: 3, gap: 2.2, delay: 3.8 },
      { type: 'wolf', count: 6, gap: 0.64, delay: 7.8 }
    ] },
    { name: '苔原巨魔', reward: 78, groups: [
      { type: 'troll', count: 1, gap: 1, delay: 0.6 },
      { type: 'orc', count: 10, gap: 0.72, delay: 1.1 },
      { type: 'wolf', count: 6, gap: 0.6, delay: 6.2 }
    ] },
    { name: '黑翼蔽日', reward: 84, groups: [
      { type: 'gargoyle', count: 10, gap: 0.82, delay: 0.3 },
      { type: 'armored', count: 8, gap: 1.45, delay: 3.4 },
      { type: 'shaman', count: 2, gap: 2.3, delay: 8.5 }
    ] },
    { name: '双巨魔', reward: 91, groups: [
      { type: 'troll', count: 2, gap: 4.2, delay: 0.5 },
      { type: 'orc', count: 12, gap: 0.8, delay: 1.2 },
      { type: 'shaman', count: 4, gap: 2.2, delay: 5.8 }
    ] },
    { name: '兽潮', reward: 98, groups: [
      { type: 'wolf', count: 14, gap: 0.4, delay: 0.2 },
      { type: 'armored', count: 8, gap: 1.25, delay: 2.5 },
      { type: 'gargoyle', count: 8, gap: 0.9, delay: 6.4 }
    ] },
    { name: '战鼓震谷', reward: 107, groups: [
      { type: 'troll', count: 2, gap: 4.8, delay: 0.2 },
      { type: 'orc', count: 20, gap: 0.52, delay: 0.9 },
      { type: 'shaman', count: 6, gap: 1.7, delay: 4.2 }
    ] },
    { name: '末日先兆', reward: 120, groups: [
      { type: 'troll', count: 4, gap: 3.6, delay: 0.2 },
      { type: 'armored', count: 12, gap: 1.0, delay: 1.2 },
      { type: 'gargoyle', count: 14, gap: 0.66, delay: 4.8 },
      { type: 'wolf', count: 8, gap: 0.5, delay: 9.2 }
    ] },
    { name: '碎盾督军', reward: 220, groups: [
      { type: 'boss', count: 1, gap: 1, delay: 2.2 },
      { type: 'orc', count: 14, gap: 0.64, delay: 0.3 },
      { type: 'troll', count: 3, gap: 4.8, delay: 4.6 },
      { type: 'shaman', count: 5, gap: 1.9, delay: 7.2 },
      { type: 'gargoyle', count: 6, gap: 0.8, delay: 10.2 }
    ] }
  ];

  // -------------------------------------------------------
  // Map path (smooth Catmull-Rom) & pads
  // -------------------------------------------------------
  const PATH_CONTROLS = [
    [-55, 370], [120, 370], [255, 338], [312, 252], [272, 205], [352, 158],
    [472, 168], [546, 210], [534, 300], [470, 371], [476, 465], [560, 531],
    [690, 536], [770, 470], [761, 360], [807, 286], [901, 231], [1011, 241],
    [1081, 316], [1101, 405], [1181, 440], [1325, 440]
  ];

  const PADS = [
    { id: 0, x: 142, y: 252 },
    { id: 1, x: 362, y: 382 },
    { id: 2, x: 418, y: 272 },
    { id: 3, x: 614, y: 338 },
    { id: 4, x: 874, y: 469 },
    { id: 5, x: 882, y: 331 },
    { id: 6, x: 1012, y: 142 },
    { id: 7, x: 1024, y: 520 },
    { id: 8, x: 1161, y: 302 }
  ];

  function catmullRom(pts, perSegment) {
    const out = [];
    const p = [pts[0], ...pts, pts[pts.length - 1]];
    for (let i = 1; i < p.length - 2; i++) {
      const p0 = p[i - 1], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2];
      for (let j = 0; j < perSegment; j++) {
        const t = j / perSegment;
        const t2 = t * t, t3 = t2 * t;
        out.push({
          x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        });
      }
    }
    out.push({ x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] });
    return out;
  }

  function resample(points, spacing) {
    const out = [];
    let prev = points[0];
    let carry = 0;
    let total = 0;
    out.push({ x: prev.x, y: prev.y, d: 0 });
    for (let i = 1; i < points.length; i++) {
      const cur = points[i];
      let segLen = dist(prev.x, prev.y, cur.x, cur.y);
      if (segLen <= 0.0001) continue;
      let pos = carry;
      while (pos < segLen) {
        const t = pos / segLen;
        total += spacing;
        out.push({ x: lerp(prev.x, cur.x, t), y: lerp(prev.y, cur.y, t), d: total });
        pos += spacing;
      }
      carry = pos - segLen;
      prev = cur;
    }
    return { samples: out, length: total };
  }

  const PATH_RAW = catmullRom(PATH_CONTROLS, 36);
  const PATH_DATA = resample(PATH_RAW, 3);
  const PATH = PATH_DATA.samples;
  const PATH_LENGTH = PATH_DATA.length;

  const gamePath = {
    length: PATH_LENGTH,
    posAt(d) {
      if (d <= 0) return { x: PATH[0].x, y: PATH[0].y, angle: 0 };
      if (d >= PATH_LENGTH) {
        const a = PATH[PATH.length - 2], b = PATH[PATH.length - 1];
        return { x: b.x, y: b.y, angle: Math.atan2(b.y - a.y, b.x - a.x) };
      }
      const i = clamp(Math.floor(d / 3), 0, PATH.length - 2);
      const a = PATH[i], b = PATH[i + 1];
      const span = Math.max(0.001, b.d - a.d);
      const t = (d - a.d) / span;
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), angle: Math.atan2(b.y - a.y, b.x - a.x) };
    },
    nearest(x, y) {
      let best = Infinity, bestP = PATH[0], bestI = 0;
      for (let i = 0; i < PATH.length; i += 2) {
        const p = PATH[i];
        const d2 = dist2(x, y, p.x, p.y);
        if (d2 < best) { best = d2; bestP = p; bestI = i; }
      }
      return { x: bestP.x, y: bestP.y, d: bestP.d, dist: Math.sqrt(best), index: bestI };
    }
  };

  // -------------------------------------------------------
  // Audio — tiny procedural medieval soundtrack & SFX
  // -------------------------------------------------------
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.musicGain = null;
      this.sfxGain = null;
      this.enabled = true;
      this.musicOn = false;
      this.musicTimer = 0;
      this.beat = 0;
      this.lastSfx = {};
    }
    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 0.72 : 0;
        this.master.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.22;
        this.musicGain.connect(this.master);
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.62;
        this.sfxGain.connect(this.master);
      } catch (_) { this.ctx = null; }
    }
    setEnabled(on) {
      this.enabled = on;
      if (!this.ctx) { if (on) this.init(); return; }
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.linearRampToValueAtTime(on ? 0.72 : 0, t + 0.12);
    }
    startMusic() {
      this.init();
      if (!this.ctx) return;
      this.musicOn = true;
      this.musicTimer = 0;
      this.beat = 0;
    }
    stopMusic() {
      this.musicOn = false;
    }
    tone(freq, dur, type, vol, dest, when, slideTo) {
      if (!this.ctx) return;
      const t = when == null ? this.ctx.currentTime : when;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(Math.max(20, freq), t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.04), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(dest || this.sfxGain || this.master);
      o.start(t);
      o.stop(t + dur + 0.03);
    }
    noise(dur, vol, freq, when) {
      if (!this.ctx) return;
      const t = when == null ? this.ctx.currentTime : when;
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const k = 1 - i / length;
        data[i] = (Math.random() * 2 - 1) * k;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = freq || 1200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain || this.master);
      src.start(t);
    }
    play(name, x) {
      if (!this.ctx || !this.enabled) return;
      const t = nowMs();
      if (this.lastSfx[name] && t - this.lastSfx[name] < 55) return;
      this.lastSfx[name] = t;
      const pan = x == null ? 0 : clamp((x / W - 0.5) * 0.4, -0.25, 0.25);
      const dest = this.sfxGain;
      switch (name) {
        case 'click':
          this.tone(680, 0.05, 'triangle', 0.04, dest, null, 430);
          break;
        case 'build':
          this.noise(0.13, 0.11, 450);
          this.tone(150, 0.16, 'sine', 0.12, dest, null, 80);
          this.tone(620, 0.16, 'triangle', 0.035, dest, this.ctx.currentTime + 0.05, 840);
          break;
        case 'upgrade':
          [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.045, dest, this.ctx.currentTime + i * 0.055));
          break;
        case 'sell':
          [660, 440].forEach((f, i) => this.tone(f, 0.14, 'sine', 0.04, dest, this.ctx.currentTime + i * 0.06));
          break;
        case 'arrow':
          this.noise(0.055, 0.032, 2600);
          break;
        case 'magic':
          this.tone(520, 0.22, 'sine', 0.045, dest, null, 1200);
          this.tone(780, 0.3, 'triangle', 0.02, dest, this.ctx.currentTime + 0.03, 1540);
          break;
        case 'cannon':
          this.noise(0.26, 0.16, 420);
          this.tone(90, 0.3, 'sine', 0.14, dest, null, 42);
          break;
        case 'hit':
          this.noise(0.04, 0.026, 1800);
          break;
        case 'coin':
          this.tone(1050, 0.09, 'triangle', 0.035, dest);
          this.tone(1560, 0.12, 'triangle', 0.026, dest, this.ctx.currentTime + 0.055);
          break;
        case 'leak':
          this.tone(120, 0.42, 'sawtooth', 0.1, dest, null, 60);
          this.tone(76, 0.6, 'sine', 0.12, dest);
          break;
        case 'wave':
          [196, 247, 294].forEach((f, i) => this.tone(f, 0.7, 'sawtooth', 0.026, dest, this.ctx.currentTime + i * 0.06, f * 0.99));
          this.noise(0.35, 0.045, 220);
          break;
        case 'victory':
          [392, 494, 587, 784, 988].forEach((f, i) => this.tone(f, 0.65, 'triangle', 0.06, dest, this.ctx.currentTime + i * 0.12));
          break;
        case 'defeat':
          [330, 294, 247, 196].forEach((f, i) => this.tone(f, 0.6, 'sine', 0.06, dest, this.ctx.currentTime + i * 0.2, f * 0.94));
          break;
        case 'meteor':
          this.noise(0.7, 0.2, 320);
          this.tone(70, 0.8, 'sine', 0.2, dest, null, 32);
          break;
        case 'roar':
          this.noise(0.5, 0.1, 360);
          this.tone(130, 0.65, 'sawtooth', 0.085, dest, null, 58);
          this.tone(78, 0.8, 'sine', 0.1, dest, null, 42);
          break;
        case 'spawn':
          this.tone(240, 0.16, 'triangle', 0.03, dest, null, 480);
          break;
        default: break;
      }
    }
    update(dt) {
      if (!this.ctx || !this.musicOn || !this.enabled) return;
      this.musicTimer -= dt;
      if (this.musicTimer > 0) return;
      this.musicTimer = 0.44;
      const t = this.ctx.currentTime + 0.03;
      const b = this.beat++;
      // A quiet, modal lute loop. Chords drift Dm – Bb – F – C.
      const chords = [
        [50, 57, 62, 65], [46, 53, 58, 62], [41, 48, 53, 57], [48, 55, 60, 64]
      ];
      const chord = chords[Math.floor(b / 8) % chords.length];
      const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
      const pattern = [0, 2, 1, 2, 3, 2, 1, 0];
      const note = chord[pattern[b % 8]] + (b % 16 >= 8 ? 12 : 0);
      this.tone(midi(note), 0.5, 'triangle', 0.018, this.musicGain, t);
      this.tone(midi(note) * 2.01, 0.22, 'sine', 0.008, this.musicGain, t + 0.01);
      if (b % 8 === 0) {
        this.tone(midi(chord[0] - 12), 1.5, 'sine', 0.026, this.musicGain, t, midi(chord[0] - 12) * 0.998);
        this.tone(midi(chord[2] - 12), 1.2, 'triangle', 0.012, this.musicGain, t + 0.12);
      }
    }
  }

  const audio = new SoundEngine();

  // -------------------------------------------------------
  // Offscreen background rendering
  // -------------------------------------------------------
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = W;
  bgCanvas.height = H;
  const bg = bgCanvas.getContext('2d');

  function drawPathShape(c, width, color, offsetY) {
    c.save();
    c.translate(0, offsetY || 0);
    c.beginPath();
    c.moveTo(PATH[0].x, PATH[0].y);
    for (let i = 1; i < PATH.length; i++) c.lineTo(PATH[i].x, PATH[i].y);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
    c.restore();
  }

  function drawTree(c, x, y, s, seed) {
    const rnd = mulberry32(seed);
    c.save();
    c.translate(x, y);
    ellipse(c, 2, 21 * s, 23 * s, 8 * s, 'rgba(18,38,18,.24)');
    c.fillStyle = '#69452a';
    c.strokeStyle = '#3c2a18';
    c.lineWidth = 2;
    roundRect(c, -4 * s, 2 * s, 8 * s, 26 * s, 3 * s);
    c.fill(); c.stroke();
    c.strokeStyle = '#4b321e';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-1 * s, 8 * s); c.lineTo(-1 * s, 25 * s);
    c.stroke();
    const layers = [
      { y: 1, r: 25, col: '#3f6e32', hi: '#6d9a4b' },
      { y: -10, r: 23, col: '#4b7d39', hi: '#82ad58' },
      { y: -20, r: 19, col: '#588a40', hi: '#93bd61' }
    ];
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      c.beginPath();
      for (let a = 0; a < TAU; a += Math.PI / 5) {
        const rr = l.r * (0.78 + rnd() * 0.28);
        const px = Math.cos(a) * rr * s;
        const py = l.y * s + Math.sin(a) * rr * 0.72 * s;
        if (a === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath();
      c.fillStyle = l.col; c.fill();
      c.strokeStyle = '#2e4f27'; c.lineWidth = 2.2; c.stroke();
      c.beginPath();
      c.ellipse(-6 * s, l.y * s - 4 * s, l.r * 0.47 * s, l.r * 0.3 * s, -0.35, 0, TAU);
      c.fillStyle = rgba(l.hi, 0.85); c.fill();
    }
    c.beginPath();
    c.arc(-10 * s, -24 * s, 2.5 * s, 0, TAU);
    c.fillStyle = 'rgba(205,235,145,.75)'; c.fill();
    c.restore();
  }

  function drawPine(c, x, y, s) {
    c.save();
    c.translate(x, y);
    ellipse(c, 2, 18 * s, 19 * s, 6.5 * s, 'rgba(15,34,15,.25)');
    c.fillStyle = '#5f4026';
    c.fillRect(-3 * s, -2 * s, 6 * s, 23 * s);
    const layers = [
      { y: -6, w: 20, h: 24, col: '#335f35' },
      { y: -19, w: 17, h: 22, col: '#3f713d' },
      { y: -31, w: 13, h: 21, col: '#4d8146' }
    ];
    for (const l of layers) {
      c.beginPath();
      c.moveTo(0, l.y * s - l.h * s);
      c.lineTo(l.w * s, l.y * s);
      c.quadraticCurveTo(0, l.y * s + 5 * s, -l.w * s, l.y * s);
      c.closePath();
      c.fillStyle = l.col; c.fill();
      c.strokeStyle = '#294b2a'; c.lineWidth = 1.7; c.stroke();
    }
    c.restore();
  }

  function drawBush(c, x, y, s, seed) {
    const rnd = mulberry32(seed);
    c.save();
    c.translate(x, y);
    ellipse(c, 1, 8 * s, 18 * s, 6 * s, 'rgba(17,36,17,.2)');
    for (let i = 0; i < 4; i++) {
      const bx = (rnd() - .5) * 18 * s;
      const by = (rnd() - .5) * 7 * s;
      const r = (7 + rnd() * 6) * s;
      ellipse(c, bx, by, r, r * .8, i % 2 ? '#4e803c' : '#5f9348', '#345a2c', 1.5);
    }
    c.restore();
  }

  function drawRock(c, x, y, s, seed) {
    const rnd = mulberry32(seed);
    c.save();
    c.translate(x, y);
    ellipse(c, 2, 7 * s, 16 * s, 5 * s, 'rgba(25,33,20,.23)');
    c.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI + i / 7 * Math.PI;
      const r = (10 + rnd() * 5) * s;
      const px = Math.cos(a) * r, py = Math.sin(a) * r * .8;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
    c.fillStyle = '#8b8f80'; c.fill();
    c.strokeStyle = '#555f54'; c.lineWidth = 1.8; c.stroke();
    c.beginPath();
    c.ellipse(-3 * s, -3 * s, 4 * s, 2.4 * s, -0.4, 0, TAU);
    c.fillStyle = 'rgba(205,211,192,.34)'; c.fill();
    c.restore();
  }

  function drawFlowers(c, x, y, s, seed) {
    const rnd = mulberry32(seed);
    for (let i = 0; i < 5; i++) {
      const fx = x + (rnd() - .5) * 28 * s;
      const fy = y + (rnd() - .5) * 15 * s;
      c.strokeStyle = '#3f702f';
      c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx + (rnd() - .5) * 2, fy - 5); c.stroke();
      const col = ['#f4d36d', '#f3eee0', '#d87f8f', '#b7a9e7'][Math.floor(rnd() * 4)];
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * TAU;
        ellipse(c, fx + Math.cos(a) * 2.3, fy - 6 + Math.sin(a) * 2.3, 1.8, 1.8, col);
      }
      ellipse(c, fx, fy - 6, 1.2, 1.2, '#c48c2f');
    }
  }

  function drawFence(c, x, y, w, s) {
    c.save();
    c.translate(x, y);
    c.strokeStyle = '#6b4b2b';
    c.lineWidth = 2.2 * s;
    for (let i = 0; i <= w; i += 13 * s) {
      c.beginPath();
      c.moveTo(i, 4 * s); c.lineTo(i + 1, -15 * s);
      c.stroke();
      c.fillStyle = '#83633b';
      c.beginPath(); c.moveTo(i - 1, -15 * s); c.lineTo(i + 1, -20 * s); c.lineTo(i + 3, -15 * s); c.fill();
    }
    c.lineWidth = 1.8 * s;
    c.beginPath(); c.moveTo(0, -10 * s); c.lineTo(w, -12 * s); c.stroke();
    c.beginPath(); c.moveTo(0, -2 * s); c.lineTo(w, -4 * s); c.stroke();
    c.restore();
  }

  function drawPond(c, x, y, rx, ry) {
    c.save();
    c.translate(x, y);
    ellipse(c, 3, 5, rx + 5, ry + 4, 'rgba(21,40,21,.22)');
    c.beginPath();
    c.ellipse(0, 0, rx, ry, 0, 0, TAU);
    const grad = c.createRadialGradient(-rx * .25, -ry * .2, 4, 0, 0, rx);
    grad.addColorStop(0, '#77b5ae');
    grad.addColorStop(.55, '#4b9195');
    grad.addColorStop(1, '#33717c');
    c.fillStyle = grad; c.fill();
    c.strokeStyle = '#315d50'; c.lineWidth = 3; c.stroke();
    c.beginPath();
    c.ellipse(-rx * .16, -ry * .17, rx * .55, ry * .47, .08, 0, Math.PI * 1.5);
    c.strokeStyle = 'rgba(193,231,215,.3)'; c.lineWidth = 2; c.stroke();
    // lily pads
    const pads = [[-72, 10, 15], [42, -19, 12], [75, 24, 9], [-18, 32, 10]];
    for (const p of pads) {
      c.save(); c.translate(p[0], p[1]); c.rotate(-0.3);
      c.beginPath(); c.arc(0, 0, p[2], .35, TAU - .35); c.closePath();
      c.fillStyle = '#4f8d4a'; c.fill();
      c.strokeStyle = '#326230'; c.lineWidth = 1.2; c.stroke();
      c.beginPath(); c.moveTo(p[2] * .8, 0); c.lineTo(0, 0); c.strokeStyle = '#326230'; c.stroke();
      c.restore();
    }
    c.restore();
  }

  function drawHayBale(c, x, y, s) {
    c.save();
    c.translate(x, y);
    c.rotate(-.08);
    ellipse(c, 2, 6, 18 * s, 5 * s, 'rgba(25,34,18,.2)');
    c.fillStyle = '#c9a856';
    c.strokeStyle = '#7b632f';
    c.lineWidth = 1.4;
    roundRect(c, -16 * s, -10 * s, 32 * s, 18 * s, 7 * s);
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(111,86,36,.55)';
    c.lineWidth = 1;
    for (let i = -10; i <= 10; i += 5) {
      c.beginPath(); c.moveTo(i * s, -9 * s); c.lineTo(i * s + 2 * s, 7 * s); c.stroke();
    }
    c.strokeStyle = '#8b6d35';
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(-8 * s, -10 * s); c.lineTo(-8 * s, 8 * s); c.stroke();
    c.beginPath(); c.moveTo(8 * s, -10 * s); c.lineTo(8 * s, 8 * s); c.stroke();
    c.fillStyle = 'rgba(248,222,150,.35)';
    c.beginPath(); c.ellipse(-4 * s, -6 * s, 8 * s, 2.2 * s, -.1, 0, TAU); c.fill();
    c.restore();
  }

  function drawSheep(c, x, y, s) {
    c.save();
    c.translate(x, y);
    ellipse(c, 1, 4, 12 * s, 4 * s, 'rgba(22,35,18,.18)');
    c.strokeStyle = '#5f543d';
    c.lineWidth = 1.6;
    for (const lx of [-5, 5]) {
      c.beginPath(); c.moveTo(lx * s, 0); c.lineTo(lx * s + 1, 7 * s); c.stroke();
    }
    c.fillStyle = '#ede7d4';
    c.strokeStyle = '#a49d86';
    c.lineWidth = 1;
    c.beginPath();
    c.ellipse(0, -4 * s, 11 * s, 7 * s, 0, 0, TAU);
    c.fill(); c.stroke();
    for (const [bx, by, br] of [[-6, -7, 4], [1, -9, 4], [7, -6, 3.5], [-10, -2, 3.4], [10, -1, 3.2]]) {
      c.beginPath(); c.arc(bx * s, by * s, br * s, 0, TAU); c.fill();
    }
    c.fillStyle = '#5b5142';
    c.beginPath(); c.ellipse(-10 * s, -6 * s, 3.4 * s, 2.8 * s, -.2, 0, TAU); c.fill();
    c.fillStyle = '#e8e3d5';
    c.beginPath(); c.arc(-11.5 * s, -6.5 * s, 1.2 * s, 0, TAU); c.fill();
    c.fillStyle = '#3e382d';
    c.beginPath(); c.arc(-11 * s, -6.2 * s, .7 * s, 0, TAU); c.fill();
    c.restore();
  }

  function drawRuinedArch(c, x, y, s) {
    c.save();
    c.translate(x, y);
    ellipse(c, 3, 8, 37 * s, 11 * s, 'rgba(22,34,18,.2)');
    c.fillStyle = '#8b8b76';
    c.strokeStyle = '#565a49';
    c.lineWidth = 2;
    // two pillars
    for (const side of [-1, 1]) {
      const px = side * 18 * s;
      c.beginPath();
      c.moveTo(px - 8 * s, 6 * s);
      c.lineTo(px - 6 * s, -31 * s);
      c.lineTo(px + 6 * s, -31 * s);
      c.lineTo(px + 8 * s, 6 * s);
      c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(72,76,59,.5)'; c.lineWidth = 1;
      for (let yy = -20; yy < 4; yy += 9) {
        c.beginPath(); c.moveTo(px - 7 * s, yy * s); c.lineTo(px + 7 * s, yy * s); c.stroke();
      }
      c.strokeStyle = '#565a49'; c.lineWidth = 2;
      c.fillStyle = '#9a9a83';
      c.fillRect(px - 10 * s, -35 * s, 20 * s, 6 * s);
      c.strokeRect(px - 10 * s, -35 * s, 20 * s, 6 * s);
    }
    // broken lintel
    c.fillStyle = '#969781';
    c.beginPath();
    c.moveTo(-29 * s, -37 * s);
    c.lineTo(6 * s, -38 * s);
    c.lineTo(8 * s, -45 * s);
    c.lineTo(-28 * s, -44 * s);
    c.closePath(); c.fill(); c.stroke();
    // cracks and moss
    c.strokeStyle = 'rgba(73,77,59,.6)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(-25 * s, -41 * s); c.lineTo(-20 * s, -37 * s); c.lineTo(-16 * s, -40 * s); c.stroke();
    c.fillStyle = '#5f7f42';
    c.beginPath(); c.ellipse(-19 * s, -34 * s, 6 * s, 2.5 * s, -.25, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(17 * s, -20 * s, 4 * s, 2 * s, .4, 0, TAU); c.fill();
    c.restore();
  }

  function drawLogPile(c, x, y, s) {
    c.save();
    c.translate(x, y);
    ellipse(c, 1, 5, 22 * s, 7 * s, 'rgba(22,34,18,.2)');
    for (let i = 0; i < 4; i++) {
      const ly = -i * 5 * s;
      const lx = (i % 2) * 4 * s;
      c.fillStyle = '#8a6039';
      c.strokeStyle = '#4c341f';
      c.lineWidth = 1.2;
      roundRect(c, -16 * s + lx, ly - 5 * s, 31 * s, 7 * s, 3 * s);
      c.fill(); c.stroke();
      c.fillStyle = '#c39a61';
      c.beginPath(); c.ellipse(15 * s + lx, ly - 1.5 * s, 3.2 * s, 3.5 * s, 0, 0, TAU); c.fill();
      c.strokeStyle = '#75532e'; c.lineWidth = .8;
      c.beginPath(); c.ellipse(15 * s + lx, ly - 1.5 * s, 1.5 * s, 1.8 * s, 0, 0, TAU); c.stroke();
    }
    c.restore();
  }

  function drawWindmillBase(c, x, y, s) {
    c.save();
    c.translate(x, y);
    ellipse(c, 3, 43 * s, 38 * s, 12 * s, 'rgba(20,39,19,.24)');
    c.fillStyle = '#e3d5b0';
    c.strokeStyle = '#6c5837';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-20 * s, 42 * s);
    c.lineTo(-13 * s, -20 * s);
    c.lineTo(13 * s, -20 * s);
    c.lineTo(20 * s, 42 * s);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#a6523c';
    c.beginPath();
    c.moveTo(-22 * s, -19 * s);
    c.lineTo(0, -43 * s);
    c.lineTo(22 * s, -19 * s);
    c.closePath(); c.fill();
    c.strokeStyle = '#663125'; c.stroke();
    c.fillStyle = '#5b4028';
    c.fillRect(-5 * s, 21 * s, 10 * s, 21 * s);
    c.fillRect(-11 * s, -7 * s, 6 * s, 7 * s);
    c.fillStyle = '#9fbec1';
    c.fillRect(-10 * s, -6 * s, 4 * s, 5 * s);
    c.restore();
  }

  function drawCastle(c, x, y, s) {
    c.save();
    c.translate(x, y);
    ellipse(c, 0, 102 * s, 125 * s, 27 * s, 'rgba(18,33,17,.28)');
    // rear keep
    c.fillStyle = '#b3a98d';
    c.strokeStyle = '#5e5948';
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(-74 * s, -50 * s);
    c.lineTo(-58 * s, -115 * s);
    c.lineTo(58 * s, -115 * s);
    c.lineTo(74 * s, -50 * s);
    c.closePath(); c.fill(); c.stroke();
    // keep top
    c.fillStyle = '#c5baa0';
    c.fillRect(-48 * s, -138 * s, 96 * s, 27 * s);
    c.strokeRect(-48 * s, -138 * s, 96 * s, 27 * s);
    for (let i = -48; i <= 48; i += 24) {
      c.fillStyle = '#c5baa0'; c.fillRect(i * s, -152 * s, 13 * s, 16 * s);
      c.strokeRect(i * s, -152 * s, 13 * s, 16 * s);
    }
    // side towers
    for (const side of [-1, 1]) {
      const tx = side * 82 * s;
      c.fillStyle = '#c0b396';
      c.fillRect(tx - 24 * s, -73 * s, 48 * s, 118 * s);
      c.strokeStyle = '#5e5948'; c.strokeRect(tx - 24 * s, -73 * s, 48 * s, 118 * s);
      for (let i = -24; i <= 24; i += 16) {
        c.fillStyle = '#c7ba9f'; c.fillRect(tx + i * s, -85 * s, 9 * s, 13 * s);
        c.strokeRect(tx + i * s, -85 * s, 9 * s, 13 * s);
      }
      c.fillStyle = '#9f4f3d';
      c.beginPath();
      c.moveTo(tx - 28 * s, -86 * s); c.lineTo(tx, -119 * s); c.lineTo(tx + 28 * s, -86 * s); c.closePath();
      c.fill(); c.strokeStyle = '#673328'; c.stroke();
      c.fillStyle = '#6e7f83';
      c.fillRect(tx - 5 * s, -51 * s, 10 * s, 17 * s);
    }
    // front wall
    c.fillStyle = '#b9ad91';
    c.strokeStyle = '#5d5949';
    c.fillRect(-75 * s, -47 * s, 150 * s, 92 * s);
    c.strokeRect(-75 * s, -47 * s, 150 * s, 92 * s);
    for (let i = -75; i <= 75; i += 25) {
      c.fillStyle = '#c6ba9f'; c.fillRect(i * s, -59 * s, 14 * s, 14 * s);
      c.strokeRect(i * s, -59 * s, 14 * s, 14 * s);
    }
    // stone blocks
    c.strokeStyle = 'rgba(93,83,64,.32)';
    c.lineWidth = 1;
    for (let yy = -30; yy < 45; yy += 15) {
      c.beginPath(); c.moveTo(-70 * s, yy * s); c.lineTo(70 * s, yy * s); c.stroke();
      const off = (yy / 15) % 2 === 0 ? 0 : 13;
      for (let xx = -68 + off; xx < 70; xx += 26) {
        c.beginPath(); c.moveTo(xx * s, yy * s); c.lineTo(xx * s, (yy + 15) * s); c.stroke();
      }
    }
    // gate
    c.fillStyle = '#3c3326';
    c.strokeStyle = '#2e281e'; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-25 * s, 45 * s);
    c.lineTo(-25 * s, -5 * s);
    c.quadraticCurveTo(0, -36 * s, 25 * s, -5 * s);
    c.lineTo(25 * s, 45 * s); c.closePath(); c.fill(); c.stroke();
    for (let i = -18; i <= 18; i += 9) {
      c.strokeStyle = 'rgba(175,149,95,.33)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(i * s, -18 * s); c.lineTo(i * s, 44 * s); c.stroke();
    }
    // banners
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side * 46 * s, -58 * s);
      c.fillStyle = '#9f4132';
      c.beginPath(); c.moveTo(-7 * s, 0); c.lineTo(7 * s, 0); c.lineTo(6 * s, 40 * s); c.lineTo(0, 33 * s); c.lineTo(-6 * s, 40 * s); c.closePath(); c.fill();
      c.strokeStyle = '#5e2b23'; c.stroke();
      c.fillStyle = '#e6c16b'; c.beginPath(); c.arc(0, 14 * s, 3 * s, 0, TAU); c.fill();
      c.restore();
    }
    c.restore();
  }

  function drawCave(c, x, y, s) {
    c.save();
    c.translate(x, y);
    ellipse(c, 22 * s, 8 * s, 72 * s, 29 * s, 'rgba(16,28,15,.28)');
    c.beginPath();
    c.moveTo(-45 * s, 52 * s);
    c.quadraticCurveTo(-50 * s, -34 * s, 8 * s, -52 * s);
    c.quadraticCurveTo(69 * s, -37 * s, 73 * s, 52 * s);
    c.closePath();
    c.fillStyle = '#6e705c'; c.fill();
    c.strokeStyle = '#454839'; c.lineWidth = 3; c.stroke();
    c.beginPath();
    c.moveTo(-14 * s, 47 * s);
    c.quadraticCurveTo(-19 * s, -11 * s, 22 * s, -24 * s);
    c.quadraticCurveTo(54 * s, -11 * s, 49 * s, 47 * s);
    c.closePath();
    c.fillStyle = '#151c13'; c.fill();
    c.strokeStyle = '#3b3c2e'; c.lineWidth = 2; c.stroke();
    c.beginPath();
    c.moveTo(50 * s, -42 * s); c.quadraticCurveTo(78 * s, -55 * s, 88 * s, -24 * s);
    c.strokeStyle = 'rgba(90,92,70,.7)'; c.lineWidth = 2; c.stroke();
    c.restore();
  }

  function buildBackground() {
    const rnd = mulberry32(20261101);
    // base grass
    const grad = bg.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#7aae4b');
    grad.addColorStop(.52, '#6ca044');
    grad.addColorStop(1, '#57873a');
    bg.fillStyle = grad;
    bg.fillRect(0, 0, W, H);
    // large soft patches
    for (let i = 0; i < 45; i++) {
      const x = rnd() * W, y = rnd() * H, r = 60 + rnd() * 160;
      const g = bg.createRadialGradient(x, y, 0, x, y, r);
      const light = rnd() > .47;
      g.addColorStop(0, light ? 'rgba(172,204,112,.15)' : 'rgba(47,91,40,.12)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      bg.fillStyle = g;
      bg.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // field texture: grass blades and clover, kept clear of the road
    bg.save();
    for (let i = 0; i < 760; i++) {
      const x = rnd() * W, y = rnd() * H;
      const near = gamePath.nearest(x, y).dist;
      if (near < 48) continue;
      let nearPad = false;
      for (const p of PADS) {
        if (dist2(x, y, p.x, p.y) < 48 * 48) { nearPad = true; break; }
      }
      if (nearPad) continue;
      bg.globalAlpha = .1 + rnd() * .15;
      bg.strokeStyle = rnd() > .45 ? '#a9cc70' : '#3e6a31';
      bg.lineWidth = .9 + rnd() * .5;
      bg.beginPath();
      const bx = x, by = y;
      bg.moveTo(bx, by);
      bg.quadraticCurveTo(bx + 1.5, by - 4, bx + (rnd() - .5) * 4, by - 7 - rnd() * 4);
      bg.moveTo(bx - 1, by);
      bg.quadraticCurveTo(bx - 3, by - 3, bx - 4 - rnd() * 2, by - 6);
      bg.stroke();
      if (rnd() < .13) {
        bg.globalAlpha = .22;
        bg.fillStyle = rnd() > .5 ? '#d7e9b2' : '#4f803b';
        for (let k = 0; k < 3; k++) {
          const a = k / 3 * TAU + rnd();
          bg.beginPath(); bg.arc(bx + Math.cos(a) * 2.2, by + Math.sin(a) * 2.2, 1.4, 0, TAU); bg.fill();
        }
      }
    }
    bg.restore();

    // farm field upper right / top
    bg.save();
    bg.translate(706, 62);
    bg.rotate(-0.05);
    bg.fillStyle = '#b09a56';
    bg.strokeStyle = '#8b763d';
    bg.lineWidth = 2;
    bg.beginPath();
    bg.moveTo(-123, -43); bg.lineTo(118, -43); bg.lineTo(144, 82); bg.lineTo(-151, 82); bg.closePath();
    bg.fill(); bg.stroke();
    for (let i = -110; i < 130; i += 18) {
      bg.strokeStyle = 'rgba(228,203,120,.55)'; bg.lineWidth = 2;
      bg.beginPath(); bg.moveTo(i, -38); bg.lineTo(i + 7, 76); bg.stroke();
      bg.strokeStyle = 'rgba(126,99,43,.4)'; bg.lineWidth = 1;
      bg.beginPath(); bg.moveTo(i + 4, -35); bg.lineTo(i + 11, 74); bg.stroke();
    }
    bg.restore();
    drawWindmillBase(bg, 737, 109, 1.07);

    // wide dirt path
    drawPathShape(bg, 90, 'rgba(63,45,24,.22)', 5);
    drawPathShape(bg, 82, '#5e4628', 0);
    drawPathShape(bg, 68, '#c6a36d', 0);
    drawPathShape(bg, 56, '#d7b67d', 0);
    // broad dirt mottling gives the road a hand-painted, worn texture
    bg.save();
    for (let i = 12; i < PATH.length; i += 7) {
      const p = PATH[i];
      const a = PATH[Math.max(0, i - 2)];
      const b = PATH[Math.min(PATH.length - 1, i + 2)];
      const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
      const off = (rnd() - .5) * 48;
      const x = p.x + Math.cos(ang) * off;
      const y = p.y + Math.sin(ang) * off;
      bg.globalAlpha = .045 + rnd() * .06;
      bg.fillStyle = rnd() > .52 ? '#f0d29a' : '#8a683b';
      bg.beginPath();
      bg.ellipse(x, y, 5 + rnd() * 11, 2.5 + rnd() * 4, ang + (rnd() - .5) * .8, 0, TAU);
      bg.fill();
    }
    // occasional cracks
    bg.globalAlpha = .15;
    bg.strokeStyle = '#7b5a32';
    bg.lineWidth = 1;
    for (let i = 50; i < PATH.length; i += 53) {
      const p = PATH[i];
      const a = PATH[i - 3], b = PATH[Math.min(PATH.length - 1, i + 3)];
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const x = p.x, y = p.y;
      bg.beginPath();
      bg.moveTo(x - 5, y - 2);
      bg.lineTo(x + 2, y + 1);
      bg.lineTo(x + 7, y - 3);
      bg.stroke();
    }
    bg.restore();
    // path texture
    bg.save();
    for (let i = 16; i < PATH.length; i += 9) {
      const p = PATH[i];
      const a = PATH[Math.max(0, i - 1)];
      const b = PATH[Math.min(PATH.length - 1, i + 1)];
      const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
      const off = (rnd() - .5) * 47;
      const x = p.x + Math.cos(ang) * off;
      const y = p.y + Math.sin(ang) * off;
      bg.globalAlpha = .2 + rnd() * .18;
      bg.fillStyle = rnd() > .4 ? '#f3d69d' : '#8e6d40';
      bg.beginPath(); bg.ellipse(x, y, 1.8 + rnd() * 4.2, 1.1 + rnd() * 2.5, rnd() * TAU, 0, TAU); bg.fill();
    }
    // wheel ruts very subtly
    bg.globalAlpha = .16;
    bg.strokeStyle = '#79582f';
    bg.lineWidth = 2.4;
    bg.setLineDash([16, 26]);
    for (const off of [-10, 10]) {
      bg.beginPath();
      for (let i = 0; i < PATH.length; i += 4) {
        const p = PATH[i];
        const a = PATH[Math.max(0, i - 2)];
        const b = PATH[Math.min(PATH.length - 1, i + 2)];
        const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
        const x = p.x + Math.cos(ang) * off;
        const y = p.y + Math.sin(ang) * off;
        if (i === 0) bg.moveTo(x, y); else bg.lineTo(x, y);
      }
      bg.stroke();
    }
    bg.setLineDash([]);
    bg.restore();
    // path grass edging
    bg.save();
    for (let i = 6; i < PATH.length; i += 4) {
      const p = PATH[i];
      const a = PATH[Math.max(0, i - 2)];
      const b = PATH[Math.min(PATH.length - 1, i + 2)];
      const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
      for (const side of [-1, 1]) {
        if (rnd() > .57) continue;
        const off = 37 + rnd() * 7;
        const x = p.x + Math.cos(ang) * off * side;
        const y = p.y + Math.sin(ang) * off * side;
        bg.strokeStyle = rnd() > .4 ? '#436f31' : '#5d873d';
        bg.lineWidth = 1.2;
        bg.beginPath();
        bg.moveTo(x, y);
        bg.quadraticCurveTo(x + (rnd() - .5) * 5, y - 5, x + (rnd() - .5) * 8, y - 8 - rnd() * 4);
        bg.stroke();
      }
    }
    bg.restore();

    // pond
    drawPond(bg, 632, 659, 160, 66);

    // forest clusters
    const trees = [
      [28, 33, 1.18, 1], [78, 25, .9, 2], [145, 44, 1.06, 3], [36, 128, .95, 4], [20, 250, .75, 5],
      [290, 42, 1.05, 6], [337, 31, .85, 7], [448, 36, 1.1, 8], [501, 52, .8, 9],
      [799, 24, 1.15, 10], [865, 51, .9, 11], [954, 27, 1.1, 12], [1205, 45, 1.0, 13],
      [1246, 137, .88, 14], [1264, 222, .76, 15],
      [18, 461, .93, 16], [26, 570, 1.14, 17], [94, 673, 1.1, 18], [183, 686, .92, 19],
      [274, 668, 1.0, 20], [356, 690, .82, 21], [449, 672, 1.05, 22],
      [824, 688, .9, 23], [897, 674, 1.12, 24], [1001, 690, .88, 25], [1111, 665, 1.06, 26],
      [1230, 594, .92, 27]
    ];
    for (const [x, y, s, seed] of trees) {
      if (seed % 3 === 0) drawPine(bg, x, y, s);
      else drawTree(bg, x, y, s, seed * 91);
    }

    // bushes & rocks around borders and empty glades
    const bushes = [
      [212, 70, .8], [555, 85, .7], [912, 116, .82], [1088, 96, .72], [1178, 215, .68],
      [56, 320, .78], [93, 397, .6], [210, 585, .82], [284, 561, .6], [415, 630, .85],
      [786, 620, .78], [949, 601, .7], [1126, 615, .75], [1237, 518, .72],
      [320, 470, .6], [647, 240, .62], [731, 426, .55], [952, 397, .62], [1067, 246, .58], [1140, 173, .62]
    ];
    for (let i = 0; i < bushes.length; i++) drawBush(bg, bushes[i][0], bushes[i][1], bushes[i][2], 500 + i);
    const rocks = [
      [104, 187, .8], [306, 80, .6], [525, 70, .5], [1183, 98, .82], [1260, 320, .72],
      [80, 630, .7], [360, 601, .55], [879, 640, .6], [1058, 635, .65], [1207, 670, .65],
      [403, 420, .42], [708, 290, .38], [944, 482, .44]
    ];
    for (let i = 0; i < rocks.length; i++) drawRock(bg, rocks[i][0], rocks[i][1], rocks[i][2], 700 + i);
    const flowers = [
      [150, 300, .8], [230, 275, .7], [385, 315, .8], [560, 610, .7], [742, 583, .7],
      [946, 556, .8], [1080, 560, .7], [1165, 235, .7], [1006, 196, .6], [660, 174, .65],
      [760, 128, .6], [534, 428, .6], [846, 222, .6], [1114, 522, .65], [297, 528, .6]
    ];
    for (let i = 0; i < flowers.length; i++) drawFlowers(bg, flowers[i][0], flowers[i][1], flowers[i][2], 900 + i);

    // little landmarks in the clearings
    drawRuinedArch(bg, 652, 421, 1.02);
    drawLogPile(bg, 267, 601, .95);
    drawHayBale(bg, 933, 643, .9);
    drawHayBale(bg, 978, 658, .72);
    drawSheep(bg, 704, 220, .78);
    drawSheep(bg, 739, 235, .66);
    drawSheep(bg, 930, 108, .74);

    // fences near field
    drawFence(bg, 835, 133, 125, .85);
    drawFence(bg, 1082, 621, 118, .8);

    // castle & cave
    drawCastle(bg, 1220, 424, 1.08);
    drawCave(bg, -10, 372, 1.12);

    // small trail sign near start
    bg.save();
    bg.translate(102, 414);
    bg.rotate(-0.08);
    bg.fillStyle = '#6e4b2b';
    bg.fillRect(-2, 0, 4, 48);
    bg.fillStyle = '#d1ae73';
    bg.strokeStyle = '#624524'; bg.lineWidth = 2;
    bg.beginPath(); bg.moveTo(-30, -2); bg.lineTo(25, -9); bg.lineTo(31, 4); bg.lineTo(-24, 9); bg.closePath(); bg.fill(); bg.stroke();
    bg.fillStyle = '#6b4a28'; bg.font = '700 9px Georgia'; bg.textAlign = 'center';
    bg.fillText('翠谷', 0, 2);
    bg.restore();

    // tower pad bases
    for (const p of PADS) {
      bg.save();
      bg.translate(p.x, p.y);
      ellipse(bg, 2, 8, 35, 12, 'rgba(25,38,20,.25)');
      ellipse(bg, 0, 0, 31, 27, '#5b5e4d');
      ellipse(bg, 0, -2, 27, 23, '#b5ac91');
      ellipse(bg, 0, -3, 22, 18, '#c8bfa2');
      bg.strokeStyle = 'rgba(89,87,68,.6)'; bg.lineWidth = 1;
      bg.beginPath(); bg.arc(0, -3, 16, 0.2, 2.2); bg.stroke();
      bg.beginPath(); bg.arc(0, -3, 11, 3.4, 5.3); bg.stroke();
      bg.fillStyle = '#817c65';
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU + .45;
        bg.beginPath(); bg.arc(Math.cos(a) * 24, -3 + Math.sin(a) * 19, 2, 0, TAU); bg.fill();
      }
      bg.restore();
    }
  }

  buildBackground();

  // -------------------------------------------------------
  // Ambient dynamic scenery
  // -------------------------------------------------------
  const ambient = {
    birds: [
      { x: 420, y: 120, s: .9, phase: 0.2, speed: 7, range: 90, baseX: 380, baseY: 96 },
      { x: 466, y: 132, s: .7, phase: 1.7, speed: 8, range: 74, baseX: 420, baseY: 110 }
    ],
    butterflies: [
      { x: 330, y: 300, phase: 0.3, speed: 1.1, baseX: 330, baseY: 300 },
      { x: 800, y: 570, phase: 2.1, speed: .8, baseX: 800, baseY: 570 },
      { x: 1085, y: 220, phase: 4.2, speed: 1.3, baseX: 1085, baseY: 220 }
    ],
    leaves: []
  };

  // -------------------------------------------------------
  // Game state
  // -------------------------------------------------------
  const G = {
    phase: 'menu',            // menu | playing | paused | ended
    paused: false,
    speed: 1,
    gold: 300,
    lives: 20,
    maxLives: 20,
    difficulty: 'normal',
    enemyHpMul: 1,
    enemyDmgMul: 1,
    waveIndex: 0,
    waveActive: false,
    waveName: '',
    waveReward: 0,
    countdown: 18,
    spawnEvents: [],
    spawnIndex: 0,
    spawnElapsed: 0,
    waveSpawnTotal: 0,
    enemies: [],
    towers: [],
    projectiles: [],
    fighters: [],
    particles: [],
    texts: [],
    strikes: [],
    pads: PADS.map(p => ({ ...p, tower: null, hover: false })),
    selectedPad: null,
    selectedTower: null,
    aimSpell: null,
    cooldowns: { meteor: 0, reinforce: 0 },
    stats: { kills: 0, goldEarned: 0, leaked: 0, damage: 0, startTime: 0 },
    shake: 0,
    shakeX: 0,
    shakeY: 0,
    hitFlash: 0,
    visualTime: 0,
    endless: false,
    boss: null,
    endTimer: 0,
    hintTimer: 0,
    hintText: '',
    lastHud: {},
    tutorial: {
      firstTower: false, firstWave: false, firstLeak: false,
      flying: false, armor: false, troll: false, boss: false, spell: false
    },
    demo: false
  };

  const DOM = {
    hud: $('hud'), gold: $('hudGold'), lives: $('hudLives'), wave: $('hudWave'),
    waveState: $('hudWaveState'), waveCall: $('waveCall'), waveCallKicker: $('waveCallKicker'),
    waveCallSub: $('waveCallSub'), waveCallBody: $('waveCallBody'), waveCallTime: $('waveCallTime'),
    callBtn: $('callBtn'), callBonus: $('callBonus'), preview: $('enemyPreview'), previewIcons: $('previewIcons'),
    hint: $('hint'), hintText: $('hintText'), radial: $('radialMenu'), radialHub: document.querySelector('.radial-hub'),
    towerPanel: $('towerPanel'), tpIcon: $('tpIcon'), tpName: $('tpName'), tpLevel: $('tpLevel'),
    tpDesc: $('tpDesc'), tpStats: $('tpStats'), upgradeBtn: $('upgradeBtn'), upgradeLabel: $('upgradeLabel'),
    upgradeCost: $('upgradeCost'), sellBtn: $('sellBtn'), sellValue: $('sellValue'),
    spellBar: $('spellBar'), meteorBtn: $('meteorBtn'), reinforceBtn: $('reinforceBtn'),
    meteorCd: $('meteorCd'), reinforceCd: $('reinforceCd'), aimHint: $('aimHint'),
    pauseBanner: $('pauseBanner'), pauseBtn: $('pauseBtn'), speedBtn: $('speedBtn'), speedText: $('speedText'),
    soundBtn: $('soundBtn'), toastLayer: $('toastLayer'), startScreen: $('startScreen'),
    helpScreen: $('helpScreen'), endScreen: $('endScreen'), loading: $('loading'),
    endKicker: $('endKicker'), endTitle: $('endTitle'), endStars: $('endStars'),
    endMessage: $('endMessage'), endWave: $('endWave'), endKills: $('endKills'),
    endLives: $('endLives'), endScore: $('endScore'), endRecord: $('endRecord'),
    endPrimaryBtn: $('endPrimaryBtn'), endSecondaryBtn: $('endSecondaryBtn'), endEndlessBtn: $('endEndlessBtn'),
    bestRecord: $('bestRecord'), startSoundBtn: $('startSoundBtn'), pauseBtnIcon: $('pauseBtn')
  };

  let mouse = { x: W / 2, y: H / 2, inside: false };
  let lastFrame = nowMs();

  // -------------------------------------------------------
  // Small visual helpers for entities
  // -------------------------------------------------------
  function addParticle(p) {
    if (G.particles.length > 750) G.particles.shift();
    G.particles.push({
      x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0,
      life: p.life || 0.6, max: p.life || 0.6,
      size: p.size || 3, color: p.color || '#f4d274',
      gravity: p.gravity == null ? 0 : p.gravity,
      drag: p.drag == null ? 0.98 : p.drag,
      kind: p.kind || 'dot', rot: p.rot || Math.random() * TAU,
      spin: p.spin || 0, alpha: p.alpha == null ? 1 : p.alpha
    });
  }

  function burst(x, y, color, count, speed, opts) {
    opts = opts || {};
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const s = (opts.minSpeed || speed * .25) + Math.random() * speed;
      addParticle({
        x: x + (Math.random() - .5) * 5, y: y + (Math.random() - .5) * 5,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - (opts.up || 0),
        life: (opts.life || .55) * (.65 + Math.random() * .65),
        size: (opts.size || 2.5) * (.6 + Math.random() * .8),
        color: Array.isArray(color) ? color[Math.floor(Math.random() * color.length)] : color,
        gravity: opts.gravity == null ? 90 : opts.gravity,
        drag: opts.drag == null ? .96 : opts.drag,
        kind: opts.kind || 'dot',
        alpha: opts.alpha == null ? 1 : opts.alpha
      });
    }
  }

  function floatText(x, y, text, color, size) {
    G.texts.push({ x, y, text, color: color || '#ffe7a6', life: 1.15, max: 1.15, size: size || 14, vy: -24 });
  }

  function ring(x, y, color, startR, endR, life) {
    addParticle({ x, y, kind: 'ring', color: color || '#ffe4a0', life: life || .45, size: startR || 4, vx: endR || 40, alpha: .9 });
  }

  function addShake(amount) { G.shake = Math.max(G.shake, amount); }

  function showHint(text, duration) {
    if (!text) return;
    G.hintText = text;
    G.hintTimer = duration || 6;
    DOM.hintText.textContent = text;
    DOM.hint.classList.remove('is-hidden');
  }

  function hideHint() {
    G.hintTimer = 0;
    DOM.hint.classList.add('is-hidden');
  }

  function toast(text, kind) {
    while (DOM.toastLayer.children.length >= 4) DOM.toastLayer.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = text;
    DOM.toastLayer.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  // -------------------------------------------------------
  // Path-based entity helpers
  // -------------------------------------------------------
  function pathPosAt(d, lane) {
    const p = gamePath.posAt(clamp(d, 0, PATH_LENGTH));
    let x = p.x, y = p.y;
    if (d < 0) {
      x += Math.cos(p.angle) * d;
      y += Math.sin(p.angle) * d;
    }
    if (lane) {
      x += Math.cos(p.angle + Math.PI / 2) * lane;
      y += Math.sin(p.angle + Math.PI / 2) * lane;
    }
    return { x, y, angle: p.angle };
  }

  // -------------------------------------------------------
  // Enemy
  // -------------------------------------------------------
  class Enemy {
    constructor(type, wave) {
      const def = ENEMY_TYPES[type];
      this.type = type;
      this.def = def;
      const hpScale = (1 + (wave - 1) * 0.07 + Math.max(0, wave - 15) * 0.05) * G.enemyHpMul;
      const dmgScale = (1 + (wave - 1) * 0.032 + Math.max(0, wave - 15) * 0.04) * G.enemyDmgMul;
      this.maxHp = Math.round(def.hp * hpScale);
      this.hp = this.maxHp;
      this.speed = def.speed * (0.94 + Math.random() * 0.12);
      this.damage = def.damage * dmgScale;
      this.armor = def.armor + Math.floor(Math.max(0, wave - 15) / 4);
      this.reward = Math.round(def.reward * (1 + Math.max(0, wave - 6) * 0.012));
      this.dist = -28 - Math.random() * 22;
      this.lane = (Math.random() - .5) * (def.boss ? 8 : 22);
      this.x = 0; this.y = 0; this.angle = 0;
      this.anim = Math.random() * 10;
      this.flash = 0;
      this.dead = false;
      this.blockedBy = null;
      this.attackTimer = 0.35 + Math.random() * .4;
      this.healTimer = 1.3;
      this.slowTimer = 0;
      this.frenzyTimer = 0;
      this.burn = null;
      this.regenAcc = 0;
      this.roarTimer = 5.5 + Math.random() * 2;
      this.walked = 0;
      this.spawnFlash = 1;
      this.hitSoundAt = 0;
      this.reached = false;
      this.aura = 0;
      this.updatePosition();
    }
    updatePosition() {
      const p = pathPosAt(this.dist, this.lane);
      this.x = p.x; this.y = p.y; this.angle = p.angle;
    }
    update(dt) {
      if (this.dead || this.reached) return;
      this.anim += dt;
      this.flash = Math.max(0, this.flash - dt * 7);
      this.spawnFlash = Math.max(0, this.spawnFlash - dt * 2.5);
      this.aura += dt;

      if (this.burn && this.burn.time > 0) {
        this.burn.time -= dt;
        this.hp -= this.burn.dps * dt;
        if (Math.random() < dt * 13) {
          addParticle({
            x: this.x + (Math.random() - .5) * 10, y: this.y - 8 - Math.random() * 16,
            vx: (Math.random() - .5) * 8, vy: -22 - Math.random() * 20,
            life: .35, size: 2.5, color: Math.random() > .4 ? '#f5a13d' : '#e05730',
            gravity: -14, kind: 'dot'
          });
        }
        if (this.hp <= 0) { this.die(); return; }
      }

      if (this.slowTimer > 0) this.slowTimer -= dt;
      if (this.frenzyTimer > 0) this.frenzyTimer -= dt;
      if (this.def.regen) {
        this.regenAcc += this.def.regen * dt;
        if (this.regenAcc >= 4 && this.hp < this.maxHp) {
          const heal = Math.min(4, this.maxHp - this.hp);
          this.hp += heal; this.regenAcc = 0;
          addParticle({ x: this.x + (Math.random() - .5) * 18, y: this.y - 12, vx: 0, vy: -12, life: .5, size: 2, color: '#9bd06b', kind: 'dot' });
        }
      }

      if (this.def.healer) {
        this.healTimer -= dt;
        if (this.healTimer <= 0) {
          this.healTimer = 2.8;
          let healed = false;
          for (const e of G.enemies) {
            if (e === this || e.dead || e.hp >= e.maxHp || dist(e.x, e.y, this.x, this.y) > 92) continue;
            e.heal(Math.max(10, this.maxHp * 0.1));
            healed = true;
          }
          if (healed) {
            this.aura = 0;
            ring(this.x, this.y, '#9ee17e', 8, 48, .5);
            floatText(this.x, this.y - 30, '治疗', '#a7e18e', 11);
          }
        }
      }

      if (this.def.boss) {
        this.roarTimer -= dt;
        if (this.roarTimer <= 0) {
          this.roarTimer = 8.5;
          let rallied = 0;
          for (const e of G.enemies) {
            if (e === this || e.dead || e.reached) continue;
            if (dist(e.x, e.y, this.x, this.y) > 320) continue;
            e.frenzyTimer = Math.max(e.frenzyTimer, 4.2);
            rallied++;
            addParticle({ x: e.x, y: e.y - 16, vx: 0, vy: -26, life: .55, size: 2.4, color: '#ef8b52', gravity: -15 });
          }
          ring(this.x, this.y, '#d66547', 20, 190, .65);
          addShake(5);
          audio.play('roar', this.x);
          floatText(this.x, this.y - 118, '战吼！', '#ff9b69', 17);
        }
      }

      if (this.blockedBy) {
        if (this.blockedBy.dead || this.blockedBy.removed || dist(this.x, this.y, this.blockedBy.x, this.blockedBy.y) > 42) {
          this.blockedBy = null;
        }
      }

      if (this.blockedBy) {
        this.attackTimer -= dt;
        if (this.attackTimer <= 0) {
          this.attackTimer = this.def.attackRate;
          const fighter = this.blockedBy;
          fighter.takeDamage(this.damage, this);
          addParticle({ x: fighter.x, y: fighter.y - 12, vx: (Math.random() - .5) * 50, vy: -30, life: .3, size: 2, color: '#f2c178', gravity: 120 });
        }
      } else {
        const slow = this.slowTimer > 0 ? .62 : 1;
        const frenzy = this.frenzyTimer > 0 ? 1.32 : 1;
        this.dist += this.speed * slow * frenzy * dt;
        this.walked += this.speed * slow * frenzy * dt;
        this.updatePosition();
        if (this.dist >= PATH_LENGTH) {
          this.reachEnd();
          return;
        }
      }

      if (this.def.boss && Math.random() < dt * 1.5) {
        addParticle({
          x: this.x + (Math.random() - .5) * 30, y: this.y - 4,
          vx: (Math.random() - .5) * 8, vy: -12, life: .6, size: 2,
          color: '#d6a64e', gravity: -10, kind: 'dot'
        });
      }
    }
    heal(amount) {
      if (this.dead) return;
      this.hp = Math.min(this.maxHp, this.hp + amount);
      addParticle({ x: this.x, y: this.y - 18, vx: 0, vy: -20, life: .6, size: 3, color: '#9fe083', kind: 'dot' });
    }
    takeDamage(amount, kind, source) {
      if (this.dead) return;
      let reduced = amount;
      if (kind === 'physical') reduced = Math.max(1, amount - this.armor);
      else if (kind === 'siege') reduced = Math.max(1, amount - this.armor * .55);
      else if (kind === 'magic') reduced = amount;
      this.hp -= reduced;
      this.flash = 1;
      G.stats.damage += reduced;
      if (kind === 'magic') {
        burst(this.x, this.y - 14, ['#b28bea', '#77ddea', '#e8d2ff'], 3, 45, { life: .28, size: 1.7, gravity: -20 });
      } else {
        burst(this.x, this.y - 14, ['#e8c08e', '#b85e3c'], 2, 35, { life: .22, size: 1.4, gravity: 100 });
      }
      if (this.hp <= 0) this.die(source);
    }
    die(source) {
      if (this.dead) return;
      this.dead = true;
      G.stats.kills++;
      if (this.blockedBy) { this.blockedBy.target = null; this.blockedBy = null; }
      burst(this.x, this.y - 10, ['#6b4a37', '#324227', '#d0a55a'], 12, 95, { life: .5, size: 3, gravity: 80, kind: 'dot' });
      burst(this.x, this.y - 14, ['#f0d16f', '#e3a73f'], this.def.boss ? 32 : 7, this.def.boss ? 160 : 80, { life: .65, size: 2.2, gravity: 40, kind: 'coin' });
      ring(this.x, this.y, this.def.boss ? '#f4ce6b' : '#d8bf78', 4, this.def.boss ? 90 : 34, this.def.boss ? .8 : .4);
      addGold(this.reward, this.x, this.y - 20, true);
      if (this.def.boss) {
        addShake(14);
        floatText(this.x, this.y - 52, '督军已倒下！', '#ffe596', 19);
        audio.play('victory');
      } else {
        audio.play('coin', this.x);
      }
    }
    reachEnd() {
      if (this.reached) return;
      this.reached = true;
      G.stats.leaked += this.def.leak;
      damageBase(this.def.leak, this);
      if (this.blockedBy) { this.blockedBy.target = null; this.blockedBy = null; }
      burst(this.x, this.y - 18, ['#d2a060', '#7c3b2e', '#e7d39d'], 16, 90, { life: .7, size: 3, gravity: 40 });
    }
  }

  // -------------------------------------------------------
  // Fighters: barracks soldiers and summoned militia
  // -------------------------------------------------------
  class Fighter {
    constructor(opts) {
      this.owner = opts.owner || null;          // Tower or null
      this.kind = opts.kind || 'soldier';       // soldier | militia
      this.slot = opts.slot || 0;
      this.homeX = opts.x;
      this.homeY = opts.y;
      this.x = opts.x;
      this.y = opts.y;
      this.baseX = opts.x;
      this.baseY = opts.y;
      this.maxHp = opts.hp || 100;
      this.hp = this.maxHp;
      this.damage = opts.damage || 12;
      this.attackRate = opts.attackRate || 1;
      this.range = opts.range || 160;
      this.speed = opts.speed || 88;
      this.respawnTime = opts.respawnTime || 8;
      this.lifetime = opts.lifetime || 0;
      this.target = null;
      this.dead = false;
      this.removed = false;
      this.respawn = 0;
      this.attackTimer = 0.2 + Math.random() * .3;
      this.anim = Math.random() * 8;
      this.flash = 0;
      this.face = 1;
      this.state = 'idle';
      this.engaged = false;
      this.deathT = 0;
    }
    findTarget() {
      let best = null, bestScore = -Infinity;
      const originX = this.owner ? this.owner.x : this.x;
      const originY = this.owner ? this.owner.y : this.y;
      for (const e of G.enemies) {
        if (e.dead || e.reached || e.def.flying || e.blockedBy && e.blockedBy !== this && !e.blockedBy.dead) continue;
        const d = dist(originX, originY, e.x, e.y);
        if (d > this.range + 40) continue;
        const score = e.dist - d * .18;
        if (score > bestScore) { bestScore = score; best = e; }
      }
      return best;
    }
    update(dt) {
      if (this.removed) return;
      this.anim += dt;
      this.flash = Math.max(0, this.flash - dt * 7);
      if (this.lifetime > 0) {
        this.lifetime -= dt;
        if (this.lifetime <= 0) {
          this.removed = true;
          this.releaseTarget();
          burst(this.x, this.y - 12, ['#d9c58e', '#7e9c72'], 9, 55, { life: .5, size: 2, gravity: 30 });
          return;
        }
      }
      if (this.dead) {
        this.respawn -= dt;
        this.deathT += dt;
        if (this.owner && this.respawn <= 0 && !this.owner.removed) {
          this.dead = false;
          this.deathT = 0;
          this.maxHp = this.owner.soldierStats.hp;
          this.hp = this.maxHp;
          this.damage = this.owner.soldierStats.damage;
          this.attackRate = this.owner.soldierStats.attackRate;
          this.range = this.owner.soldierStats.range;
          this.x = this.homeX; this.y = this.homeY;
          ring(this.x, this.y - 8, '#e3c77e', 5, 26, .4);
        }
        return;
      }

      if (!this.target || this.target.dead || this.target.reached) {
        this.releaseTarget();
        this.target = this.findTarget();
      }

      if (this.target) {
        const tx = this.target.x + (this.slot % 2 ? 12 : -12);
        const ty = this.target.y - 2;
        const d = dist(this.x, this.y, tx, ty);
        if (d > 25) {
          this.state = 'move';
          const ang = Math.atan2(ty - this.y, tx - this.x);
          this.x += Math.cos(ang) * this.speed * dt;
          this.y += Math.sin(ang) * this.speed * dt;
          this.face = Math.cos(ang) >= 0 ? 1 : -1;
        } else {
          this.state = 'fight';
          this.face = this.target.x >= this.x ? 1 : -1;
          if (!this.target.blockedBy) this.target.blockedBy = this;
          this.attackTimer -= dt;
          if (this.attackTimer <= 0) {
            this.attackTimer = this.attackRate;
            const target = this.target;
            target.takeDamage(this.damage, 'physical');
            addParticle({ x: target.x + (this.face < 0 ? -8 : 8), y: target.y - 14, vx: 20 * this.face, vy: -25, life: .25, size: 2, color: '#f5d6a0', gravity: 100 });
            if (Math.random() < .28) audio.play('hit', this.x);
          }
        }
      } else {
        this.state = 'idle';
        const dx = this.homeX - this.x, dy = this.homeY - this.y;
        const d = Math.hypot(dx, dy);
        if (d > 3) {
          const sp = Math.min(d, this.speed * dt);
          this.x += dx / d * sp;
          this.y += dy / d * sp;
          this.face = dx >= 0 ? 1 : -1;
        } else {
          this.x = this.homeX;
          this.y = this.homeY;
        }
      }
    }
    releaseTarget() {
      if (this.target && this.target.blockedBy === this) this.target.blockedBy = null;
      this.target = null;
    }
    takeDamage(amount, source) {
      if (this.dead) return;
      this.hp -= amount;
      this.flash = 1;
      if (this.hp <= 0) {
        this.hp = 0;
        this.dead = true;
        this.deathT = 0;
        this.respawn = this.respawnTime;
        this.releaseTarget();
        if (!this.owner) this.removed = true;
        burst(this.x, this.y - 12, ['#d9c58e', '#7b3b2b', '#ece0be'], 10, 70, { life: .6, size: 2.5, gravity: 60 });
      }
    }
  }

  // -------------------------------------------------------
  // Tower
  // -------------------------------------------------------
  class Tower {
    constructor(pad, type) {
      this.pad = pad;
      this.type = type;
      this.def = TOWER_TYPES[type];
      this.level = 1;
      this.x = pad.x;
      this.y = pad.y;
      this.cd = .35;
      this.angle = -Math.PI / 2;
      this.anim = Math.random() * 10;
      this.recoil = 0;
      this.flash = 0;
      this.invested = this.def.cost;
      this.removed = false;
      this.soldiers = [];
      this.soldierStats = null;
      if (type === 'barracks') this.refreshBarracks(true);
    }
    get stats() { return this.def.levels[this.level - 1]; }
    get upgradeCost() { return this.level >= 3 ? null : this.def.upgradeCost[this.level - 1]; }
    get sellValue() { return Math.floor(this.invested * .7); }
    upgrade() {
      if (this.level >= 3) return false;
      this.level++;
      this.invested += this.def.upgradeCost[this.level - 2];
      if (this.type === 'barracks') this.refreshBarracks(false);
      this.flash = 1;
      ring(this.x, this.y - 10, '#ffe19a', 8, 42, .5);
      burst(this.x, this.y - 20, ['#f5d97f', '#fff0b6', '#b6d58a'], 14, 80, { life: .7, size: 2, gravity: -10 });
      return true;
    }
    refreshBarracks(initial) {
      const s = this.stats;
      this.soldierStats = { hp: s.hp, damage: s.damage, attackRate: s.attackRate, range: s.range, respawnTime: s.respawn };
      while (this.soldiers.length < s.count) {
        const slot = this.soldiers.length;
        const a = -Math.PI / 2 + slot / s.count * TAU;
        const sx = this.x + Math.cos(a) * 22;
        const sy = this.y + Math.sin(a) * 22 + 7;
        const f = new Fighter({
          owner: this, kind: 'soldier', slot, x: sx, y: sy,
          hp: s.hp, damage: s.damage, attackRate: s.attackRate,
          range: s.range, speed: 92, respawnTime: s.respawn
        });
        this.soldiers.push(f);
        G.fighters.push(f);
      }
      for (const f of this.soldiers) {
        const wasFull = f.hp >= f.maxHp;
        f.maxHp = s.hp;
        f.damage = s.damage;
        f.attackRate = s.attackRate;
        f.range = s.range;
        f.respawnTime = s.respawn;
        if (wasFull || initial) f.hp = f.maxHp;
        else f.hp = Math.min(f.maxHp, f.hp + s.hp * .2);
      }
    }
    remove() {
      this.removed = true;
      for (const f of this.soldiers) {
        f.removed = true;
        f.releaseTarget();
      }
      this.soldiers.length = 0;
    }
    findTarget() {
      const s = this.stats;
      let best = null, bestScore = -Infinity;
      for (const e of G.enemies) {
        if (e.dead || e.reached) continue;
        if (this.type === 'artillery' && e.def.flying) continue;
        const d = dist(this.x, this.y, e.x, e.y);
        if (d > s.range) continue;
        const score = e.dist;
        if (score > bestScore) { bestScore = score; best = e; }
      }
      return best;
    }
    update(dt) {
      this.anim += dt;
      this.recoil = Math.max(0, this.recoil - dt * 5);
      this.flash = Math.max(0, this.flash - dt * 2.5);
      if (this.type === 'barracks') return;
      this.cd -= dt;
      if (this.cd > 0) return;
      const target = this.findTarget();
      if (!target) return;
      this.angle = Math.atan2(target.y - (this.y - 30), target.x - this.x);
      this.fire(target);
      this.cd = this.stats.cooldown;
      this.recoil = 1;
    }
    fire(target) {
      const s = this.stats;
      const mx = this.x + Math.cos(this.angle) * 8;
      const my = this.y - 36 + Math.sin(this.angle) * 6;
      if (this.type === 'archer') {
        const dmg = this.level === 3 ? s.damage * .66 : s.damage;
        this.spawnArrow(mx, my, target, dmg, 0);
        if (this.level === 3) this.spawnArrow(mx + 3, my - 2, target, dmg, .06);
        audio.play('arrow', this.x);
      } else if (this.type === 'mage') {
        const from = { x: this.x, y: this.y - 42 };
        G.projectiles.push(new MagicOrb(from, target, s.damage, s.projSpeed, s.splash, this));
        audio.play('magic', this.x);
        ring(from.x, from.y, '#9bdcf1', 2, 16, .3);
      } else if (this.type === 'artillery') {
        const flight = clamp(dist(this.x, this.y, target.x, target.y) / 340, .35, 1.15);
        const future = target.blockedBy ? target.dist : target.dist + target.speed * flight * .65;
        const fp = pathPosAt(future, target.lane);
        G.projectiles.push(new Bomb(this.x, this.y - 28, fp.x, fp.y, s.damage, s.splash, flight));
        audio.play('cannon', this.x);
        for (let i = 0; i < 5; i++) {
          addParticle({
            x: this.x - 20 + Math.random() * 12, y: this.y - 38,
            vx: -20 - Math.random() * 25, vy: -15 - Math.random() * 30,
            life: .5, size: 4 + Math.random() * 4, color: 'rgba(225,217,197,.6)',
            gravity: -6, drag: .96, kind: 'smoke'
          });
        }
      }
    }
    spawnArrow(x, y, target, damage, delay) {
      G.projectiles.push(new Arrow(x, y, target, damage, this.stats.projSpeed, delay || 0));
    }
  }

  // -------------------------------------------------------
  // Projectiles
  // -------------------------------------------------------
  class Arrow {
    constructor(x, y, target, damage, speed, delay) {
      this.x = x; this.y = y;
      this.startX = x; this.startY = y;
      this.target = target;
      this.damage = damage;
      this.speed = speed;
      this.delay = delay || 0;
      this.angle = -Math.PI / 2;
      this.tx = target.x; this.ty = target.y - 18;
      this.dead = false;
      this.life = 2.2;
      this.trail = [];
    }
    update(dt) {
      if (this.delay > 0) { this.delay -= dt; return; }
      this.life -= dt;
      if (this.life <= 0) { this.dead = true; return; }
      if (this.target && !this.target.dead && !this.target.reached) {
        this.tx = this.target.x;
        this.ty = this.target.y - (this.target.def.flying ? 30 : 16);
      }
      const dx = this.tx - this.x, dy = this.ty - this.y;
      const d = Math.hypot(dx, dy);
      if (d < 13) {
        this.hit();
        return;
      }
      this.angle = Math.atan2(dy, dx);
      this.trail.push({ x: this.x, y: this.y, life: .16 });
      if (this.trail.length > 6) this.trail.shift();
      const step = Math.min(d, this.speed * dt);
      this.x += dx / d * step;
      this.y += dy / d * step;
      if (this.x < -80 || this.y < -100 || this.x > W + 80 || this.y > H + 80) this.dead = true;
    }
    hit() {
      this.dead = true;
      if (this.target && !this.target.dead) this.target.takeDamage(this.damage, 'physical', this);
      else burst(this.x, this.y, '#d8c08a', 3, 25, { life: .2, size: 1.4, gravity: 50 });
    }
  }

  class MagicOrb {
    constructor(from, target, damage, speed, splash, tower) {
      this.x = from.x; this.y = from.y;
      this.target = target;
      this.damage = damage;
      this.speed = speed;
      this.splash = splash;
      this.tower = tower;
      this.dead = false;
      this.life = 3;
      this.angle = Math.atan2(target.y - from.y, target.x - from.x);
      this.puff = 0;
      this.phase = Math.random() * 10;
    }
    update(dt) {
      this.life -= dt;
      if (this.life <= 0) { this.dead = true; return; }
      this.phase += dt * 8;
      if (this.target && !this.target.dead && !this.target.reached) {
        this.aimX = this.target.x; this.aimY = this.target.y - 18;
      } else if (this.aimX == null) {
        this.aimX = this.x + Math.cos(this.angle) * 50;
        this.aimY = this.y + Math.sin(this.angle) * 50;
      }
      const dx = this.aimX - this.x, dy = this.aimY - this.y;
      const d = Math.hypot(dx, dy);
      if (d < 12) { this.hit(); return; }
      this.angle = Math.atan2(dy, dx);
      const step = Math.min(d, this.speed * dt);
      this.x += dx / d * step;
      this.y += dy / d * step;
      this.puff -= dt;
      if (this.puff <= 0) {
        this.puff = .035;
        addParticle({
          x: this.x + (Math.random() - .5) * 5, y: this.y + (Math.random() - .5) * 5,
          vx: (Math.random() - .5) * 14, vy: (Math.random() - .5) * 14,
          life: .35, size: 1.8 + Math.random() * 2, color: Math.random() > .5 ? '#a98ae0' : '#7bd8e7',
          gravity: -10, kind: 'dot'
        });
      }
    }
    hit() {
      this.dead = true;
      const targets = [];
      if (this.splash > 0) {
        for (const e of G.enemies) {
          if (!e.dead && dist(e.x, e.y, this.aimX, this.aimY) <= this.splash) targets.push(e);
        }
      } else if (this.target && !this.target.dead) {
        targets.push(this.target);
      }
      for (const e of targets) {
        e.takeDamage(this.damage, 'magic', this);
        if (this.splash > 0) e.slowTimer = Math.max(e.slowTimer, 1.6);
      }
      burst(this.aimX, this.aimY, ['#b38cec', '#7cdce8', '#e6ceff'], this.splash ? 18 : 10, 90, { life: .55, size: 2.4, gravity: 30 });
      ring(this.aimX, this.aimY, '#8dd8e6', 5, this.splash || 26, .4);
      if (this.splash > 0) addShake(2.5);
    }
  }

  class Bomb {
    constructor(x, y, tx, ty, damage, splash, duration) {
      this.x = x; this.y = y;
      this.sx = x; this.sy = y;
      this.tx = tx; this.ty = ty;
      this.damage = damage;
      this.splash = splash;
      this.duration = duration || .65;
      this.t = 0;
      this.dead = false;
      this.rot = Math.random() * TAU;
    }
    update(dt) {
      this.t += dt / this.duration;
      this.rot += dt * 11;
      if (this.t >= 1) { this.explode(); return; }
      const t = this.t;
      this.x = lerp(this.sx, this.tx, t);
      this.y = lerp(this.sy, this.ty, t) - Math.sin(t * Math.PI) * 92;
    }
    explode() {
      this.dead = true;
      const x = this.tx, y = this.ty;
      for (const e of G.enemies) {
        if (!e.dead && !e.def.flying && dist(e.x, e.y, x, y) <= this.splash) {
          e.takeDamage(this.damage, 'siege', this);
        }
      }
      burst(x, y, ['#f6b04e', '#f56b36', '#ffe08a', '#5e4a31'], 30, 160, { life: .75, size: 3.4, gravity: 60, kind: 'dot' });
      for (let i = 0; i < 8; i++) {
        addParticle({
          x: x + (Math.random() - .5) * 20, y: y + (Math.random() - .5) * 10,
          vx: (Math.random() - .5) * 55, vy: -20 - Math.random() * 35,
          life: .75, size: 11 + Math.random() * 8, color: 'rgba(59,49,37,.55)',
          gravity: -6, drag: .96, kind: 'smoke'
        });
      }
      ring(x, y, '#ffc76b', 16, this.splash * 1.15, .45);
      addShake(5);
      audio.play('cannon', x);
    }
  }

  class MeteorStrike {
    constructor(tx, ty) {
      this.tx = tx; this.ty = ty;
      this.t = 0;
      this.duration = .68;
      this.dead = false;
      this.impacted = false;
    }
    update(dt) {
      this.t += dt;
      if (this.t >= this.duration && !this.impacted) {
        this.impacted = true;
        this.impact();
      }
      if (this.t > this.duration + .4) this.dead = true;
    }
    impact() {
      const r = 112;
      for (const e of G.enemies) {
        if (!e.dead && dist(e.x, e.y, this.tx, this.ty) <= r) {
          e.takeDamage(120, 'magic', this);
          if (!e.dead) {
            e.burn = { dps: 16, time: 4.5 };
            e.slowTimer = Math.max(e.slowTimer, 1.2);
          }
        }
      }
      burst(this.tx, this.ty, ['#ffdf87', '#ff7a3f', '#d34c26', '#5b3c28'], 46, 210, { life: 1, size: 4, gravity: 90 });
      for (let i = 0; i < 14; i++) {
        addParticle({
          x: this.tx + (Math.random() - .5) * 80, y: this.ty + (Math.random() - .5) * 24,
          vx: (Math.random() - .5) * 70, vy: -28 - Math.random() * 55,
          life: 1.2, size: 14 + Math.random() * 14, color: 'rgba(55,39,26,.55)',
          gravity: -8, drag: .97, kind: 'smoke', alpha: .55
        });
      }
      ring(this.tx, this.ty, '#ffd37d', 30, 128, .6);
      addShake(12);
      G.hitFlash = .18;
      audio.play('meteor', this.tx);
      floatText(this.tx, this.ty - 30, '灼烧', '#ffb065', 13);
    }
  }

  // -------------------------------------------------------
  // Wave management
  // -------------------------------------------------------
  function getWaveDef(n) {
    if (n <= CAMPAIGN_WAVES.length) return CAMPAIGN_WAVES[n - 1];
    return generateEndlessWave(n);
  }

  function generateEndlessWave(n) {
    const k = n - CAMPAIGN_WAVES.length;
    const groups = [];
    const baseCount = Math.min(30, 10 + k * 2);
    groups.push({ type: 'orc', count: baseCount, gap: Math.max(.28, .68 - k * .015), delay: .2 });
    groups.push({ type: k % 3 === 0 ? 'armored' : 'wolf', count: 5 + Math.min(16, k * 2), gap: .52, delay: 2.1 });
    if (k >= 2) groups.push({ type: 'gargoyle', count: 4 + Math.min(12, k * 2), gap: .55, delay: 4.3 });
    if (k >= 3) groups.push({ type: 'shaman', count: 2 + Math.min(8, Math.floor(k / 2)), gap: 1.8, delay: 6.1 });
    if (k % 4 === 3 || k === 1) groups.push({ type: 'troll', count: 1 + Math.floor(k / 6), gap: 4, delay: 8.2 });
    if (k % 5 === 4) groups.push({ type: 'boss', count: 1, gap: 1, delay: 3.8 });
    return {
      name: k % 5 === 4 ? '无尽督军' : '无尽兽潮',
      reward: 100 + k * 12,
      groups
    };
  }

  function buildSpawnEvents(def) {
    const events = [];
    for (const group of def.groups) {
      let t = group.delay || 0;
      for (let i = 0; i < group.count; i++) {
        events.push({ time: t, type: group.type });
        t += group.gap || .8;
      }
    }
    events.sort((a, b) => a.time - b.time);
    return events;
  }

  function startNextWave(early) {
    if (G.waveActive || G.phase !== 'playing') return;
    const nextNumber = G.waveIndex + 1;
    const def = getWaveDef(nextNumber);
    if (early) {
      const bonus = Math.max(4, Math.round(6 + G.countdown * 1.45));
      addGold(bonus, null, null, true);
      toast(`提前出击 · 奖励 ${bonus} 金币`, 'gold');
    }
    G.waveIndex = nextNumber;
    G.waveActive = true;
    G.waveName = def.name;
    G.waveReward = def.reward;
    G.spawnEvents = buildSpawnEvents(def);
    G.spawnIndex = 0;
    G.spawnElapsed = 0;
    G.waveSpawnTotal = G.spawnEvents.length;
    G.countdown = 0;
    G.aimSpell = null;
    hideHint();
    audio.play('wave');
    toast(`第 ${G.waveIndex} 波 · ${def.name}`, G.waveIndex === 15 ? 'danger' : '');
    if (G.waveIndex === 1 && !G.tutorial.firstWave) {
      G.tutorial.firstWave = true;
      setTimeout(() => showHint('敌人会沿着土路冲向右侧城堡。别让它们过去！', 6), 1300);
    } else if (G.waveIndex === 5 && !G.tutorial.armor) {
      G.tutorial.armor = true;
      setTimeout(() => showHint('铁甲兽人护甲很厚——秘法塔的魔法可以无视护甲。', 6), 1200);
    } else if (G.waveIndex === 7 && !G.tutorial.flying) {
      G.tutorial.flying = true;
      setTimeout(() => showHint('石像鬼会飞！箭塔和秘法塔能打到它们，炮台和兵营不行。', 7), 1200);
    } else if (G.waveIndex === 9 && !G.tutorial.troll) {
      G.tutorial.troll = true;
      setTimeout(() => showHint('苔原巨魔会持续回血，集中火力才能放倒它。', 6), 1200);
    } else if (G.waveIndex === 15 && !G.tutorial.boss) {
      G.tutorial.boss = true;
      setTimeout(() => showHint('碎盾督军来了！在他靠近城堡前用流星火雨和援军挡住他。', 7), 1100);
    }
    updateHUD();
  }

  function completeWave() {
    if (!G.waveActive) return;
    G.waveActive = false;
    const reward = G.waveReward + Math.floor(G.waveIndex * 2.5);
    addGold(reward, null, null, true);
    toast(`击退第 ${G.waveIndex} 波 · 战利品 ${reward} 金币`, 'gold');
    audio.play('coin');
    if (G.waveIndex >= 15 && !G.endless) {
      endGame(true);
      return;
    }
    G.countdown = 14;
    updateHUD();
  }

  function spawnEnemy(type) {
    const e = new Enemy(type, G.waveIndex);
    if (type === 'boss') G.boss = e;
    G.enemies.push(e);
    burst(e.x, e.y - 10, type === 'boss' ? ['#b14a35', '#e0b85c'] : ['#6f8c47', '#c7a263'], type === 'boss' ? 18 : 5, 60, { life: .45, size: 2.4, gravity: 20 });
    audio.play('spawn', e.x);
    if (type === 'boss') {
      addShake(6);
      toast('格罗姆·碎盾踏入战场！', 'danger');
      audio.play('roar', e.x);
    }
  }

  // -------------------------------------------------------
  // Economy / base health
  // -------------------------------------------------------
  function addGold(amount, x, y, silent) {
    if (!amount) return;
    G.gold += amount;
    G.stats.goldEarned += amount;
    if (x != null && y != null) {
      floatText(x, y, `+${amount}`, '#ffe08a', 12);
      for (let i = 0; i < 2; i++) {
        addParticle({ x, y, vx: (Math.random() - .5) * 30, vy: -35 - Math.random() * 20, life: .5, size: 2, color: '#f7d16e', gravity: 80, kind: 'coin' });
      }
    }
    flashResource(DOM.gold.parentElement, 'flash-gold');
    updateHUD();
    if (!silent) audio.play('coin');
  }

  function spendGold(amount) {
    if (G.gold < amount) return false;
    G.gold -= amount;
    updateHUD();
    return true;
  }

  function damageBase(amount, source) {
    G.lives = Math.max(0, G.lives - amount);
    G.hitFlash = .85;
    addShake(8);
    audio.play('leak');
    floatText(1190, 350, `-${amount}`, '#ff9b82', 19);
    flashResource(DOM.lives.parentElement, 'flash-heart');
    if (G.lives <= 0) endGame(false);
    else if (!G.tutorial.firstLeak) {
      G.tutorial.firstLeak = true;
      showHint('敌人冲进城堡了！城堡生命归零就会失败，用兵营和援军把路挡住。', 6);
    }
    updateHUD();
  }

  function flashResource(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 520);
  }

  // -------------------------------------------------------
  // Building, upgrading, selling
  // -------------------------------------------------------
  function buildTower(pad, type) {
    if (!pad || pad.tower || G.phase !== 'playing') return;
    const def = TOWER_TYPES[type];
    if (!spendGold(def.cost)) {
      toast('金币不足', 'danger');
      audio.play('hit');
      return;
    }
    const tower = new Tower(pad, type);
    pad.tower = tower;
    G.towers.push(tower);
    audio.play('build');
    burst(pad.x, pad.y, ['#e2c583', '#b6b19a', '#f5e5b6'], 20, 90, { life: .8, size: 3, gravity: 90 });
    ring(pad.x, pad.y, '#f4dd9d', 10, 46, .5);
    closeRadial();
    selectTower(tower);
    updateHUD();
    if (!G.tutorial.firstTower) {
      G.tutorial.firstTower = true;
      setTimeout(() => showHint('很好！点击已建造的塔可以升级。不同塔分工不同，混合布防更稳。', 6), 800);
    }
  }

  function upgradeTower(tower) {
    if (!tower || tower.level >= 3 || G.phase !== 'playing') return;
    const cost = tower.upgradeCost;
    if (!spendGold(cost)) {
      toast('金币不足，升级需要 ' + cost, 'danger');
      return;
    }
    tower.upgrade();
    audio.play('upgrade');
    toast(`${tower.def.name} 升至 Lv.${tower.level}`, 'gold');
    updateTowerPanel();
    updateHUD();
  }

  function sellTower(tower) {
    if (!tower || G.phase !== 'playing') return;
    const pad = tower.pad;
    const value = tower.sellValue;
    tower.remove();
    pad.tower = null;
    const i = G.towers.indexOf(tower);
    if (i >= 0) G.towers.splice(i, 1);
    G.gold += value;
    toast(`拆除防御塔，返还 ${value} 金币`);
    audio.play('sell');
    burst(pad.x, pad.y, ['#d8c9a4', '#8a7b60'], 14, 65, { life: .6, size: 2.5, gravity: 60 });
    closeTowerPanel();
    updateHUD();
  }

  // -------------------------------------------------------
  // Spells
  // -------------------------------------------------------
  function activateSpell(type) {
    if (G.phase !== 'playing' || G.paused) return;
    if (G.cooldowns[type] > 0) {
      toast(type === 'meteor' ? '流星火雨还在冷却' : '援军还在集结', 'danger');
      return;
    }
    if (G.aimSpell === type) { cancelAim(); return; }
    G.aimSpell = type;
    canvas.classList.add('aiming');
    DOM.meteorBtn.classList.toggle('aiming', type === 'meteor');
    DOM.reinforceBtn.classList.toggle('aiming', type === 'reinforce');
    DOM.aimHint.classList.remove('is-hidden');
    DOM.aimHint.innerHTML = type === 'meteor' ? '点击战场释放流星火雨 <b>右键取消</b>' : '点击战场呼叫三名援军 <b>右键取消</b>';
    closeRadial();
    closeTowerPanel();
    audio.play('click');
  }

  function cancelAim() {
    G.aimSpell = null;
    canvas.classList.remove('aiming');
    DOM.meteorBtn.classList.remove('aiming');
    DOM.reinforceBtn.classList.remove('aiming');
    DOM.aimHint.classList.add('is-hidden');
  }

  function castSpellAt(x, y) {
    if (!G.aimSpell) return;
    if (G.aimSpell === 'meteor') {
      G.strikes.push(new MeteorStrike(x, y));
      G.cooldowns.meteor = 26;
      if (!G.tutorial.spell) {
        G.tutorial.spell = true;
        showHint('法术很强，但冷却很久。留给最危险的一波，或者巨魔和督军。', 5);
      }
    } else {
      const count = 3;
      for (let i = 0; i < count; i++) {
        const a = i / count * TAU - Math.PI / 2;
        const px = clamp(x + Math.cos(a) * 27, 20, W - 20);
        const py = clamp(y + Math.sin(a) * 18, 100, H - 20);
        const f = new Fighter({
          kind: 'militia', slot: i, x: px, y: py,
          hp: 165, damage: 22, attackRate: .9, range: 185,
          speed: 98, lifetime: 20
        });
        G.fighters.push(f);
        burst(px, py, ['#e6d19a', '#9cbf82'], 8, 55, { life: .5, size: 2, gravity: 40 });
      }
      G.cooldowns.reinforce = 22;
      ring(x, y, '#e8d29b', 8, 58, .5);
      audio.play('upgrade');
      floatText(x, y - 25, '援军抵达', '#f2dfac', 13);
    }
    cancelAim();
  }

  // -------------------------------------------------------
  // End / reset
  // -------------------------------------------------------
  function endGame(win) {
    if (G.phase !== 'playing') return;
    G.phase = 'ended';
    G.paused = false;
    cancelAim();
    closeRadial();
    closeTowerPanel();
    DOM.pauseBanner.classList.add('is-hidden');
    DOM.pauseBtn.classList.remove('is-paused');
    if (win) {
      audio.play('victory');
      saveBest();
      setTimeout(() => showEndScreen(true), 950);
    } else {
      audio.play('defeat');
      setTimeout(() => showEndScreen(false), 900);
    }
    updateHUD();
  }

  function showEndScreen(win) {
    DOM.endScreen.classList.remove('is-hidden');
    DOM.endScreen.classList.toggle('defeat', !win);
    const maxLives = G.maxLives || 20;
    const stars = win ? (G.lives >= maxLives ? 3 : G.lives >= Math.ceil(maxLives * .55) ? 2 : 1) : 0;
    DOM.endKicker.textContent = win ? 'VICTORY' : 'DEFEAT';
    DOM.endTitle.textContent = win ? '翠谷守住了' : '防线失守';
    DOM.endMessage.textContent = win
      ? (stars === 3 ? '不损一兵一卒。翠谷的旗帜，因你而未曾坠落。' : '兽人潮水退去，王国的旗帜仍在风中飘扬。')
      : '兽人踏破了最后的城门。振作起来，再守一次。';
    DOM.endStars.innerHTML = '<span>★</span><span>★</span><span>★</span>';
    const starEls = DOM.endStars.querySelectorAll('span');
    for (let i = 0; i < stars; i++) {
      starEls[i].classList.add('on');
    }
    const score = win
      ? G.stats.kills * 10 + G.lives * 100 + Math.round(G.gold * 2.2) + G.waveIndex * 180
      : G.stats.kills * 7 + G.waveIndex * 90;
    DOM.endWave.textContent = G.waveIndex + (win ? '' : ' / 15');
    DOM.endKills.textContent = fmt(G.stats.kills);
    DOM.endLives.textContent = G.lives;
    DOM.endScore.textContent = fmt(score);
    DOM.endPrimaryBtn.querySelector('.btn-main').textContent = win ? '再守一次' : '重整旗鼓';
    DOM.endPrimaryBtn.onclick = () => { audio.play('click'); startGame(); };
    DOM.endSecondaryBtn.textContent = '返回标题';
    DOM.endSecondaryBtn.onclick = () => { audio.play('click'); goToMenu(); };
    DOM.endEndlessBtn.classList.toggle('is-hidden', !win || G.endless);
    DOM.endEndlessBtn.onclick = () => { audio.play('click'); startEndless(); };
    if (G.endless) {
      DOM.endPrimaryBtn.querySelector('.btn-main').textContent = '再战一局';
      DOM.endSecondaryBtn.textContent = '返回标题';
    }
    const best = readBest();
    if (win && (!best || score > best.score)) {
      const newBest = { score, wave: G.waveIndex, stars, date: new Date().toLocaleDateString('zh-CN') };
      writeBest(newBest);
      DOM.endRecord.textContent = '新纪录 · 已写入战役档案';
      refreshBestLabel();
    } else if (best) {
      DOM.endRecord.textContent = `最佳纪录：${fmt(best.score)} 分 · ${best.stars || 1} 星`;
    } else {
      DOM.endRecord.textContent = '';
    }
    if (G.endless) DOM.endRecord.textContent = '无尽模式 · 第 ' + G.waveIndex + ' 波';
  }

  function startEndless() {
    DOM.endScreen.classList.add('is-hidden');
    G.phase = 'playing';
    G.paused = false;
    G.endless = true;
    G.waveActive = false;
    G.countdown = 16;
    G.spawnEvents = [];
    G.spawnIndex = 0;
    G.spawnElapsed = 0;
    G.waveSpawnTotal = 0;
    G.enemies = [];
    G.projectiles = [];
    G.strikes = [];
    G.fighters = G.fighters.filter(f => !f.dead);
    G.particles = [];
    G.texts = [];
    G.cooldowns = { meteor: 0, reinforce: 0 };
    G.gold += 120;
    G.lives = Math.max(G.lives, 5);
    for (const f of G.fighters) {
      if (f.owner) { f.hp = f.maxHp; }
    }
    G.aimSpell = null;
    G.shake = 0;
    G.hitFlash = 0;
    DOM.pauseBanner.classList.add('is-hidden');
    DOM.pauseBtn.classList.remove('is-paused');
    updateHUD(true);
    updateSpellUI(true);
    refreshBestLabel();
    audio.startMusic();
    toast('无尽模式开启 · 每 5 波出现一名督军', 'gold');
    showHint('战役结束了，但兽人不会停。无尽模式没有终点，看看你能守到第几波。', 6);
  }

  function resetGame() {
    G.phase = 'playing';
    G.paused = false;
    G.speed = 1;
    G.gold = 300;
    const hero = G.difficulty === 'hero';
    G.maxLives = hero ? 10 : 20;
    G.lives = G.maxLives;
    G.enemyHpMul = hero ? 1.3 : 1;
    G.enemyDmgMul = hero ? 1.15 : 1;
    G.waveIndex = 0;
    G.waveActive = false;
    G.countdown = 18;
    G.spawnEvents = [];
    G.spawnIndex = 0;
    G.spawnElapsed = 0;
    G.waveSpawnTotal = 0;
    G.waveName = '';
    G.waveReward = 0;
    G.enemies = [];
    G.towers = [];
    G.projectiles = [];
    G.fighters = [];
    G.particles = [];
    G.texts = [];
    G.strikes = [];
    G.pads = PADS.map(p => ({ ...p, tower: null, hover: false }));
    G.selectedPad = null;
    G.selectedTower = null;
    G.aimSpell = null;
    G.cooldowns = { meteor: 0, reinforce: 0 };
    G.stats = { kills: 0, goldEarned: 0, leaked: 0, damage: 0, startTime: nowMs() };
    G.shake = 0;
    G.hitFlash = 0;
    G.endless = false;
    G.boss = null;
    G.endTimer = 0;
    previewKey = '';
    G.tutorial = { firstTower: false, firstWave: false, firstLeak: false, flying: false, armor: false, troll: false, boss: false, spell: false };
    DOM.endScreen.classList.add('is-hidden');
    DOM.startScreen.classList.add('is-hidden');
    DOM.helpScreen.classList.add('is-hidden');
    DOM.hud.classList.remove('is-hidden');
    DOM.waveCall.classList.remove('is-hidden');
    DOM.waveCall.classList.remove('active');
    DOM.spellBar.classList.remove('is-hidden');
    DOM.pauseBanner.classList.add('is-hidden');
    DOM.pauseBtn.classList.remove('is-paused');
    DOM.speedBtn.classList.remove('fast');
    DOM.speedText.textContent = '1×';
    canvas.classList.remove('aiming');
    closeRadial();
    closeTowerPanel();
    cancelAim();
    hideHint();
    updateSpellUI(true);
    updateHUD(true);
    refreshBestLabel();
    audio.init();
    audio.startMusic();
    setTimeout(() => showHint('点击草地上的石台，建造你的第一座防御塔。', 7), 750);
    setTimeout(() => {
      if (G.phase === 'playing' && G.waveIndex === 0) showHint('第一波兽人将在倒计时结束后抵达。也可以提前出击赚金币。', 6);
    }, 9300);
  }

  function startGame() {
    audio.init();
    resetGame();
    audio.play('click');
  }

  function goToMenu() {
    G.phase = 'menu';
    G.paused = false;
    G.enemies = [];
    G.towers = [];
    G.projectiles = [];
    G.fighters = [];
    G.strikes = [];
    G.particles = [];
    G.texts = [];
    G.pads = PADS.map(p => ({ ...p, tower: null, hover: false }));
    G.selectedPad = null;
    G.selectedTower = null;
    G.aimSpell = null;
    closeRadial();
    closeTowerPanel();
    cancelAim();
    hideHint();
    DOM.hud.classList.add('is-hidden');
    DOM.waveCall.classList.add('is-hidden');
    DOM.spellBar.classList.add('is-hidden');
    DOM.endScreen.classList.add('is-hidden');
    DOM.helpScreen.classList.add('is-hidden');
    DOM.startScreen.classList.remove('is-hidden');
    DOM.pauseBanner.classList.add('is-hidden');
    audio.stopMusic();
    refreshBestLabel();
  }

  // -------------------------------------------------------
  // Best record persistence
  // -------------------------------------------------------
  const BEST_KEY = 'evergreen-march-best-v1';
  function readBest() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }
  function writeBest(value) {
    try { localStorage.setItem(BEST_KEY, JSON.stringify(value)); } catch (_) {}
  }
  function saveBest() {
    const score = G.stats.kills * 10 + G.lives * 100 + Math.round(G.gold * 2.2) + G.waveIndex * 180;
    const best = readBest();
    if (!best || score > best.score) {
      const maxLives = G.maxLives || 20;
      writeBest({ score, wave: G.waveIndex, stars: G.lives >= maxLives ? 3 : G.lives >= Math.ceil(maxLives * .55) ? 2 : 1, date: new Date().toLocaleDateString('zh-CN') });
    }
  }
  function refreshBestLabel() {
    const best = readBest();
    DOM.bestRecord.textContent = best ? `最佳纪录 ${fmt(best.score)} 分 · ${best.stars || 1} 星` : '尚无战绩';
  }

  const DIFF_KEY = 'evergreen-march-difficulty-v1';
  function setDifficulty(diff, save) {
    G.difficulty = diff === 'hero' ? 'hero' : 'normal';
    for (const btn of document.querySelectorAll('.difficulty-btn')) {
      btn.classList.toggle('is-active', btn.dataset.diff === G.difficulty);
    }
    if (save !== false) {
      try { localStorage.setItem(DIFF_KEY, G.difficulty); } catch (_) {}
    }
  }
  function loadDifficulty() {
    let diff = 'normal';
    try { diff = localStorage.getItem(DIFF_KEY) || 'normal'; } catch (_) {}
    setDifficulty(diff, false);
  }

  // -------------------------------------------------------
  // HUD & panels
  // -------------------------------------------------------
  function updateHUD(force) {
    if (G.phase === 'menu' || G.phase === 'ended') return;
    const displayWave = G.waveActive ? G.waveIndex : G.waveIndex + 1;
    const totalText = G.endless ? '无尽' : '15';
    const waveText = G.endless ? `无尽 · 第 ${displayWave} 波` : `第 ${Math.min(displayWave, 15)} / ${totalText} 波`;
    const stateText = G.waveActive
      ? `战斗中 · 敌 ${G.enemies.filter(e => !e.dead).length + Math.max(0, G.spawnEvents.length - G.spawnIndex)}`
      : (G.waveIndex >= 15 && !G.endless ? '战役完成' : `下一波 ${Math.ceil(G.countdown)} 秒`);
    if (force || DOM.wave.textContent !== waveText) DOM.wave.textContent = waveText;
    if (force || DOM.waveState.textContent !== stateText) DOM.waveState.textContent = stateText;
    DOM.waveState.classList.toggle('danger', G.waveActive || G.lives <= 6);
    if (force || DOM.gold.textContent !== String(G.gold)) DOM.gold.textContent = G.gold;
    if (force || DOM.lives.textContent !== String(G.lives)) DOM.lives.textContent = G.lives;

    if (G.waveActive) {
      DOM.waveCall.classList.add('active');
      DOM.waveCallKicker.textContent = '本波进行中';
      DOM.waveCallSub.textContent = G.waveName;
      const leftToSpawn = Math.max(0, G.spawnEvents.length - G.spawnIndex);
      const alive = G.enemies.filter(e => !e.dead).length;
      DOM.waveCallBody.innerHTML = `<strong>${alive + leftToSpawn}</strong><span>敌军</span>`;
      DOM.callBtn.disabled = true;
      DOM.callBtn.innerHTML = '守住阵线';
      DOM.preview.classList.add('is-hidden');
    } else {
      DOM.waveCall.classList.remove('active');
      DOM.waveCallKicker.textContent = G.waveIndex >= 15 && !G.endless ? '战役完成' : '下一波';
      DOM.waveCallSub.textContent = getWaveDef(G.waveIndex + 1).name;
      DOM.waveCallBody.innerHTML = `<strong>${Math.ceil(G.countdown)}</strong><span>秒</span>`;
      DOM.callBtn.disabled = false;
      const bonus = Math.max(4, Math.round(6 + G.countdown * 1.45));
      DOM.callBtn.innerHTML = `提前出击 <b>+${bonus}</b>`;
      DOM.preview.classList.remove('is-hidden');
      renderWavePreview();
    }
    updateSpellUI();
  }

  function renderWavePreview() {
    if (G.phase !== 'playing' || G.waveActive) return;
    const def = getWaveDef(G.waveIndex + 1);
    const counts = {};
    for (const g of def.groups) counts[g.type] = (counts[g.type] || 0) + g.count;
    const key = G.waveIndex + '|' + Object.keys(counts).sort().map(k => k + ':' + counts[k]).join(',');
    if (key === previewKey) return;
    previewKey = key;
    const order = ['orc', 'wolf', 'armored', 'shaman', 'gargoyle', 'troll', 'boss'];
    let html = '';
    let shown = 0;
    for (const type of order) {
      if (!counts[type]) continue;
      const d = ENEMY_TYPES[type];
      html += `<span class="preview-chip ${type}" title="${d.name} ×${counts[type]}">${PREVIEW_LETTER[type]}</span>`;
      shown++;
      if (shown >= 5) break;
    }
    if (Object.keys(counts).length > shown) {
      html += `<span class="preview-chip more">+${Object.keys(counts).length - shown}</span>`;
    }
    DOM.previewIcons.innerHTML = html;
  }

  function updateSpellUI() {
    for (const type of ['meteor', 'reinforce']) {
      const cd = G.cooldowns[type];
      const btn = type === 'meteor' ? DOM.meteorBtn : DOM.reinforceBtn;
      const label = type === 'meteor' ? DOM.meteorCd : DOM.reinforceCd;
      const max = type === 'meteor' ? 26 : 22;
      const cooling = cd > 0;
      btn.classList.toggle('cooling', cooling);
      btn.style.setProperty('--cd-pct', cooling ? `${clamp(cd / max, 0, 1) * 100}%` : '0%');
      if (cooling) label.textContent = Math.ceil(cd);
    }
  }

  function openRadial(pad) {
    if (!pad || pad.tower) return;
    G.selectedPad = pad;
    G.selectedTower = null;
    closeTowerPanel();
    DOM.radial.style.left = (pad.x / W * 100) + '%';
    DOM.radial.style.top = (pad.y / H * 100) + '%';
    DOM.radial.classList.remove('is-hidden');
    DOM.radialHub.innerHTML = '<span>建造</span>';
    for (const btn of DOM.radial.querySelectorAll('.radial-btn')) {
      const type = btn.dataset.type;
      const def = TOWER_TYPES[type];
      btn.classList.toggle('disabled', G.gold < def.cost);
      btn.querySelector('.rb-cost').innerHTML = `<i class="mini-coin"></i>${def.cost}`;
    }
    audio.play('click');
  }

  function closeRadial() {
    G.selectedPad = null;
    DOM.radial.classList.add('is-hidden');
  }

  function selectTower(tower) {
    if (!tower) return;
    if (G.selectedTower) G.selectedTower.selected = false;
    G.selectedTower = tower;
    tower.selected = true;
    G.selectedPad = null;
    closeRadial();
    updateTowerPanel();
    DOM.towerPanel.classList.remove('is-hidden');
    audio.play('click');
  }

  function closeTowerPanel() {
    if (G.selectedTower) G.selectedTower.selected = false;
    G.selectedTower = null;
    DOM.towerPanel.classList.add('is-hidden');
  }

  function updateTowerPanel() {
    const tower = G.selectedTower;
    if (!tower) return;
    DOM.tpIcon.innerHTML = TOWER_ICONS[tower.type];
    DOM.tpName.textContent = tower.def.name;
    DOM.tpDesc.textContent = tower.def.desc;
    DOM.tpLevel.querySelectorAll('span').forEach((el, i) => el.classList.toggle('on', i < tower.level));
    const s = tower.stats;
    let statHtml = '';
    if (tower.type === 'barracks') {
      statHtml = `
        <div class="tp-stat"><span>守军</span><b>${s.count} 名</b></div>
        <div class="tp-stat"><span>生命</span><b>${s.hp}</b></div>
        <div class="tp-stat"><span>伤害</span><b>${s.damage}</b></div>
        <div class="tp-stat"><span>拦截</span><b>${s.range}</b></div>`;
    } else {
      const rate = (1 / s.cooldown).toFixed(1);
      statHtml = `
        <div class="tp-stat"><span>伤害</span><b>${s.damage}</b></div>
        <div class="tp-stat"><span>射速</span><b>${rate}/秒</b></div>
        <div class="tp-stat"><span>射程</span><b>${s.range}</b></div>
        <div class="tp-stat"><span>特性</span><b>${s.extra || '—'}</b></div>`;
    }
    DOM.tpStats.innerHTML = statHtml;
    if (tower.level >= 3) {
      DOM.upgradeLabel.textContent = '已达最高等级';
      DOM.upgradeCost.innerHTML = '';
      DOM.upgradeBtn.disabled = true;
      DOM.upgradeBtn.classList.add('maxed');
    } else {
      const cost = tower.upgradeCost;
      DOM.upgradeLabel.textContent = `升级至 Lv.${tower.level + 1}`;
      DOM.upgradeCost.innerHTML = `<i class="mini-coin"></i>${cost}`;
      DOM.upgradeBtn.disabled = G.gold < cost;
      DOM.upgradeBtn.classList.remove('maxed');
    }
    DOM.sellValue.textContent = '+' + tower.sellValue;
  }

  // -------------------------------------------------------
  // Rendering: world & ambience
  // -------------------------------------------------------
  const PREVIEW_LETTER = { orc: '兽', wolf: '狼', armored: '甲', shaman: '萨', gargoyle: '翼', troll: '巨', boss: '王' };

  function drawRange(x, y, radius, color, fillAlpha) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fillStyle = rgba(color, fillAlpha == null ? .08 : fillAlpha);
    ctx.fill();
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -G.visualTime * 14;
    ctx.strokeStyle = rgba(color, .72);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, TAU);
    ctx.fillStyle = rgba(color, .9);
    ctx.fill();
    ctx.restore();
  }

  function drawFlag(c, x, y, scale, phase, color) {
    c.save();
    c.translate(x, y);
    c.strokeStyle = '#4d3922';
    c.lineWidth = 2 * scale;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -46 * scale); c.stroke();
    c.fillStyle = color || '#a94835';
    c.beginPath();
    c.moveTo(0, -44 * scale);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      c.lineTo((t * 30 + Math.sin(G.visualTime * 2.3 + phase + t * 2.3) * 4.2 * t) * scale, -44 * scale + t * 9 * scale);
    }
    for (let i = 8; i >= 0; i--) {
      const t = i / 8;
      c.lineTo((t * 30 + Math.sin(G.visualTime * 2.3 + phase + t * 2.3) * 4.2 * t) * scale, -35 * scale + t * 4 * scale);
    }
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(73,39,23,.7)';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = '#e8c76f';
    c.beginPath(); c.arc(14 * scale, -38.5 * scale, 2.8 * scale, 0, TAU); c.fill();
    c.restore();
  }

  function drawAmbient(c) {
    const vt = G.visualTime;
    // Slow cloud shadows drifting over the valley
    c.save();
    c.globalAlpha = .045;
    c.fillStyle = '#102418';
    const clouds = [
      { x: ((vt * 7 + 180) % 1780) - 250, y: 150, parts: [[0, 0, 150, 60], [95, 20, 120, 48], [-90, 16, 110, 44]] },
      { x: ((vt * 4 + 980) % 1760) - 240, y: 520, parts: [[0, 0, 180, 64], [120, -15, 120, 52], [-110, 10, 130, 46]] }
    ];
    for (const cloud of clouds) {
      for (const [ox, oy, rx, ry] of cloud.parts) {
        c.beginPath();
        c.ellipse(cloud.x + ox, cloud.y + oy, rx, ry, 0, 0, TAU);
        c.fill();
      }
    }
    c.restore();

    // Windmill turning blades
    c.save();
    c.translate(737, 87);
    c.rotate(vt * .31);
    c.strokeStyle = '#6b4e2d';
    c.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate(i / 4 * TAU);
      c.fillStyle = '#e6d8b7';
      c.strokeStyle = '#775d3b';
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(-3, -2); c.lineTo(-9, -40); c.lineTo(9, -40); c.lineTo(4, -2); c.closePath();
      c.fill(); c.stroke();
      c.strokeStyle = 'rgba(122,89,48,.55)';
      c.lineWidth = 1;
      for (let j = -32; j < -4; j += 7) {
        c.beginPath(); c.moveTo(-6, j); c.lineTo(7, j); c.stroke();
      }
      c.restore();
    }
    c.fillStyle = '#6d4a2b';
    c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fill();
    c.strokeStyle = '#c6a667'; c.lineWidth = 1.4; c.stroke();
    c.restore();

    // Pond ripples
    c.save();
    for (let i = 0; i < 3; i++) {
      const t = ((vt * .22 + i / 3) % 1);
      c.beginPath();
      c.ellipse(612 + i * 17, 646 + i * 5, 20 + t * 62, 4 + t * 13, -.05, 0, TAU);
      c.strokeStyle = `rgba(196,232,216,${(1 - t) * .18})`;
      c.lineWidth = 1.2;
      c.stroke();
    }
    c.restore();

    // Castle banner
    drawFlag(c, 1220, 272, 1.15, .3, '#a64734');
    drawFlag(c, 1131, 335, .65, 2.1, '#a64734');
    drawFlag(c, 1309, 335, .65, 3.4, '#a64734');

    // Torches at the cave and gate
    for (const torch of [{ x: 16, y: 330, p: 0 }, { x: 1174, y: 424, p: 2.2 }]) {
      const flicker = .72 + Math.sin(vt * 11 + torch.p) * .1 + Math.sin(vt * 23 + torch.p * 2) * .06;
      const g = c.createRadialGradient(torch.x, torch.y, 0, torch.x, torch.y, 32);
      g.addColorStop(0, `rgba(255,189,90,${.28 * flicker})`);
      g.addColorStop(1, 'rgba(255,150,40,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(torch.x, torch.y, 32, 0, TAU); c.fill();
      c.fillStyle = '#f6b24f';
      c.beginPath();
      c.ellipse(torch.x, torch.y, 3.2 + flicker, 6.5 * flicker, 0, 0, TAU);
      c.fill();
      c.fillStyle = '#ffe79c';
      c.beginPath();
      c.ellipse(torch.x, torch.y + 1, 1.5, 3.2 * flicker, 0, 0, TAU);
      c.fill();
    }

    // Birds
    for (const b of ambient.birds) {
      const t = vt * b.speed * .055 + b.phase;
      const x = b.baseX + Math.sin(t) * b.range;
      const y = b.baseY + Math.cos(t * 1.7) * 18 - Math.sin(t * .8) * 10;
      c.strokeStyle = 'rgba(46,61,42,.55)';
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(x - 5 * b.s, y);
      c.quadraticCurveTo(x - 2 * b.s, y - 3 * b.s, x, y);
      c.quadraticCurveTo(x + 2 * b.s, y - 3 * b.s, x + 5 * b.s, y);
      c.stroke();
    }

    // Butterflies
    for (const b of ambient.butterflies) {
      const t = vt * b.speed + b.phase;
      const x = b.baseX + Math.sin(t * 1.3) * 24 + Math.sin(t * .4) * 12;
      const y = b.baseY + Math.sin(t * 1.9) * 13;
      const flap = .55 + Math.abs(Math.sin(vt * 9 + b.phase)) * .75;
      c.save();
      c.translate(x, y);
      c.rotate(Math.sin(t) * .24);
      c.fillStyle = b.phase > 2 ? '#f4c665' : '#dfe9f1';
      c.strokeStyle = 'rgba(90,70,35,.55)';
      c.lineWidth = .8;
      c.beginPath(); c.ellipse(-3, 0, 3.5, 2.3 * flap, -.5, 0, TAU); c.fill(); c.stroke();
      c.beginPath(); c.ellipse(3, 0, 3.5, 2.3 * flap, .5, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = '#5b4a2a';
      c.fillRect(-.7, -2, 1.4, 4);
      c.restore();
    }

    // Drifting leaves
    for (const l of ambient.leaves) {
      c.save();
      c.translate(l.x, l.y);
      c.rotate(l.rot);
      c.globalAlpha = l.alpha;
      c.fillStyle = l.color;
      c.beginPath();
      c.ellipse(0, 0, 3.4, 1.6, 0, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(74,73,31,.3)';
      c.lineWidth = .7;
      c.beginPath(); c.moveTo(-2.5, 0); c.lineTo(2.5, 0); c.stroke();
      c.restore();
    }

    // Spawn portal mist at the cave when a wave is active
    if (G.waveActive) {
      const pulse = .5 + Math.sin(vt * 3) * .5;
      const g = c.createRadialGradient(6, 368, 0, 6, 368, 90);
      g.addColorStop(0, `rgba(154,69,42,${.14 + pulse * .07})`);
      g.addColorStop(1, 'rgba(110,54,36,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(6, 368, 90, 0, TAU); c.fill();
      for (let i = 0; i < 3; i++) {
        const t = ((vt * .6 + i * .31) % 1);
        c.beginPath();
        c.arc(6, 368, 14 + t * 25, 0, TAU);
        c.strokeStyle = `rgba(213,125,85,${(1 - t) * .18})`;
        c.lineWidth = 2;
        c.stroke();
      }
    }

    // Castle warning glow when the line is close to breaking
    if (G.lives <= 5 && G.phase === 'playing') {
      const pulse = .35 + Math.sin(vt * 4.2) * .25;
      const g = c.createRadialGradient(1218, 415, 20, 1218, 415, 170);
      g.addColorStop(0, `rgba(198,56,39,${.1 + pulse * .08})`);
      g.addColorStop(1, 'rgba(198,56,39,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(1218, 415, 170, 0, TAU); c.fill();
    }
  }

  // -------------------------------------------------------
  // Rendering: towers
  // -------------------------------------------------------
  function drawTowerBaseShadow(c, tower) {
    ellipse(c, 3, 8, 34, 12, 'rgba(22,34,18,.28)');
    if (tower.selected) {
      const pulse = .55 + Math.sin(G.visualTime * 4) * .2;
      c.beginPath(); c.ellipse(0, 2, 39, 20, 0, 0, TAU);
      c.strokeStyle = `rgba(247,220,145,${pulse})`;
      c.lineWidth = 2;
      c.stroke();
    }
  }

  function drawArcherTower(c, t, s) {
    c.save();
    c.scale(s, s);
    const lvl = t.level;
    // legs
    c.strokeStyle = '#4b321d';
    c.lineWidth = 5;
    c.lineCap = 'round';
    for (const sx of [-15, 15]) {
      c.beginPath(); c.moveTo(sx, 1); c.lineTo(sx * .72, -35); c.stroke();
      c.strokeStyle = '#7a5532'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(sx, 0); c.lineTo(sx * .72, -34); c.stroke();
      c.strokeStyle = '#4b321d'; c.lineWidth = 5;
    }
    // cross braces
    c.strokeStyle = '#6a4728'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(-15, -6); c.lineTo(14, -29); c.stroke();
    c.beginPath(); c.moveTo(15, -6); c.lineTo(-13, -29); c.stroke();
    // platform
    c.fillStyle = '#8a6138'; c.strokeStyle = '#432c18'; c.lineWidth = 2;
    roundRect(c, -23, -40, 46, 8, 2); c.fill(); c.stroke();
    c.fillStyle = '#a67948';
    roundRect(c, -20, -39, 40, 3, 1.2); c.fill();
    // railing
    c.strokeStyle = '#5e3c21'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-21, -40); c.lineTo(-21, -51); c.lineTo(21, -51); c.lineTo(21, -40); c.stroke();
    for (let x = -12; x <= 12; x += 12) { c.beginPath(); c.moveTo(x, -40); c.lineTo(x, -51); c.stroke(); }
    // roof
    c.fillStyle = lvl >= 3 ? '#c2973c' : '#3e7b4f';
    c.strokeStyle = '#2e4b2a'; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-27, -67); c.quadraticCurveTo(-16, -84, 0, -91);
    c.quadraticCurveTo(16, -84, 27, -67);
    c.quadraticCurveTo(0, -60, -27, -67);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = lvl >= 3 ? '#f0d383' : 'rgba(187,217,145,.5)';
    c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-22, -68); c.quadraticCurveTo(0, -62, 22, -68); c.stroke();
    if (lvl >= 2) {
      c.fillStyle = '#3e7b4f'; c.strokeStyle = '#2e4b2a';
      c.beginPath(); c.moveTo(-31, -60); c.lineTo(-43, -57); c.lineTo(-29, -51); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(31, -60); c.lineTo(43, -57); c.lineTo(29, -51); c.closePath(); c.fill(); c.stroke();
    }
    // archer
    c.save();
    c.translate(0, -46);
    const aim = t.angle;
    c.rotate(0);
    const face = Math.cos(aim) >= 0 ? 1 : -1;
    c.scale(face, 1);
    c.fillStyle = '#3f5e3b';
    c.beginPath(); c.ellipse(0, 4, 5, 7, 0, 0, TAU); c.fill();
    c.fillStyle = '#e5c79d';
    c.beginPath(); c.arc(0, -4, 4.5, 0, TAU); c.fill();
    c.strokeStyle = '#3f5e3b'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, -4.5, 5, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
    // bow
    c.strokeStyle = '#70451e'; c.lineWidth = 1.6;
    c.beginPath(); c.arc(6, 1, 7, -1.2, 1.2); c.stroke();
    c.strokeStyle = '#e8d6af'; c.lineWidth = .8;
    c.beginPath(); c.moveTo(8.6, -5.2); c.lineTo(8.6, 7.2); c.stroke();
    c.restore();
    // flag / level banners
    if (lvl >= 2) drawFlag(c, -19, -50, .35, 1.1, '#4b8150');
    if (lvl >= 3) {
      drawFlag(c, 19, -50, .4, 2.3, '#c19b47');
      c.fillStyle = '#f1d07e';
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.arc(-14 + i * 14, -73, 2.2, 0, TAU); c.fill();
      }
    }
    c.restore();
  }

  function drawBarracks(c, t, s) {
    c.save();
    c.scale(s, s);
    const lvl = t.level;
    ellipse(c, 1, 7, 28, 9, 'rgba(22,32,17,.2)');
    // walls
    c.fillStyle = '#9c8e73'; c.strokeStyle = '#4a3b29'; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-25, 5); c.lineTo(-23, -25); c.lineTo(23, -25); c.lineTo(25, 5); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(99,84,58,.45)'; c.lineWidth = 1;
    for (let y = -17; y < 4; y += 9) { c.beginPath(); c.moveTo(-22, y); c.lineTo(22, y); c.stroke(); }
    // gate
    c.fillStyle = '#4b3826'; c.strokeStyle = '#322417'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-9, 5); c.lineTo(-9, -11); c.quadraticCurveTo(0, -20, 9, -11); c.lineTo(9, 5); c.closePath(); c.fill(); c.stroke();
    for (let i = -5; i <= 5; i += 5) { c.strokeStyle = '#75583a'; c.beginPath(); c.moveTo(i, -9); c.lineTo(i, 5); c.stroke(); }
    // roof
    c.fillStyle = lvl >= 3 ? '#a84d3d' : '#944334'; c.strokeStyle = '#502a20'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-31, -23); c.lineTo(0, -47); c.lineTo(31, -23); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(244,205,137,.45)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(-27, -24); c.lineTo(0, -44); c.lineTo(27, -24); c.stroke();
    // side towers
    if (lvl >= 2) {
      for (const side of [-1, 1]) {
        const tx = side * 27;
        c.fillStyle = '#a89b7e'; c.strokeStyle = '#4a3b29';
        c.fillRect(tx - 7, -37, 14, 42); c.strokeRect(tx - 7, -37, 14, 42);
        c.fillStyle = '#883a2e';
        c.beginPath(); c.moveTo(tx - 11, -36); c.lineTo(tx, -51); c.lineTo(tx + 11, -36); c.closePath(); c.fill();
        c.strokeStyle = '#502a20'; c.stroke();
      }
    }
    // banner
    drawFlag(c, 17, -34, .48, 1.7, '#b24a39');
    if (lvl >= 3) {
      c.fillStyle = '#e4c268'; c.strokeStyle = '#6f4a1e'; c.lineWidth = 1.4;
      c.beginPath(); c.arc(0, -33, 6, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = '#5b3c21'; c.font = '700 6px Georgia'; c.textAlign = 'center'; c.fillText('V', 0, -31);
      drawFlag(c, -16, -30, .35, .4, '#d0aa54');
    }
    c.restore();
  }

  function drawMageTower(c, t, s) {
    c.save();
    c.scale(s, s);
    const lvl = t.level;
    ellipse(c, 2, 8, 26, 9, 'rgba(22,30,19,.25)');
    // stone tower
    c.fillStyle = '#8e8675'; c.strokeStyle = '#4d4a3d'; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-19, 5); c.lineTo(-15, -42); c.lineTo(15, -42); c.lineTo(19, 5); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(85,82,68,.42)'; c.lineWidth = 1;
    for (let y = -32; y < 3; y += 11) {
      c.beginPath(); c.moveTo(-18, y); c.lineTo(18, y); c.stroke();
      const off = (Math.abs(y) / 11) % 2 ? 7 : 0;
      for (let x = -16 + off; x < 17; x += 14) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 11); c.stroke(); }
    }
    // balcony
    c.fillStyle = '#a69c86'; c.strokeStyle = '#4d4a3d';
    roundRect(c, -23, -48, 46, 8, 2); c.fill(); c.stroke();
    // purple roof pieces
    c.fillStyle = '#5f4d7c'; c.strokeStyle = '#382d4c'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-20, -47); c.lineTo(0, -61); c.lineTo(20, -47); c.closePath(); c.fill(); c.stroke();
    if (lvl >= 2) {
      c.fillStyle = '#725a94';
      c.beginPath(); c.moveTo(-29, -45); c.lineTo(-36, -56); c.lineTo(-22, -53); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(29, -45); c.lineTo(36, -56); c.lineTo(22, -53); c.closePath(); c.fill(); c.stroke();
    }
    // crystal glow
    const bob = Math.sin(G.visualTime * 2.1 + t.anim) * 3;
    const cy = -77 + bob;
    const pulse = .55 + Math.sin(G.visualTime * 3.3) * .2;
    const glow = c.createRadialGradient(0, cy, 2, 0, cy, 31);
    glow.addColorStop(0, `rgba(142,231,242,${.3 * pulse})`);
    glow.addColorStop(1, 'rgba(106,199,231,0)');
    c.fillStyle = glow;
    c.beginPath(); c.arc(0, cy, 31, 0, TAU); c.fill();
    c.save();
    c.translate(0, cy);
    c.rotate(G.visualTime * .7);
    c.fillStyle = lvl >= 3 ? '#b5f6ff' : '#85dce9';
    c.strokeStyle = '#3e7e94'; c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, -16); c.lineTo(10, -5); c.lineTo(7, 11); c.lineTo(0, 17); c.lineTo(-7, 11); c.lineTo(-10, -5);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.72)';
    c.beginPath(); c.moveTo(-2, -11); c.lineTo(4, -3); c.lineTo(-2, 4); c.closePath(); c.fill();
    c.restore();
    if (lvl >= 3) {
      c.save();
      c.translate(0, cy);
      c.rotate(-G.visualTime * .9);
      c.strokeStyle = 'rgba(148,225,240,.48)';
      c.lineWidth = 1.2;
      c.setLineDash([5, 6]);
      c.beginPath(); c.arc(0, 0, 23, 0, TAU); c.stroke();
      c.setLineDash([]);
      c.restore();
      c.fillStyle = '#d7b45e';
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(-9 + i * 9, -51, 1.8, 0, TAU); c.fill(); }
    }
    c.restore();
  }

  function drawArtillery(c, t, s) {
    c.save();
    c.scale(s, s);
    const lvl = t.level;
    ellipse(c, 3, 8, 30, 10, 'rgba(22,30,17,.25)');
    // stone and wood base
    c.fillStyle = '#877a63'; c.strokeStyle = '#463d2f'; c.lineWidth = 2;
    roundRect(c, -23, -16, 46, 22, 3); c.fill(); c.stroke();
    c.fillStyle = '#9e8c6e';
    roundRect(c, -20, -16, 40, 5, 2); c.fill();
    c.fillStyle = '#6b4d2e'; c.strokeStyle = '#3b2a19';
    roundRect(c, -26, -6, 52, 10, 2); c.fill(); c.stroke();
    // wheels
    for (const wx of [-15, 12]) {
      c.fillStyle = '#5c4127'; c.strokeStyle = '#2f2317'; c.lineWidth = 2;
      c.beginPath(); c.arc(wx, 0, 9, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = '#8b6740';
      c.beginPath(); c.arc(wx, 0, 4, 0, TAU); c.fill();
      c.strokeStyle = '#b99a64'; c.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + G.visualTime * .2;
        c.beginPath(); c.moveTo(wx + Math.cos(a) * 4, Math.sin(a) * 4); c.lineTo(wx + Math.cos(a) * 8, Math.sin(a) * 8); c.stroke();
      }
    }
    // barrel pivot
    c.save();
    c.translate(0, -34);
    const recoil = t.recoil * 5;
    c.rotate(t.angle);
    c.translate(-recoil, 0);
    c.fillStyle = '#3b4546'; c.strokeStyle = '#232b2b'; c.lineWidth = 2;
    roundRect(c, -6, -8, 38, 16, 5); c.fill(); c.stroke();
    c.fillStyle = '#647171';
    roundRect(c, 1, -6, 27, 4, 2); c.fill();
    c.fillStyle = '#2c3435';
    roundRect(c, 27, -9, 9, 18, 3); c.fill(); c.stroke();
    c.fillStyle = '#121817';
    c.beginPath(); c.ellipse(35, 0, 3, 7, 0, 0, TAU); c.fill();
    c.fillStyle = lvl >= 3 ? '#c39b4c' : '#8d7540';
    c.fillRect(-1, -9, 3, 18);
    c.restore();
    // dwarf engineer
    c.save();
    c.translate(-14, -22);
    const face = 1;
    c.fillStyle = '#7a4b2e';
    c.beginPath(); c.ellipse(0, 6, 5, 7, 0, 0, TAU); c.fill();
    c.fillStyle = '#d8ad83'; c.beginPath(); c.arc(0, -2, 4.5, 0, TAU); c.fill();
    c.fillStyle = '#c56a3d';
    c.beginPath(); c.arc(0, -3, 5, Math.PI, TAU); c.fill();
    c.fillStyle = '#f0e5cf';
    c.beginPath(); c.moveTo(-3, 0); c.quadraticCurveTo(0, 12, 3, 0); c.closePath(); c.fill();
    c.strokeStyle = '#5b3a20'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(3, 2); c.lineTo(10, 7); c.stroke();
    c.restore();
    // little flag
    if (lvl >= 2) drawFlag(c, 20, -20, .32, 1.2, '#a44a36');
    if (lvl >= 3) {
      c.fillStyle = '#f1d27d';
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(-8 + i * 8, -12, 1.7, 0, TAU); c.fill(); }
    }
    c.restore();
  }

  function drawTower(c, t) {
    const s = 1 + (t.level - 1) * .045;
    c.save();
    c.translate(t.x, t.y);
    drawTowerBaseShadow(c, t);
    if (t.flash > 0) {
      const g = c.createRadialGradient(0, -30, 8, 0, -30, 50);
      g.addColorStop(0, `rgba(255,229,146,${t.flash * .25})`);
      g.addColorStop(1, 'rgba(255,229,146,0)');
      c.fillStyle = g; c.beginPath(); c.arc(0, -30, 50, 0, TAU); c.fill();
    }
    if (t.type === 'archer') drawArcherTower(c, t, s);
    else if (t.type === 'barracks') drawBarracks(c, t, s);
    else if (t.type === 'mage') drawMageTower(c, t, s);
    else drawArtillery(c, t, s);
    c.restore();
  }

  // -------------------------------------------------------
  // Rendering: enemies
  // -------------------------------------------------------
  function enemyFace(e) {
    return Math.cos(e.angle) >= 0 ? 1 : -1;
  }

  function drawEnemy(c, e) {
    if (e.dead || e.reached) return;
    const def = e.def;
    const baseScale = def.scale;
    const gateFade = clamp((PATH_LENGTH - e.dist) / 110, 0, 1);
    if (gateFade <= .02) return;
    const face = enemyFace(e);
    const walk = Math.sin(e.anim * (e.type === 'wolf' ? 14 : 9));
    const bob = e.blockedBy ? 0 : Math.abs(walk) * 1.3;
    const flyY = def.flying ? -25 + Math.sin(e.anim * 4.3) * 2.4 : 0;
    const barY = def.flying ? -77 : (-(def.boss ? 116 : def.troll ? 84 : def.scale > 1.05 ? 62 : 52));

    c.save();
    c.translate(e.x, e.y);
    c.globalAlpha = gateFade;
    // ground shadow
    const shadowR = (def.boss ? 29 : def.troll ? 23 : 15);
    ellipse(c, 2, 4, shadowR, shadowR * .34, `rgba(18,28,15,${def.flying ? .14 : .27})`);
    if (e.slowTimer > 0) {
      ellipse(c, 0, 0, shadowR + 6, 8, 'rgba(126,209,230,.11)');
      c.strokeStyle = 'rgba(133,220,240,.36)'; c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(0, 0, shadowR + 7, 8, 0, 0, TAU); c.stroke();
    }
    if (e.frenzyTimer > 0) {
      const pulse = .5 + Math.sin(G.visualTime * 12 + e.anim) * .2;
      c.strokeStyle = `rgba(239,123,76,${pulse})`;
      c.lineWidth = 1.6;
      c.beginPath(); c.ellipse(0, 0, shadowR + 8, 9, 0, 0, TAU); c.stroke();
      c.fillStyle = `rgba(239,102,60,${pulse * .1})`;
      c.beginPath(); c.ellipse(0, -10, shadowR + 5, 16, 0, 0, TAU); c.fill();
    }
    c.translate(0, flyY - bob);
    c.scale(face * baseScale, baseScale);
    if (e.flash > 0) c.filter = `brightness(${1 + e.flash * 1.1})`;
    if (e.spawnFlash > 0) c.globalAlpha = 1 - e.spawnFlash * .55;

    if (e.type === 'orc') drawOrcBody(c, e, walk, false);
    else if (e.type === 'wolf') drawWolfBody(c, e, walk);
    else if (e.type === 'armored') drawOrcBody(c, e, walk, true);
    else if (e.type === 'shaman') drawShamanBody(c, e, walk);
    else if (e.type === 'gargoyle') drawGargoyleBody(c, e, walk);
    else if (e.type === 'troll') drawTrollBody(c, e, walk);
    else if (e.type === 'boss') drawBossBody(c, e, walk);
    c.filter = 'none';
    c.globalAlpha = 1;
    c.restore();

    // burn aura
    if (e.burn && e.burn.time > 0) {
      c.save();
      c.globalAlpha = .45 + Math.sin(G.visualTime * 12) * .12;
      c.fillStyle = '#f28d3c';
      c.beginPath(); c.ellipse(e.x, e.y - 18 + flyY, 14 * baseScale, 22 * baseScale, 0, 0, TAU); c.fill();
      c.restore();
    }

    // health bar
    const ratio = clamp(e.hp / e.maxHp, 0, 1);
    const bw = def.boss ? 96 : def.troll ? 62 : def.scale > 1.05 ? 48 : 35;
    const bx = e.x - bw / 2;
    const by = e.y + barY + flyY;
    c.save();
    c.globalAlpha = gateFade;
    c.fillStyle = 'rgba(12,17,10,.7)';
    roundRect(c, bx - 1, by - 1, bw + 2, 7, 3); c.fill();
    c.fillStyle = ratio > .55 ? '#72b94e' : ratio > .28 ? '#d4a83d' : '#bf4e37';
    roundRect(c, bx, by, bw * ratio, 5, 2.5); c.fill();
    c.strokeStyle = 'rgba(239,217,162,.34)'; c.lineWidth = .8;
    roundRect(c, bx - 1.5, by - 1.5, bw + 3, 8, 4); c.stroke();
    c.beginPath(); c.moveTo(bx + 2, by + .8); c.lineTo(bx + bw - 2, by + .8); c.stroke();
    c.restore();

    if (def.boss) {
      c.save();
      c.font = '700 10px Georgia';
      c.textAlign = 'center';
      c.fillStyle = '#f3dc9b';
      c.strokeStyle = 'rgba(0,0,0,.65)'; c.lineWidth = 3;
      c.strokeText(def.name, e.x, by - 6);
      c.fillText(def.name, e.x, by - 6);
      c.restore();
    }
  }

  function drawOrcBody(c, e, walk, armored) {
    const legSwing = walk * (e.blockedBy ? 1.5 : 3.5);
    // legs
    c.strokeStyle = armored ? '#4a4536' : '#3e4f2c';
    c.lineWidth = armored ? 5 : 4;
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(-4, -9); c.lineTo(-4 + legSwing, -1); c.stroke();
    c.beginPath(); c.moveTo(4, -9); c.lineTo(4 - legSwing, -1); c.stroke();
    // body
    c.fillStyle = armored ? '#69724b' : '#688c45';
    c.strokeStyle = armored ? '#3a3d2b' : '#3b5228';
    c.lineWidth = 2;
    c.beginPath(); c.ellipse(0, -19, armored ? 12 : 10, 12, 0, 0, TAU); c.fill(); c.stroke();
    // leather harness
    c.strokeStyle = '#7a522e'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-7, -24); c.lineTo(6, -13); c.stroke();
    c.fillStyle = '#c6a058';
    c.beginPath(); c.arc(-7, -24, 2.2, 0, TAU); c.fill();
    // head
    c.fillStyle = armored ? '#7b824f' : '#76a052';
    c.strokeStyle = '#3b5228'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, -34, 8, 0, TAU); c.fill(); c.stroke();
    // ears
    c.beginPath(); c.moveTo(-7, -36); c.lineTo(-13, -39); c.lineTo(-7, -31); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(7, -36); c.lineTo(13, -39); c.lineTo(7, -31); c.closePath(); c.fill(); c.stroke();
    // eyes
    c.fillStyle = '#f1d06f';
    c.beginPath(); c.arc(2.5, -35, 1.6, 0, TAU); c.fill();
    c.fillStyle = '#2b2417';
    c.beginPath(); c.arc(3, -35, .8, 0, TAU); c.fill();
    // tusks
    c.strokeStyle = '#efe3c0'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-2, -28); c.lineTo(-3, -25); c.stroke();
    c.beginPath(); c.moveTo(3, -28); c.lineTo(4, -25); c.stroke();
    if (armored) {
      // helmet
      c.fillStyle = '#72786d'; c.strokeStyle = '#3f423c'; c.lineWidth = 1.8;
      c.beginPath(); c.arc(0, -36, 9, Math.PI, TAU); c.lineTo(9, -33); c.lineTo(-9, -33); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#b6b19c';
      c.beginPath(); c.moveTo(-9, -38); c.lineTo(-15, -46); c.lineTo(-6, -41); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(9, -38); c.lineTo(15, -46); c.lineTo(6, -41); c.closePath(); c.fill();
      // shield
      c.save();
      c.translate(-10, -18);
      c.rotate(-.16);
      c.fillStyle = '#5d6b69'; c.strokeStyle = '#343c3b'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(-6, -9); c.lineTo(6, -9); c.lineTo(7, 5); c.lineTo(0, 12); c.lineTo(-7, 5); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#c7ac68'; c.beginPath(); c.arc(0, 0, 2.4, 0, TAU); c.fill();
      c.restore();
      // axe
      c.strokeStyle = '#553a22'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(9, -19); c.lineTo(18, -35); c.stroke();
      c.fillStyle = '#9aa39b'; c.strokeStyle = '#4e5652'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(15, -36); c.lineTo(24, -33); c.lineTo(20, -26); c.closePath(); c.fill(); c.stroke();
    } else {
      // crude axe
      c.strokeStyle = '#5d3f23'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(8, -18); c.lineTo(16, -31); c.stroke();
      c.fillStyle = '#99a197'; c.strokeStyle = '#505650'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(14, -32); c.lineTo(21, -30); c.lineTo(18, -25); c.closePath(); c.fill(); c.stroke();
    }
    if (e.def.boss) {
      // handled elsewhere
    }
  }

  function drawWolfBody(c, e, walk) {
    const legSwing = walk * 5;
    // tail
    c.strokeStyle = '#4d4a43'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-12, -15); c.quadraticCurveTo(-24, -20, -24, -29); c.stroke();
    // legs
    c.strokeStyle = '#4d4a43'; c.lineWidth = 3.5; c.lineCap = 'round';
    for (const [lx, dir] of [[-9, 1], [-4, -1], [8, -1], [12, 1]]) {
      c.beginPath(); c.moveTo(lx, -10); c.lineTo(lx + legSwing * dir * .6, -1); c.stroke();
    }
    // body
    c.fillStyle = '#78756b'; c.strokeStyle = '#46443d'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(0, -16, 17, 9, -.06, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#8a877c';
    c.beginPath(); c.ellipse(-3, -20, 12, 4, -.05, 0, TAU); c.fill();
    // head
    c.fillStyle = '#817e73'; c.strokeStyle = '#46443d';
    c.beginPath(); c.ellipse(15, -24, 9, 6.5, .08, 0, TAU); c.fill(); c.stroke();
    // ears
    c.beginPath(); c.moveTo(10, -29); c.lineTo(9, -37); c.lineTo(15, -30); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(16, -30); c.lineTo(18, -38); c.lineTo(21, -29); c.closePath(); c.fill(); c.stroke();
    // eye
    c.fillStyle = '#e6b84e';
    c.beginPath(); c.arc(18, -25, 1.5, 0, TAU); c.fill();
    // nose
    c.fillStyle = '#2e2b26';
    c.beginPath(); c.arc(23.5, -22, 1.6, 0, TAU); c.fill();
    // rider
    c.fillStyle = '#6a4a2d'; c.strokeStyle = '#3d2a18'; c.lineWidth = 1.5;
    c.beginPath(); c.ellipse(0, -28, 6, 8, .1, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#77a052';
    c.beginPath(); c.arc(2, -38, 5, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#d8c08f';
    c.beginPath(); c.moveTo(-1, -36); c.lineTo(-3, -32); c.stroke();
    // spear
    c.strokeStyle = '#5d4126'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-4, -20); c.lineTo(11, -50); c.stroke();
    c.fillStyle = '#9da49b';
    c.beginPath(); c.moveTo(11, -50); c.lineTo(15, -56); c.lineTo(13, -47); c.closePath(); c.fill();
  }

  function drawShamanBody(c, e, walk) {
    const sway = Math.sin(e.anim * 3.2) * 2;
    // robe
    c.fillStyle = '#5d4779'; c.strokeStyle = '#352843'; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-10, -2);
    c.quadraticCurveTo(-12, -23, 0, -33);
    c.quadraticCurveTo(12, -23, 10, -2);
    c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = '#8d6fa9'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-7, -7); c.lineTo(7, -7); c.stroke();
    // hood
    c.fillStyle = '#715388'; c.strokeStyle = '#3a2b4b';
    c.beginPath(); c.arc(0, -38, 9, Math.PI, TAU);
    c.quadraticCurveTo(10, -30, 6, -27);
    c.lineTo(-6, -27);
    c.quadraticCurveTo(-10, -30, -9, -38);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#d8c27e';
    c.beginPath(); c.ellipse(0, -31, 4.5, 3.2, 0, 0, TAU); c.fill();
    c.fillStyle = '#7ce0bb';
    c.beginPath(); c.arc(2, -31, 1.2, 0, TAU); c.fill();
    // staff
    c.save();
    c.translate(13 + sway, -22);
    c.rotate(.1);
    c.strokeStyle = '#6d4a2a'; c.lineWidth = 2.3;
    c.beginPath(); c.moveTo(0, 18); c.lineTo(0, -21); c.stroke();
    const glow = c.createRadialGradient(0, -24, 1, 0, -24, 12);
    glow.addColorStop(0, 'rgba(132,239,196,.55)');
    glow.addColorStop(1, 'rgba(132,239,196,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(0, -24, 12, 0, TAU); c.fill();
    c.fillStyle = '#7ee3b9'; c.strokeStyle = '#3c8a70'; c.lineWidth = 1.2;
    c.beginPath(); c.arc(0, -24, 4, 0, TAU); c.fill(); c.stroke();
    c.restore();
    // floating rune
    c.fillStyle = 'rgba(139,231,194,.7)';
    c.save(); c.translate(0, -50); c.rotate(G.visualTime * .9);
    c.beginPath(); c.moveTo(0, -5); c.lineTo(5, 0); c.lineTo(0, 5); c.lineTo(-5, 0); c.closePath(); c.fill();
    c.restore();
  }

  function drawGargoyleBody(c, e, walk) {
    const flap = Math.sin(e.anim * 5.5);
    // wings behind
    c.save();
    c.fillStyle = '#536b74'; c.strokeStyle = '#30434a'; c.lineWidth = 1.8;
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      c.beginPath();
      c.moveTo(4, -20);
      c.quadraticCurveTo(17, -36 - flap * 6, 32, -29 - flap * 4);
      c.quadraticCurveTo(21, -24, 22, -17);
      c.quadraticCurveTo(14, -19, 10, -12);
      c.closePath();
      c.fill(); c.stroke();
      c.strokeStyle = 'rgba(159,186,194,.35)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(7, -20); c.lineTo(24, -26); c.stroke();
      c.restore();
    }
    c.restore();
    // body
    c.fillStyle = '#627c86'; c.strokeStyle = '#33464d'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(0, -17, 9, 12, 0, 0, TAU); c.fill(); c.stroke();
    // legs
    c.strokeStyle = '#3f555d'; c.lineWidth = 3.2;
    c.beginPath(); c.moveTo(-5, -8); c.lineTo(-8 + walk * .4, 0); c.stroke();
    c.beginPath(); c.moveTo(5, -8); c.lineTo(8 - walk * .4, 0); c.stroke();
    // tail
    c.strokeStyle = '#455c64'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-6, -13); c.quadraticCurveTo(-20, -8, -18, -21); c.stroke();
    c.fillStyle = '#8ca1a7';
    c.beginPath(); c.moveTo(-18, -21); c.lineTo(-23, -18); c.lineTo(-17, -15); c.closePath(); c.fill();
    // head
    c.fillStyle = '#708b95'; c.strokeStyle = '#33464d';
    c.beginPath(); c.arc(0, -31, 8, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-6, -37); c.lineTo(-10, -45); c.lineTo(-3, -38); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(6, -37); c.lineTo(10, -45); c.lineTo(3, -38); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#f0c75c';
    c.beginPath(); c.arc(3, -32, 1.7, 0, TAU); c.fill();
    c.fillStyle = '#2e2920'; c.beginPath(); c.arc(3.4, -32, .7, 0, TAU); c.fill();
    // arms with claws
    c.strokeStyle = '#526b74'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(-8, -20); c.lineTo(-15, -13); c.stroke();
    c.beginPath(); c.moveTo(8, -20); c.lineTo(15, -13); c.stroke();
  }

  function drawTrollBody(c, e, walk) {
    const legSwing = walk * 4;
    // legs
    c.strokeStyle = '#3f4d31'; c.lineWidth = 7; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-7, -15); c.lineTo(-9 + legSwing, -1); c.stroke();
    c.beginPath(); c.moveTo(7, -15); c.lineTo(9 - legSwing, -1); c.stroke();
    // body
    c.fillStyle = '#63754d'; c.strokeStyle = '#37452b'; c.lineWidth = 2.2;
    c.beginPath(); c.ellipse(0, -31, 16, 19, 0, 0, TAU); c.fill(); c.stroke();
    // belly
    c.fillStyle = '#7e8c5e';
    c.beginPath(); c.ellipse(2, -26, 9, 11, 0, 0, TAU); c.fill();
    // moss patches
    c.fillStyle = '#4e753a';
    c.beginPath(); c.ellipse(-8, -41, 6, 4, -.3, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(10, -20, 4, 3, .2, 0, TAU); c.fill();
    // head
    c.fillStyle = '#74845a'; c.strokeStyle = '#37452b';
    c.beginPath(); c.arc(2, -55, 11, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-6, -63); c.lineTo(-12, -69); c.lineTo(-4, -66); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(10, -63); c.lineTo(16, -69); c.lineTo(8, -66); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#e7c45d';
    c.beginPath(); c.arc(6, -56, 2, 0, TAU); c.fill();
    c.fillStyle = '#2f2a1b'; c.beginPath(); c.arc(6.5, -56, .9, 0, TAU); c.fill();
    c.strokeStyle = '#dfd0a6'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-2, -49); c.lineTo(-3, -45); c.stroke();
    c.beginPath(); c.moveTo(7, -49); c.lineTo(8, -45); c.stroke();
    // club
    c.save();
    c.translate(17, -35);
    c.rotate(-.35 + Math.sin(e.anim * 3) * .04);
    c.strokeStyle = '#5f4329'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(6, 26); c.stroke();
    c.fillStyle = '#6f5131'; c.strokeStyle = '#3b2a18'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(8, 29, 9, 13, -.1, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#9e8154';
    for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(3 + i * 4, 24 + i * 4, 1.6, 0, TAU); c.fill(); }
    c.restore();
  }

  function drawBossBody(c, e, walk) {
    const legSwing = walk * 3.5;
    // cape
    c.fillStyle = '#7d2f28'; c.strokeStyle = '#431b17'; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-11, -58);
    c.quadraticCurveTo(-30, -40, -23, -9);
    c.lineTo(-9, -19);
    c.lineTo(0, -7);
    c.lineTo(9, -19);
    c.lineTo(23, -9);
    c.quadraticCurveTo(30, -40, 11, -58);
    c.closePath(); c.fill(); c.stroke();
    // legs
    c.strokeStyle = '#33482b'; c.lineWidth = 8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-8, -18); c.lineTo(-10 + legSwing, -1); c.stroke();
    c.beginPath(); c.moveTo(8, -18); c.lineTo(10 - legSwing, -1); c.stroke();
    // body
    c.fillStyle = '#4b6c3f'; c.strokeStyle = '#293d25'; c.lineWidth = 2.5;
    c.beginPath(); c.ellipse(0, -39, 19, 23, 0, 0, TAU); c.fill(); c.stroke();
    // armor chest
    c.fillStyle = '#59615a'; c.strokeStyle = '#2e332e';
    c.beginPath();
    c.moveTo(-14, -46); c.quadraticCurveTo(0, -58, 14, -46);
    c.lineTo(10, -28); c.quadraticCurveTo(0, -22, -10, -28); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = '#c6a24f'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-12, -40); c.lineTo(0, -35); c.lineTo(12, -40); c.stroke();
    // head
    c.fillStyle = '#577646'; c.strokeStyle = '#293d25';
    c.beginPath(); c.arc(0, -66, 13, 0, TAU); c.fill(); c.stroke();
    // ears
    c.beginPath(); c.moveTo(-11, -69); c.lineTo(-20, -75); c.lineTo(-10, -62); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(11, -69); c.lineTo(20, -75); c.lineTo(10, -62); c.closePath(); c.fill(); c.stroke();
    // helmet
    c.fillStyle = '#4f554d'; c.strokeStyle = '#2c302b'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, -69, 14, Math.PI * 1.03, Math.PI * 1.97); c.lineTo(12, -63); c.lineTo(-12, -63); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#bfae87';
    c.beginPath(); c.moveTo(-12, -75); c.lineTo(-25, -92); c.lineTo(-7, -80); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(12, -75); c.lineTo(25, -92); c.lineTo(7, -80); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#f1c85b';
    c.beginPath(); c.arc(5, -66, 2.2, 0, TAU); c.fill();
    c.fillStyle = '#2a2416'; c.beginPath(); c.arc(5.5, -66, 1, 0, TAU); c.fill();
    // tusks
    c.strokeStyle = '#efe2bd'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(-4, -56); c.lineTo(-6, -50); c.stroke();
    c.beginPath(); c.moveTo(6, -56); c.lineTo(8, -50); c.stroke();
    // axe
    c.save();
    c.translate(24, -47);
    c.rotate(-.15 + Math.sin(e.anim * 2.4) * .04);
    c.strokeStyle = '#5b3f24'; c.lineWidth = 4.2;
    c.beginPath(); c.moveTo(0, 30); c.lineTo(4, -24); c.stroke();
    c.fillStyle = '#a5aca2'; c.strokeStyle = '#4e5550'; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(2, -27); c.quadraticCurveTo(24, -39, 30, -20);
    c.quadraticCurveTo(22, -16, 12, -10); c.lineTo(2, -13); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(7, -27); c.quadraticCurveTo(22, -32, 26, -21); c.stroke();
    c.restore();
    // shield
    c.save();
    c.translate(-17, -33);
    c.rotate(.12);
    c.fillStyle = '#5d6560'; c.strokeStyle = '#2f3531'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-9, -14); c.lineTo(9, -14); c.lineTo(10, 7); c.lineTo(0, 17); c.lineTo(-10, 7); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#b34a38';
    c.beginPath(); c.moveTo(-7, -11); c.lineTo(7, -11); c.lineTo(7, 5); c.lineTo(0, 13); c.lineTo(-7, 5); c.closePath(); c.fill();
    c.fillStyle = '#e3c469';
    c.beginPath(); c.arc(0, -1, 3.2, 0, TAU); c.fill();
    c.restore();
    // aura particles
    c.save();
    c.globalAlpha = .2 + Math.sin(e.anim * 2) * .06;
    c.strokeStyle = '#d3a94f'; c.lineWidth = 1.5;
    c.beginPath(); c.ellipse(0, 2, 30, 10, 0, 0, TAU); c.stroke();
    c.restore();
  }

  // -------------------------------------------------------
  // Rendering: fighters & projectiles & particles
  // -------------------------------------------------------
  function drawFighter(c, f) {
    if (f.removed) return;
    if (f.dead) {
      if (f.owner) {
        const ratio = clamp(1 - f.respawn / Math.max(.001, f.respawnTime), 0, 1);
        c.save();
        c.globalAlpha = .28;
        c.strokeStyle = '#d8c78f'; c.lineWidth = 1.2;
        c.beginPath(); c.arc(f.homeX, f.homeY - 10, 8, -Math.PI / 2, -Math.PI / 2 + TAU * ratio); c.stroke();
        c.restore();
      }
      return;
    }
    const isMilitia = f.kind === 'militia';
    const move = f.state === 'move';
    const bob = move ? Math.abs(Math.sin(f.anim * 9)) * 1.8 : Math.sin(f.anim * 2.2) * .6;
    const face = f.face || 1;
    const lvl = f.owner ? f.owner.level : 1;
    c.save();
    c.translate(f.x, f.y);
    ellipse(c, 1, 2, 9, 3.4, 'rgba(18,28,15,.26)');
    c.translate(0, -bob);
    c.scale(face, 1);
    if (f.flash > 0) c.filter = `brightness(${1 + f.flash})`;
    if (isMilitia && f.lifetime < 3) c.globalAlpha = .35 + Math.abs(Math.sin(f.lifetime * 8)) * .65;
    // legs
    const swing = move ? Math.sin(f.anim * 10) * 3 : 0;
    c.strokeStyle = '#46362a'; c.lineWidth = 2.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-3, -7); c.lineTo(-3 + swing, 0); c.stroke();
    c.beginPath(); c.moveTo(3, -7); c.lineTo(3 - swing, 0); c.stroke();
    // body tabard
    c.fillStyle = isMilitia ? '#728f54' : (lvl >= 3 ? '#496d8e' : '#486b88');
    c.strokeStyle = '#263b4a'; c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-6, -20); c.lineTo(6, -20); c.lineTo(7, -6); c.lineTo(0, -3); c.lineTo(-7, -6); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = isMilitia ? '#c9b06a' : '#c8a653';
    c.fillRect(-5, -14, 10, 2);
    // head
    c.fillStyle = '#dfb88d';
    c.beginPath(); c.arc(0, -24, 4.7, 0, TAU); c.fill();
    // helmet
    c.fillStyle = isMilitia ? '#6d5b3e' : '#87919a';
    c.strokeStyle = '#3b4044'; c.lineWidth = 1.2;
    c.beginPath(); c.arc(0, -25, 5.2, Math.PI, TAU); c.lineTo(5, -23); c.lineTo(-5, -23); c.closePath(); c.fill(); c.stroke();
    // shield
    c.save();
    c.translate(-7, -13);
    c.fillStyle = isMilitia ? '#7a5b36' : '#65727a'; c.strokeStyle = '#303b40'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-4, -6); c.lineTo(4, -6); c.lineTo(4, 4); c.lineTo(0, 8); c.lineTo(-4, 4); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = isMilitia ? '#d0b56a' : '#d0ae5f'; c.beginPath(); c.arc(0, 0, 1.5, 0, TAU); c.fill();
    c.restore();
    // sword
    c.save();
    const swingArm = f.state === 'fight' ? Math.sin(f.anim * 12) * .5 : -.1;
    c.translate(7, -14);
    c.rotate(-.55 + swingArm);
    c.fillStyle = '#d9dddd'; c.strokeStyle = '#707b7c'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(1.5, 0); c.lineTo(1.5, 14); c.lineTo(0, 17); c.lineTo(-1.5, 14); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#8b6630';
    c.fillRect(-3, -2, 6, 2);
    c.restore();
    c.filter = 'none';
    c.restore();
    // health bar
    if (f.hp < f.maxHp) {
      const ratio = clamp(f.hp / f.maxHp, 0, 1);
      c.save();
      c.fillStyle = 'rgba(13,18,10,.75)'; c.fillRect(f.x - 11, f.y - 38, 22, 3);
      c.fillStyle = isMilitia ? '#9bc47a' : '#78b85a'; c.fillRect(f.x - 11, f.y - 38, 22 * ratio, 3);
      c.restore();
    }
  }

  function drawProjectiles(c) {
    for (const p of G.projectiles) {
      if (p.dead) continue;
      if (p instanceof Arrow) {
        c.save();
        for (let i = 0; i < p.trail.length; i++) {
          const tr = p.trail[i];
          const a = (i + 1) / p.trail.length * .3;
          c.strokeStyle = `rgba(255,244,205,${a})`;
          c.lineWidth = 1.2;
          c.beginPath(); c.moveTo(tr.x, tr.y); c.lineTo(p.x, p.y); c.stroke();
        }
        c.translate(p.x, p.y);
        c.rotate(p.angle);
        c.fillStyle = '#d6b77a'; c.strokeStyle = '#6c4a25'; c.lineWidth = .7;
        c.beginPath(); c.moveTo(-10, 0); c.lineTo(7, 0); c.stroke();
        c.fillStyle = '#eef1e8';
        c.beginPath(); c.moveTo(-10, 0); c.lineTo(-7, -2.4); c.lineTo(-5, 0); c.lineTo(-7, 2.4); c.closePath(); c.fill();
        c.fillStyle = '#9ba39b';
        c.beginPath(); c.moveTo(5, 0); c.lineTo(10, -2); c.lineTo(10, 2); c.closePath(); c.fill();
        c.restore();
      } else if (p instanceof MagicOrb) {
        c.save();
        c.translate(p.x, p.y);
        const g = c.createRadialGradient(0, 0, 1, 0, 0, 13);
        g.addColorStop(0, 'rgba(255,255,255,.95)');
        g.addColorStop(.28, 'rgba(162,233,244,.9)');
        g.addColorStop(.62, 'rgba(145,105,211,.5)');
        g.addColorStop(1, 'rgba(122,75,190,0)');
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, 13, 0, TAU); c.fill();
        c.fillStyle = '#eaffff'; c.beginPath(); c.arc(0, 0, 2.2, 0, TAU); c.fill();
        c.restore();
      } else if (p instanceof Bomb) {
        const groundY = lerp(p.sy, p.ty, clamp(p.t, 0, 1));
        c.save();
        c.globalAlpha = .25;
        ellipse(c, p.x, groundY + 3, 7 + p.t * 4, 3 + p.t * 2, 'rgba(22,30,17,.6)');
        c.restore();
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.fillStyle = '#303934'; c.strokeStyle = '#171d1a'; c.lineWidth = 1.4;
        c.beginPath(); c.arc(0, 0, 6.5, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = '#66736a'; c.beginPath(); c.arc(-2, -2, 2, 0, TAU); c.fill();
        c.strokeStyle = '#7a5e37'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(3, -5); c.quadraticCurveTo(8, -10, 6, -13); c.stroke();
        c.fillStyle = '#ffd36b';
        c.beginPath(); c.arc(6, -13, 2, 0, TAU); c.fill();
        c.restore();
      }
    }
    for (const s of G.strikes) {
      if (s.impacted) continue;
      const t = clamp(s.t / s.duration, 0, 1);
      const startX = s.tx + 300, startY = s.ty - 480;
      const x = lerp(startX, s.tx, easeInOutSine(t));
      const y = lerp(startY, s.ty, t * t);
      // target marker
      c.save();
      c.translate(s.tx, s.ty);
      c.rotate(G.visualTime * .7);
      c.strokeStyle = `rgba(255,164,77,${.4 + t * .5})`;
      c.lineWidth = 2; c.setLineDash([9, 8]);
      c.beginPath(); c.arc(0, 0, 112, 0, TAU); c.stroke();
      c.setLineDash([]);
      c.strokeStyle = `rgba(255,215,129,${.5 + t * .4})`;
      c.beginPath(); c.arc(0, 0, 22 + Math.sin(G.visualTime * 5) * 3, 0, TAU); c.stroke();
      c.restore();
      // meteor body & trail
      c.save();
      c.translate(x, y);
      c.rotate(-.6);
      const grad = c.createLinearGradient(-40, 0, 14, 0);
      grad.addColorStop(0, 'rgba(255,103,35,0)');
      grad.addColorStop(.55, 'rgba(255,153,57,.65)');
      grad.addColorStop(1, 'rgba(255,231,157,.95)');
      c.fillStyle = grad;
      c.beginPath(); c.moveTo(-55, -10); c.quadraticCurveTo(-10, -5, 13, 0); c.quadraticCurveTo(-10, 5, -55, 10); c.closePath(); c.fill();
      c.fillStyle = '#6b4030'; c.strokeStyle = '#ffb65f'; c.lineWidth = 2;
      c.beginPath(); c.arc(14, 0, 10, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = '#ffdf91'; c.beginPath(); c.arc(10, -2, 3, 0, TAU); c.fill();
      c.restore();
      // smoke trail
      if (Math.random() < .5) {
        addParticle({
          x: x + (Math.random() - .5) * 16, y: y + (Math.random() - .5) * 8,
          vx: (Math.random() - .5) * 20 - 22, vy: (Math.random() - .5) * 15,
          life: .55, size: 5 + Math.random() * 6, color: 'rgba(91,72,61,.5)',
          gravity: -8, drag: .96, kind: 'smoke'
        });
      }
    }
  }

  function drawParticles(c) {
    for (const p of G.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      c.save();
      if (p.kind === 'ring') {
        const t = 1 - a;
        const r = lerp(p.size, p.vx, easeOutCubic(t));
        c.globalAlpha = a * p.alpha;
        c.strokeStyle = p.color;
        c.lineWidth = 2.5 * a + .5;
        c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.stroke();
      } else if (p.kind === 'smoke') {
        c.globalAlpha = a * .7 * p.alpha;
        c.fillStyle = p.color;
        c.beginPath(); c.arc(p.x, p.y, p.size * (1.2 - a * .25), 0, TAU); c.fill();
      } else if (p.kind === 'coin') {
        c.globalAlpha = a;
        c.translate(p.x, p.y);
        c.rotate(p.rot + G.visualTime * 7);
        c.scale(Math.abs(Math.cos(p.rot + G.visualTime * 7)) * .7 + .3, 1);
        c.fillStyle = p.color; c.strokeStyle = '#6f4a19'; c.lineWidth = .8;
        c.beginPath(); c.arc(0, 0, p.size + 1, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,247,195,.8)';
        c.beginPath(); c.arc(-.5, -.5, p.size * .4, 0, TAU); c.fill();
      } else if (p.kind === 'spark') {
        c.globalAlpha = a;
        c.strokeStyle = p.color; c.lineWidth = p.size * .6;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .035, p.y - p.vy * .035); c.stroke();
      } else if (p.kind === 'leaf') {
        c.globalAlpha = a; c.translate(p.x, p.y); c.rotate(p.rot);
        c.fillStyle = p.color;
        c.beginPath(); c.ellipse(0, 0, p.size, p.size * .38, 0, 0, TAU); c.fill();
      } else {
        c.globalAlpha = a * p.alpha;
        c.fillStyle = p.color;
        c.beginPath(); c.arc(p.x, p.y, p.size * (0.5 + a * .5), 0, TAU); c.fill();
      }
      c.restore();
    }
    for (const t of G.texts) {
      const a = clamp(t.life / t.max, 0, 1);
      c.save();
      c.globalAlpha = Math.min(1, a * 1.8);
      c.font = `700 ${t.size}px "Microsoft YaHei", sans-serif`;
      c.textAlign = 'center';
      c.strokeStyle = 'rgba(25,19,10,.75)'; c.lineWidth = 3;
      c.strokeText(t.text, t.x, t.y);
      c.fillStyle = t.color;
      c.fillText(t.text, t.x, t.y);
      c.restore();
    }
  }

  function drawBossBar(c) {
    const boss = G.boss;
    if (!boss || boss.dead || boss.reached || G.phase !== 'playing') return;
    const ratio = clamp(boss.hp / boss.maxHp, 0, 1);
    const bw = 500;
    const x = (W - bw) / 2;
    const y = 592;
    c.save();
    const low = ratio < .3;
    const pulse = low ? .55 + Math.sin(G.visualTime * 6) * .25 : 0;
    c.shadowColor = 'rgba(0,0,0,.55)';
    c.shadowBlur = 18;
    roundRect(c, x, y, bw, 38, 5);
    c.fillStyle = 'rgba(14,22,13,.92)';
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = 'rgba(215,178,96,.62)';
    c.lineWidth = 1.3;
    c.stroke();
    c.strokeStyle = 'rgba(215,178,96,.16)';
    roundRect(c, x + 3, y + 3, bw - 6, 32, 3);
    c.stroke();
    // little warning sigil
    c.fillStyle = low ? '#e05b43' : '#c9a153';
    c.beginPath();
    c.moveTo(x + 18, y + 9);
    c.lineTo(x + 26, y + 15);
    c.lineTo(x + 22, y + 29);
    c.lineTo(x + 11, y + 24);
    c.closePath();
    c.fill();
    c.fillStyle = '#2a1d10';
    c.font = '700 9px Georgia';
    c.textAlign = 'center';
    c.fillText('!', x + 18.5, y + 21);
    // name & values
    c.textAlign = 'left';
    c.font = '700 13px "Microsoft YaHei", sans-serif';
    c.fillStyle = '#f0dbaa';
    c.fillText('碎盾督军 · 格罗姆', x + 35, y + 15);
    c.textAlign = 'right';
    c.font = '700 10px Georgia, serif';
    c.fillStyle = ratio < .3 ? '#f39b7f' : '#cdbb93';
    c.fillText(`${Math.ceil(boss.hp)} / ${boss.maxHp}`, x + bw - 12, y + 15);
    // bar
    c.fillStyle = 'rgba(0,0,0,.55)';
    roundRect(c, x + 35, y + 22, bw - 49, 8, 4);
    c.fill();
    const grad = c.createLinearGradient(x, 0, x + bw, 0);
    grad.addColorStop(0, low ? '#8f2c21' : '#7a2c23');
    grad.addColorStop(.5, low ? '#e25d40' : '#b84b35');
    grad.addColorStop(1, low ? '#f0a071' : '#d39c5a');
    c.fillStyle = grad;
    roundRect(c, x + 36, y + 23, (bw - 51) * ratio, 6, 3);
    c.fill();
    c.strokeStyle = low ? `rgba(255,126,92,${.35 + pulse * .45})` : 'rgba(237,207,137,.34)';
    c.lineWidth = 1;
    c.stroke();
    c.restore();
  }

  // -------------------------------------------------------
  // Main render
  // -------------------------------------------------------
  function render() {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (G.shake > .2) {
      G.shakeX = (Math.random() - .5) * G.shake;
      G.shakeY = (Math.random() - .5) * G.shake;
      ctx.translate(G.shakeX, G.shakeY);
    }
    ctx.drawImage(bgCanvas, 0, 0);
    drawAmbient(ctx);

    // Range indicator beneath everything else
    if (G.selectedTower) {
      const t = G.selectedTower;
      if (!t.removed) drawRange(t.x, t.y, t.stats.range, t.type === 'mage' ? '#9bdcea' : t.type === 'archer' ? '#b8e28a' : '#e2c274', .07);
    }
    if (G.aimSpell) {
      const r = G.aimSpell === 'meteor' ? 112 : 42;
      drawRange(mouse.x, mouse.y, r, G.aimSpell === 'meteor' ? '#ff9b55' : '#e8d7a0', .1);
      ctx.save();
      ctx.translate(mouse.x, mouse.y);
      ctx.rotate(G.visualTime * 1.2);
      ctx.strokeStyle = G.aimSpell === 'meteor' ? 'rgba(255,194,116,.75)' : 'rgba(237,221,176,.75)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 8]);
      ctx.beginPath(); ctx.arc(0, 0, r + 5, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Hover pad glow
    for (const pad of G.pads) {
      const isHover = pointInCircle(mouse.x, mouse.y, pad.x, pad.y, 31);
      if (isHover && G.phase === 'playing' && !G.paused && !G.aimSpell) {
        ctx.save();
        const pulse = .4 + Math.sin(G.visualTime * 4) * .16;
        ctx.strokeStyle = `rgba(246,221,151,${pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(pad.x, pad.y - 2, 34, 29, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = `rgba(246,221,151,${pulse * .12})`;
        ctx.beginPath(); ctx.ellipse(pad.x, pad.y - 2, 33, 28, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }

    // y-sorted world objects
    const drawables = [];
    for (const t of G.towers) if (!t.removed) drawables.push({ y: t.y + 5, kind: 'tower', obj: t });
    for (const e of G.enemies) if (!e.dead && !e.reached) drawables.push({ y: e.y + (e.def.flying ? 0 : 4), kind: 'enemy', obj: e });
    for (const f of G.fighters) if (!f.removed) drawables.push({ y: f.y + (f.dead ? 0 : 2), kind: 'fighter', obj: f });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) {
      if (d.kind === 'tower') drawTower(ctx, d.obj);
      else if (d.kind === 'enemy') drawEnemy(ctx, d.obj);
      else drawFighter(ctx, d.obj);
    }

    drawProjectiles(ctx);
    drawParticles(ctx);
    drawBossBar(ctx);

    // Vignette / damage flash
    if (G.hitFlash > 0) {
      const a = G.hitFlash * .5;
      const g = ctx.createRadialGradient(W / 2, H / 2, H * .23, W / 2, H / 2, H * .78);
      g.addColorStop(0, 'rgba(170,35,20,0)');
      g.addColorStop(1, `rgba(150,26,14,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // edge light
    const edge = ctx.createRadialGradient(W / 2, H / 2, H * .44, W / 2, H / 2, H * .86);
    edge.addColorStop(0, 'rgba(6,12,6,0)');
    edge.addColorStop(1, 'rgba(5,10,5,.22)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // -------------------------------------------------------
  // Update loop
  // -------------------------------------------------------
  let hudAccumulator = 0;
  let previewKey = '';

  function updateWorld(dt) {
    if (G.phase === 'menu') {
      updateAmbient(dt);
      return;
    }
    if (G.phase === 'ended') {
      updateEffects(dt);
      return;
    }
    if (G.paused) {
      updateEffects(dt * .2);
      return;
    }
    G.hitFlash = Math.max(0, G.hitFlash - dt * 1.8);
    G.shake *= Math.pow(.001, dt);
    if (G.hintTimer > 0) {
      G.hintTimer -= dt;
      if (G.hintTimer <= 0) hideHint();
    }

    if (!G.waveActive) {
      G.countdown -= dt;
      if (G.countdown <= 0) {
        G.countdown = 0;
        startNextWave(false);
      }
    } else {
      G.spawnElapsed += dt;
      while (G.spawnIndex < G.spawnEvents.length && G.spawnEvents[G.spawnIndex].time <= G.spawnElapsed) {
        spawnEnemy(G.spawnEvents[G.spawnIndex].type);
        G.spawnIndex++;
      }
    }

    for (const key of ['meteor', 'reinforce']) {
      if (G.cooldowns[key] > 0) G.cooldowns[key] = Math.max(0, G.cooldowns[key] - dt);
    }

    for (const t of G.towers) if (!t.removed) t.update(dt);
    for (const f of G.fighters) f.update(dt);
    for (const e of G.enemies) e.update(dt);
    for (const p of G.projectiles) p.update(dt);
    for (const s of G.strikes) s.update(dt);
    updateAmbient(dt);
    updateEffects(dt);

    // Cleanup
    G.enemies = G.enemies.filter(e => !e.dead && !e.reached);
    if (G.boss && (G.boss.dead || G.boss.reached)) G.boss = null;
    G.fighters = G.fighters.filter(f => !f.removed);
    G.projectiles = G.projectiles.filter(p => !p.dead);
    G.strikes = G.strikes.filter(s => !s.dead);

    if (G.waveActive && G.spawnIndex >= G.spawnEvents.length && G.enemies.length === 0 && G.phase === 'playing') {
      completeWave();
    }

    hudAccumulator += dt;
    if (hudAccumulator >= .15) {
      hudAccumulator = 0;
      updateHUD();
      updateSpellUI();
      if (G.selectedTower) updatePanelAffordability();
    }
  }

  function updateEffects(dt) {
    for (const p of G.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.rot += p.spin * dt;
      p.life -= dt;
    }
    G.particles = G.particles.filter(p => p.life > 0);
    for (const t of G.texts) {
      t.y += t.vy * dt;
      t.vy *= Math.pow(.92, dt * 60);
      t.life -= dt;
    }
    G.texts = G.texts.filter(t => t.life > 0);
  }

  function updateAmbient(dt) {
    // leaves
    if (Math.random() < dt * 1.7) {
      ambient.leaves.push({
        x: 30 + Math.random() * (W - 60),
        y: 40 + Math.random() * 210,
        vx: 16 + Math.random() * 24,
        vy: 7 + Math.random() * 12,
        rot: Math.random() * TAU,
        spin: (Math.random() - .5) * 2,
        alpha: .25 + Math.random() * .35,
        color: Math.random() > .5 ? '#c7b35e' : '#8ba54d',
        life: 12
      });
    }
    for (const l of ambient.leaves) {
      l.x += (l.vx + Math.sin(G.visualTime * 1.4 + l.rot) * 8) * dt;
      l.y += l.vy * dt;
      l.rot += l.spin * dt;
      l.life -= dt;
    }
    ambient.leaves = ambient.leaves.filter(l => l.life > 0 && l.x < W + 20 && l.y < H + 20);
    if (ambient.leaves.length > 45) ambient.leaves.splice(0, ambient.leaves.length - 45);
  }

  function updatePanelAffordability() {
    const t = G.selectedTower;
    if (!t) return;
    if (t.level >= 3) return;
    DOM.upgradeBtn.disabled = G.gold < t.upgradeCost;
  }

  function tick(ts) {
    const rawDt = Math.min(.05, Math.max(0, (ts - lastFrame) / 1000));
    lastFrame = ts;
    G.visualTime += rawDt;
    if (G.phase === 'playing') {
      const speed = G.speed;
      // simulate in small fixed-ish slices for reliable collisions at 2x
      const simDt = rawDt * speed;
      const steps = Math.max(1, Math.ceil(simDt / .033));
      for (let i = 0; i < steps; i++) updateWorld(simDt / steps);
    } else {
      updateWorld(rawDt);
    }
    audio.update(rawDt);
    G.shake *= Math.pow(.001, rawDt);
    G.hitFlash = Math.max(0, G.hitFlash - rawDt * 1.8);
    render();
    requestAnimationFrame(tick);
  }

  // -------------------------------------------------------
  // Input
  // -------------------------------------------------------
  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / Math.max(1, r.width) * W,
      y: (e.clientY - r.top) / Math.max(1, r.height) * H
    };
  }

  function padAt(x, y) {
    for (const p of G.pads) {
      if (pointInCircle(x, y, p.x, p.y, 34)) return p;
    }
    return null;
  }

  function refreshCursor() {
    if (G.aimSpell) return;
    const pad = padAt(mouse.x, mouse.y);
    canvas.style.cursor = (pad && G.phase === 'playing' && !G.paused) ? 'pointer' : 'default';
  }

  canvas.addEventListener('pointermove', (e) => {
    const p = pointerPos(e);
    mouse.x = p.x; mouse.y = p.y;
    mouse.inside = p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H;
    refreshCursor();
  });
  canvas.addEventListener('pointerleave', () => {
    mouse.inside = false;
    canvas.style.cursor = 'default';
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const p = pointerPos(e);
    mouse.x = p.x; mouse.y = p.y;
    if (G.phase !== 'playing' || G.paused) return;
    if (G.aimSpell) {
      castSpellAt(clamp(p.x, 0, W), clamp(p.y, 0, H));
      refreshCursor();
      return;
    }
    const pad = padAt(p.x, p.y);
    if (pad) {
      if (pad.tower) selectTower(pad.tower);
      else openRadial(pad);
    } else {
      closeRadial();
      closeTowerPanel();
    }
  });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (G.aimSpell) cancelAim();
    else { closeRadial(); closeTowerPanel(); }
  });

  function togglePause(force) {
    if (G.phase !== 'playing') return;
    G.paused = force == null ? !G.paused : !!force;
    if (G.paused) cancelAim();
    DOM.pauseBanner.classList.toggle('is-hidden', !G.paused);
    DOM.pauseBtn.classList.toggle('is-paused', G.paused);
    audio.play('click');
  }
  function updatePauseUI() {
    DOM.pauseBanner.classList.toggle('is-hidden', !G.paused);
    DOM.pauseBtn.classList.toggle('is-paused', G.paused);
  }
  function toggleSpeed() {
    if (G.phase !== 'playing') return;
    G.speed = G.speed === 1 ? 2 : 1;
    DOM.speedText.textContent = G.speed + '×';
    DOM.speedBtn.classList.toggle('fast', G.speed === 2);
    audio.play('click');
  }
  function setSound(on) {
    audio.init();
    audio.setEnabled(on);
    DOM.soundBtn.classList.toggle('muted', !on);
    DOM.startSoundBtn.textContent = on ? '声音：开启' : '声音：关闭';
    if (on) audio.play('click');
  }
  function toggleSound() {
    setSound(!audio.enabled);
  }

  let helpPrevPaused = false;
  let helpWasPlaying = false;
  function openHelp() {
    audio.play('click');
    if (!DOM.helpScreen.classList.contains('is-hidden')) return;
    helpWasPlaying = G.phase === 'playing';
    helpPrevPaused = G.paused;
    if (helpWasPlaying) {
      G.paused = true;
      updatePauseUI();
    }
    DOM.helpScreen.classList.remove('is-hidden');
  }
  function closeHelp() {
    DOM.helpScreen.classList.add('is-hidden');
    if (helpWasPlaying && G.phase === 'playing') {
      G.paused = helpPrevPaused;
      updatePauseUI();
    }
    helpWasPlaying = false;
    audio.play('click');
  }

  // Build radial ------------------------------------------------
  for (const btn of DOM.radial.querySelectorAll('.radial-btn')) {
    const type = btn.dataset.type;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!G.selectedPad) return;
      buildTower(G.selectedPad, type);
    });
    btn.addEventListener('mouseenter', () => {
      const def = TOWER_TYPES[type];
      DOM.radialHub.innerHTML = `<span>${def.short}<small>${def.tag}</small></span>`;
    });
    btn.addEventListener('mouseleave', () => {
      DOM.radialHub.innerHTML = '<span>建造</span>';
    });
  }
  $('radialClose').addEventListener('click', (e) => {
    e.stopPropagation();
    closeRadial();
    audio.play('click');
  });

  // Top / bottom controls ---------------------------------------
  DOM.pauseBtn.addEventListener('click', () => togglePause());
  DOM.speedBtn.addEventListener('click', toggleSpeed);
  DOM.soundBtn.addEventListener('click', toggleSound);
  $('helpBtn').addEventListener('click', openHelp);
  $('fullBtn').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => toast('浏览器拒绝了全屏请求', 'danger'));
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
    audio.play('click');
  });
  DOM.callBtn.addEventListener('click', () => {
    if (G.waveActive || G.phase !== 'playing') return;
    startNextWave(true);
    audio.play('click');
  });
  DOM.meteorBtn.addEventListener('click', () => activateSpell('meteor'));
  DOM.reinforceBtn.addEventListener('click', () => activateSpell('reinforce'));

  // Tower panel ------------------------------------------------
  DOM.upgradeBtn.addEventListener('click', () => {
    if (G.selectedTower) upgradeTower(G.selectedTower);
  });
  DOM.sellBtn.addEventListener('click', () => {
    if (G.selectedTower) sellTower(G.selectedTower);
  });
  $('panelClose').addEventListener('click', () => {
    closeTowerPanel();
    audio.play('click');
  });

  // Start / help / end -----------------------------------------
  $('startBtn').addEventListener('click', startGame);
  $('startHelpBtn').addEventListener('click', openHelp);
  $('startSoundBtn').addEventListener('click', toggleSound);
  for (const btn of document.querySelectorAll('.difficulty-btn')) {
    btn.addEventListener('click', () => {
      setDifficulty(btn.dataset.diff);
      audio.play('click');
    });
  }
  $('helpClose').addEventListener('click', closeHelp);
  $('helpOk').addEventListener('click', closeHelp);
  DOM.helpScreen.addEventListener('click', (e) => {
    if (e.target === DOM.helpScreen) closeHelp();
  });

  // Keyboard ---------------------------------------------------
  window.addEventListener('keydown', (e) => {
    if (e.repeat && e.code === 'Space') return;
    const helpOpen = !DOM.helpScreen.classList.contains('is-hidden');
    if (e.key === 'Escape') {
      if (helpOpen) { closeHelp(); return; }
      if (G.aimSpell) { cancelAim(); return; }
      if (!DOM.radial.classList.contains('is-hidden')) { closeRadial(); return; }
      if (!DOM.towerPanel.classList.contains('is-hidden')) { closeTowerPanel(); return; }
      if (G.phase === 'playing' && G.paused) { togglePause(false); return; }
      return;
    }
    if (helpOpen) return;
    if (G.phase !== 'playing') return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePause();
    } else if (e.key === 'f' || e.key === 'F') {
      toggleSpeed();
    } else if (e.key === 'm' || e.key === 'M') {
      toggleSound();
    } else if (e.key === 'q' || e.key === 'Q') {
      if (!G.paused) activateSpell('meteor');
    } else if (e.key === 'e' || e.key === 'E') {
      if (!G.paused) activateSpell('reinforce');
    } else if (['1', '2', '3', '4'].includes(e.key)) {
      if (G.paused) return;
      const type = TOWER_ORDER[Number(e.key) - 1];
      if (!DOM.radial.classList.contains('is-hidden') && G.selectedPad) {
        buildTower(G.selectedPad, type);
      } else {
        toast('先点击一块空石台，再按 1–4 建造', 'danger');
      }
    }
  });

  window.addEventListener('blur', () => {
    if (G.phase === 'playing' && !G.paused && DOM.helpScreen.classList.contains('is-hidden')) {
      togglePause(true);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && G.phase === 'playing' && !G.paused) togglePause(true);
  });

  // -------------------------------------------------------
  // Boot
  // -------------------------------------------------------
  function demoSetup() {
    startGame();
    G.gold = 9999;
    const demoBuild = [
      [0, 'archer', 3], [1, 'barracks', 2], [2, 'mage', 2], [3, 'artillery', 3],
      [5, 'archer', 2], [7, 'mage', 1], [8, 'barracks', 1]
    ];
    for (const [padId, type, level] of demoBuild) {
      const pad = G.pads[padId];
      G.gold = 9999;
      buildTower(pad, type);
      for (let i = 1; i < level; i++) {
        G.gold = 9999;
        upgradeTower(pad.tower);
      }
    }
    closeTowerPanel();
    G.gold = 487;
    G.waveIndex = 7;
    G.countdown = 0;
    startNextWave(false);
    G.spawnIndex = 6;
    G.spawnElapsed = 8;
    const demoEnemies = [
      ['armored', 150, -0.4], ['armored', 340, 0.2], ['shaman', 550, -0.2],
      ['orc', 760, 0.4], ['wolf', 900, -0.3], ['troll', 1040, 0.1],
      ['gargoyle', 1210, -0.2], ['orc', 1390, 0.3]
    ];
    for (const [type, d, lane] of demoEnemies) {
      const e = new Enemy(type, 8);
      e.dist = d; e.lane = lane * 22; e.updatePosition();
      G.enemies.push(e);
    }
    G.gold = 487;
    G.waveIndex = 8;
    updateHUD(true);
  }

  function debugSimulate(seconds, step) {
    const dt = step || 1 / 30;
    const wasPaused = G.paused;
    G.paused = false;
    let elapsed = 0;
    while (elapsed < seconds && G.phase === 'playing') {
      updateWorld(dt);
      elapsed += dt;
    }
    G.paused = wasPaused;
    return { elapsed, ...window.__EVERGREEN__.stats() };
  }

  window.__EVERGREEN__ = {
    G, canvas, gamePath, PADS, TOWER_TYPES, ENEMY_TYPES, WAVES: CAMPAIGN_WAVES,
    startGame, startEndless, startNextWave, completeWave, endGame, buildTower, upgradeTower, sellTower,
    closeTowerPanel, openRadial, closeRadial, activateSpell, castSpellAt, cancelAim,
    openHelp, closeHelp, togglePause, toggleSpeed, setDifficulty,
    spawnEnemy, demoSetup, simulate: debugSimulate,
    getWaveDef,
    stats() { return { phase: G.phase, wave: G.waveIndex, gold: G.gold, lives: G.lives, enemies: G.enemies.length, towers: G.towers.length, waveActive: G.waveActive }; }
  };

  const params = new URLSearchParams(location.search);
  if (params.get('demo') === 'battle') {
    setTimeout(demoSetup, 160);
  }

  loadDifficulty();
  refreshBestLabel();
  setSound(true);
  requestAnimationFrame(() => {
    setTimeout(() => DOM.loading.classList.add('done'), 250);
    setTimeout(() => { DOM.loading.style.display = 'none'; }, 900);
  });
  requestAnimationFrame(tick);

})();

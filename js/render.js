'use strict';

/* ============================================================
 * TACTIC CORE · Canvas 像素渲染与特效
 * ============================================================ */

TC.render = (() => {
  const D = TC.DATA;
  const T = D.TILE;

  let canvas = null;
  let ctx = null;
  let last = 0;

  const FX = {
    beams: [],
    particles: [],
    texts: [],
    explosions: [],
    warnings: [],
    shake: 0
  };

  function init(c) {
    canvas = c;
    ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
  }

  function clear() {
    FX.beams.length = 0;
    FX.particles.length = 0;
    FX.texts.length = 0;
    FX.explosions.length = 0;
    FX.warnings.length = 0;
    FX.shake = 0;
  }

  /* ---------------- 对外特效接口 ---------------- */

  function damageText(unit, text, color, big) {
    FX.texts.push({
      x: unit.vx,
      y: unit.vy - 16,
      text: String(text),
      color: color || '#ffffff',
      life: 820,
      max: 820,
      big: !!big
    });
  }

  function particles(x, y, color, n) {
    const count = n || 8;
    for (let i = 0; i < count; i++) {
      FX.particles.push({
        x: x,
        y: y,
        vx: (Math.random() - 0.5) * 3.4,
        vy: -Math.random() * 2.6 - 0.2,
        size: Math.random() < 0.3 ? 2 : 1,
        color: color,
        life: 340 + Math.random() * 380,
        max: 720
      });
    }
  }

  function beam(x1, y1, x2, y2, color) {
    FX.beams.push({ x1, y1, x2, y2, color: color || '#ffffff', life: 150, max: 150 });
  }

  function explosion(x, y, color, scale) {
    FX.explosions.push({
      x, y,
      color: color || '#ffb347',
      maxR: 46 * (scale || 1),
      life: 380,
      max: 380
    });
  }

  function shake(m) {
    FX.shake = Math.min(13, FX.shake + (m || 2));
  }

  function warning(tx, ty) {
    FX.warnings.push({ x: tx, y: ty, life: 620, max: 620 });
  }

  /* ---------------- 主循环 ---------------- */

  function frame(t) {
    const dt = last ? Math.min(50, t - last) : 16;
    last = t;

    const s = TC.state;
    if (s.screen !== 'battle' || !s.map) return;

    updateUnits(dt);
    updateFX(dt);
    draw(t);
  }

  function updateUnits(dt) {
    const units = TC.state.units;
    const k = Math.min(1, 1 - Math.pow(0.001, dt / 1000));
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const tx = u.x * T + T / 2;
      const ty = u.y * T + T / 2;
      u.vx += (tx - u.vx) * k;
      u.vy += (ty - u.vy) * k;
      if (u.flash > 0) u.flash = Math.max(0, u.flash - dt / 38);
    }
  }

  function updateFX(dt) {
    const d = dt / 16.67;

    FX.beams = FX.beams.filter(b => { b.life -= dt; return b.life > 0; });

    for (let i = 0; i < FX.particles.length; i++) {
      const p = FX.particles[i];
      p.x += p.vx * d;
      p.y += p.vy * d;
      p.vy += 0.16 * d;
      p.vx *= 0.985;
      p.life -= dt;
    }
    FX.particles = FX.particles.filter(p => p.life > 0);

    for (let i = 0; i < FX.texts.length; i++) {
      FX.texts[i].y -= 0.42 * d;
      FX.texts[i].life -= dt;
    }
    FX.texts = FX.texts.filter(t => t.life > 0);

    for (let i = 0; i < FX.explosions.length; i++) FX.explosions[i].life -= dt;
    FX.explosions = FX.explosions.filter(e => e.life > 0);

    FX.warnings = FX.warnings.filter(w => { w.life -= dt; return w.life > 0; });

    FX.shake *= Math.pow(0.9, d);
    if (FX.shake < 0.12) FX.shake = 0;
  }

  /* ---------------- 绘制基础 ---------------- */

  function rect(x, y, w, h, color) {
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255;
    let g = (n >> 8) & 255;
    let b = n & 255;
    r = Math.max(0, Math.min(255, Math.round(r + amt)));
    g = Math.max(0, Math.min(255, Math.round(g + amt)));
    b = Math.max(0, Math.min(255, Math.round(b + amt)));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function hash2(x, y) {
    let h = (x * 374761393 + y * 668265263) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }

  function draw(now) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#070b11';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    if (FX.shake > 0) {
      ctx.translate((Math.random() - 0.5) * FX.shake, (Math.random() - 0.5) * FX.shake);
    }

    drawTiles();
    drawHover();
    drawOverlays(now);
    drawWarnings(now);
    drawUnits(now);
    drawFX(now);

    ctx.restore();
  }

  function drawTiles() {
    const m = TC.state.map;
    for (let y = 0; y < m.h; y++) {
      for (let x = 0; x < m.w; x++) {
        const tile = m.tiles[y][x];
        const px = x * T;
        const py = y * T;

        if (tile === 'wall') {
          rect(px, py, T, T, '#1a2232');
          rect(px, py, T, 4, '#2c3a53');
          rect(px, py + 4, T, 1, '#121927');
          const h = hash2(x, y);
          if (h % 3 === 0) rect(px + 4, py + 12, T - 8, 1, '#151d2b');
          if (h % 5 === 0) rect(px + 12, py + 20, T - 24, 1, '#151d2b');
          continue;
        }

        // 地板
        const alt = (x + y) % 2 === 0;
        rect(px, py, T, T, alt ? '#0f1724' : '#0d141e');

        const h = hash2(x, y);
        const dust = h % 7;
        if (dust < 2) rect(px + 5 + (h % 18), py + 7 + (h % 14), 1, 1, '#1b2638');
        if (dust === 3) rect(px + 20 - (h % 12), py + 22 - (h % 10), 2, 1, '#1a2435');

        // 网格
        ctx.strokeStyle = 'rgba(120,160,210,0.045)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);

        if (tile === 'crate') {
          rect(px + 4, py + 5, T - 8, T - 9, '#3a2d1d');
          rect(px + 4, py + 5, T - 8, 3, '#5d482c');
          rect(px + 5, py + 8, T - 10, T - 13, '#4a3a25');
          rect(px + 7, py + 10, T - 14, 2, '#6b5433');
          rect(px + 7, py + 10, 2, T - 16, '#6b5433');
          rect(px + T - 9, py + 10, 2, T - 16, '#33281a');
          rect(px + 7, py + T - 8, T - 14, 2, '#33281a');
          // 对角线
          ctx.strokeStyle = '#5a4529';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + 7, py + 11);
          ctx.lineTo(px + T - 7, py + T - 8);
          ctx.stroke();
        }
      }
    }
  }

  function drawHover() {
    const s = TC.state;
    const hx = s.hover.x;
    const hy = s.hover.y;
    if (!TC.map.inBounds(hx, hy)) return;
    ctx.strokeStyle = 'rgba(210,235,255,0.38)';
    ctx.lineWidth = 1;
    ctx.strokeRect(hx * T + 1.5, hy * T + 1.5, T - 3, T - 3);
  }

  function selectedUnit() {
    const s = TC.state;
    if (!s.selectedId) return null;
    return s.units.find(u => u.id === s.selectedId && u.alive) || null;
  }

  function drawOverlays(now) {
    const s = TC.state;
    const sel = selectedUnit();
    if (!sel || s.phase !== 'player' || s.ended) return;

    if (s.mode === 'skill' && s.activeSkill) {
      const sk = D.SKILLS[s.activeSkill];

      if (sk.type === 'ground' || sk.type === 'terrain') {
        for (let y = 0; y < D.MAP_H; y++) {
          for (let x = 0; x < D.MAP_W; x++) {
            if (TC.util.cheb(sel.x, sel.y, x, y) > sk.range) continue;
            if (!TC.map.hasLOS(sel.x, sel.y, x, y)) continue;
            rect(x * T, y * T, T, T, 'rgba(255,179,71,0.07)');
            ctx.strokeStyle = 'rgba(255,179,71,0.16)';
            ctx.strokeRect(x * T + 0.5, y * T + 0.5, T - 1, T - 1);
          }
        }

        const hx = s.hover.x;
        const hy = s.hover.y;
        if (TC.map.inBounds(hx, hy) &&
            TC.util.cheb(sel.x, sel.y, hx, hy) <= sk.range &&
            TC.map.hasLOS(sel.x, sel.y, hx, hy)) {
          for (let y = hy - sk.radius; y <= hy + sk.radius; y++) {
            for (let x = hx - sk.radius; x <= hx + sk.radius; x++) {
              if (!TC.map.inBounds(x, y)) continue;
              rect(x * T, y * T, T, T, 'rgba(255,93,108,0.18)');
              ctx.strokeStyle = 'rgba(255,93,108,0.4)';
              ctx.strokeRect(x * T + 0.5, y * T + 0.5, T - 1, T - 1);
            }
          }
        }
      } else if (sk.type === 'ally') {
        s.units.forEach(u => {
          if (!u.alive || u.side !== 'player') return;
          if (TC.util.cheb(sel.x, sel.y, u.x, u.y) > sk.range) return;
          const pulse = 0.6 + Math.sin(now / 180) * 0.25;
          rect(u.x * T, u.y * T, T, T, 'rgba(142,230,168,' + (0.12 * pulse) + ')');
          ctx.strokeStyle = 'rgba(142,230,168,' + (0.45 * pulse) + ')';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(u.x * T + 1.5, u.y * T + 1.5, T - 3, T - 3);
        });
      } else if (sk.type === 'blink') {
        for (let y = 0; y < D.MAP_H; y++) {
          for (let x = 0; x < D.MAP_W; x++) {
            if (TC.util.cheb(sel.x, sel.y, x, y) > sk.range) continue;
            if (TC.map.tiles[y][x] !== 'floor') continue;
            if (s.units.some(u => u.alive && u.x === x && u.y === y)) continue;
            rect(x * T, y * T, T, T, 'rgba(126,224,255,0.14)');
            ctx.strokeStyle = 'rgba(126,224,255,0.32)';
            ctx.strokeRect(x * T + 0.5, y * T + 0.5, T - 1, T - 1);
          }
        }
      } else if (sk.type === 'enemy') {
        s.units.forEach(u => {
          if (!u.alive || u.side !== 'enemy') return;
          if (TC.util.cheb(sel.x, sel.y, u.x, u.y) > sk.range) return;
          if (!TC.map.hasLOS(sel.x, sel.y, u.x, u.y)) return;
          drawBrackets(u, '#ffd166');
        });
      }

      drawSelRing(sel, now);
      return;
    }

    if (sel.ap > 0) {
      const reach = TC.map.reachable(sel);
      reach.forEach(node => {
        rect(node.x * T, node.y * T, T, T, 'rgba(90,169,255,0.13)');
        ctx.strokeStyle = 'rgba(90,169,255,0.26)';
        ctx.strokeRect(node.x * T + 0.5, node.y * T + 0.5, T - 1, T - 1);
      });
    }

    s.units.forEach(u => {
      if (!u.alive || u.side !== 'enemy') return;
      if (sel.ap > 0 && TC.combat.canAttack(sel, u)) {
        drawBrackets(u, '#ff5d6c');
      }
    });
  }

  function drawBrackets(u, color) {
    const px = u.x * T;
    const py = u.y * T;
    const L = 7;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(px + 1, py + 1 + L); ctx.lineTo(px + 1, py + 1); ctx.lineTo(px + 1 + L, py + 1);
    ctx.moveTo(px + T - 1 - L, py + 1); ctx.lineTo(px + T - 1, py + 1); ctx.lineTo(px + T - 1, py + 1 + L);
    ctx.moveTo(px + 1, py + T - 1 - L); ctx.lineTo(px + 1, py + T - 1); ctx.lineTo(px + 1 + L, py + T - 1);
    ctx.moveTo(px + T - 1 - L, py + T - 1); ctx.lineTo(px + T - 1, py + T - 1); ctx.lineTo(px + T - 1, py + T - 1 - L);
    ctx.stroke();
  }

  function drawSelRing(u, now) {
    ctx.save();
    ctx.strokeStyle = 'rgba(143,211,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 4]);
    ctx.lineDashOffset = -(now / 45) % 7;
    ctx.beginPath();
    ctx.arc(u.vx, u.vy + 2, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawWarnings(now) {
    FX.warnings.forEach(w => {
      const t = 1 - w.life / w.max;
      const alpha = 0.22 + 0.3 * Math.abs(Math.sin(t * Math.PI * 5));
      ctx.globalAlpha = alpha;
      rect((w.x - 1) * T, (w.y - 1) * T, T * 3, T * 3, '#ff5d6c');
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,93,108,0.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect((w.x - 1) * T + 1, (w.y - 1) * T + 1, T * 3 - 2, T * 3 - 2);
    });
  }

  /* ---------------- 单位 ---------------- */

  function drawUnits(now) {
    const s = TC.state;
    const selId = s.selectedId;

    s.units.forEach(u => {
      if (!u.alive) return;
      drawUnit(u, now, u.id === selId);
    });
  }

  function drawUnit(u, now, selected) {
    const sc = u.boss ? 1.35 : 1;
    const cx = Math.round(u.vx);
    const cy = Math.round(u.vy);
    const body = u.color;
    const dark = shade(body, -70);
    const light = shade(body, 42);
    if (u.hidden) ctx.globalAlpha = 0.42;

    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 10 * sc, 9 * sc, 3.2 * sc, 0, 0, Math.PI * 2);
    ctx.fill();

    // 腿
    rect(cx - 6 * sc, cy + 3 * sc, 4 * sc, 6 * sc, dark);
    rect(cx + 2 * sc, cy + 3 * sc, 4 * sc, 6 * sc, dark);

    // 躯干
    rect(cx - 7 * sc, cy - 6 * sc, 14 * sc, 10 * sc, body);
    rect(cx - 7 * sc, cy - 6 * sc, 14 * sc, 2 * sc, light);
    rect(cx - 7 * sc, cy + 2 * sc, 14 * sc, 2 * sc, shade(body, -95));

    // 头盔 / 头
    rect(cx - 5 * sc, cy - 15 * sc, 10 * sc, 9 * sc, light);
    rect(cx - 5 * sc, cy - 15 * sc, 10 * sc, 2 * sc, shade(body, 66));
    rect(cx - 4 * sc, cy - 12 * sc, 8 * sc, 2 * sc, u.side === 'player' ? '#d8fbff' : '#ffdede');

    // 武器
    const dir = u.side === 'player' ? 1 : -1;
    const gunLen = (u.cls === 'infantry' || u.cls === 'scout') ? 4
      : ((u.cls === 'marksman' || u.cls === 'sniper') ? 12 : 9);
    rect(cx + dir * 3 * sc, cy - 2 * sc, dir * gunLen * sc, 2 * sc, '#cddaea');
    rect(cx + dir * 3 * sc, cy - 1 * sc, dir * 4 * sc, 2 * sc, '#7e8ea7');

    // 职业细节
    if (u.cls === 'infantry' || u.cls === 'assault') {
      rect(cx - 9 * sc, cy - 6 * sc, 3 * sc, 6 * sc, shade(body, -30));
      rect(cx + 6 * sc, cy - 6 * sc, 3 * sc, 6 * sc, shade(body, -30));
    } else if (u.cls === 'medic') {
      rect(cx - 1 * sc, cy - 4 * sc, 2 * sc, 6 * sc, '#effff4');
      rect(cx - 3 * sc, cy - 2 * sc, 6 * sc, 2 * sc, '#effff4');
    } else if (u.cls === 'sniper' || u.cls === 'marksman') {
      rect(cx - 6 * sc, cy - 17 * sc, 12 * sc, 3 * sc, shade(body, -50));
      rect(cx - 2 * sc, cy - 18 * sc, 4 * sc, 2 * sc, shade(body, -20));
    } else if (u.cls === 'shotgun') {
      rect(cx + dir * 3 * sc, cy - 3 * sc, dir * 7 * sc, 4 * sc, '#b9c6d8');
    } else if (u.cls === 'scout') {
      rect(cx - 5 * sc, cy - 14 * sc, 10 * sc, 2 * sc, '#d8fbff');
    } else if (u.cls === 'lancer') {
      rect(cx + dir * 4 * sc, cy - 5 * sc, dir * 12 * sc, 1.5 * sc, '#e8d7ff');
    } else if (u.cls === 'mage') {
      rect(cx + dir * 5 * sc, cy - 12 * sc, 2 * sc, 14 * sc, '#d9c2ff');
      rect(cx + dir * 3 * sc, cy - 14 * sc, 6 * sc, 3 * sc, '#b48cff');
    } else if (u.cls === 'demo') {
      rect(cx - 10 * sc, cy - 7 * sc, 4 * sc, 7 * sc, shade(body, -45));
    }

    if (u.cls === 'runner') {
      rect(cx - 5 * sc, cy - 6 * sc, 2 * sc, 8 * sc, shade(body, -40));
      rect(cx + 3 * sc, cy - 6 * sc, 2 * sc, 8 * sc, shade(body, -40));
    }

    if (u.cls === 'brute') {
      rect(cx - 9 * sc, cy - 7 * sc, 18 * sc, 4 * sc, shade(body, -35));
      rect(cx - 8 * sc, cy - 18 * sc, 3 * sc, 3 * sc, '#f0d0d0');
      rect(cx + 5 * sc, cy - 18 * sc, 3 * sc, 3 * sc, '#f0d0d0');
    }

    if (u.boss) {
      rect(cx - 7, cy - 20, 14, 3, '#ffd43b');
      rect(cx - 7, cy - 23, 2, 3, '#ffd43b');
      rect(cx - 1, cy - 24, 2, 4, '#ffd43b');
      rect(cx + 5, cy - 23, 2, 3, '#ffd43b');
      rect(cx - 10 * sc, cy - 7 * sc, 4 * sc, 8 * sc, '#a8861f');
      rect(cx + 6 * sc, cy - 7 * sc, 4 * sc, 8 * sc, '#a8861f');
      ctx.strokeStyle = 'rgba(255,212,59,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 掩体标记
    if (TC.map.covered(u.x, u.y)) {
      rect(cx + 9, cy - 16, 6, 6, '#2e5a4a');
      rect(cx + 10, cy - 17, 4, 1, '#8ee6a8');
      rect(cx + 10, cy - 16, 1, 3, '#8ee6a8');
    }

    // 命中闪白
    if (u.flash > 0) {
      ctx.globalAlpha = Math.min(0.72, u.flash / 10);
      rect(cx - 8 * sc, cy - 16 * sc, 16 * sc, 25 * sc, '#ffffff');
      ctx.globalAlpha = 1;
    }

    // 血条
    const bw = u.boss ? 32 : 22;
    const bx = cx - bw / 2;
    const by = cy - (u.boss ? 30 : 22);
    rect(bx - 1, by - 1, bw + 2, 5, '#04070c');
    const ratio = Math.max(0, u.hp / u.maxHp);
    const hpColor = ratio > 0.6 ? '#6ee7a8' : (ratio > 0.3 ? '#ffcc66' : '#ff5d6c');
    rect(bx, by, bw * ratio, 3, hpColor);

    // 护盾
    if (u.shield > 0) {
      const sr = Math.min(1, u.shield / 60);
      rect(bx, by - 4, bw * sr, 2, '#7ee0ff');
    }

    // 状态标记
    if (u.markTurns > 0) rect(cx - 9, by - 8, 4, 4, '#ffd166');
    if (u.stimTurns > 0) rect(cx + 5, by - 8, 4, 4, '#b8e986');

    // AP
    if (u.side === 'player') {
      for (let i = 0; i < u.maxAp; i++) {
        rect(cx - 6 + i * 7, cy + 12, 5, 3, i < u.ap ? '#ffcc66' : '#2b3648');
      }
    }

    if (u.hidden) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#9fb0c9';
      ctx.font = '7px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('潜行', cx, by - 12);
    }
    ctx.globalAlpha = 1;

    if (selected) drawSelRing(u, now);
  }

  /* ---------------- 特效 ---------------- */

  function drawFX(now) {
    // 光束
    FX.beams.forEach(b => {
      const a = Math.max(0, b.life / b.max);
      ctx.globalAlpha = a * 0.28;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.globalAlpha = a;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      rect(b.x2 - 2, b.y2 - 2, 4, 4, b.color);
    });

    // 爆炸
    FX.explosions.forEach(e => {
      const p = 1 - e.life / e.max;
      const r = Math.max(2, e.maxR * p);
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = Math.max(0, 0.22 * (1 - p));
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    });

    // 粒子
    FX.particles.forEach(p => {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 360));
      rect(p.x, p.y, p.size, p.size, p.color);
      ctx.globalAlpha = 1;
    });

    // 飘字
    FX.texts.forEach(t => {
      const a = Math.max(0, Math.min(1, t.life / 420));
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = (t.big ? 'bold 10px ' : '8px ') + 'monospace';
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(t.text, Math.round(t.x), Math.round(t.y));
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, Math.round(t.x), Math.round(t.y));
      ctx.globalAlpha = 1;
    });
  }

  return {
    init,
    clear,
    frame,
    damageText,
    particles,
    beam,
    explosion,
    shake,
    warning
  };
})();


/* ============================================================
 * 合并自 audio.js
 * ============================================================ */

'use strict';

/* ============================================================
 * TACTIC CORE · WebAudio 合成音效（无外部资源）
 * ============================================================ */

TC.audio = (() => {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (muted) return null;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) {
      return null;
    }
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    const ac = ensure();
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, slideTo), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.05), t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  function noise(dur, vol, cutoff, delay) {
    const ac = ensure();
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff || 1400;
    const gain = ac.createGain();
    gain.gain.value = vol || 0.06;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start(t0);
  }

  function setMuted(v) {
    muted = !!v;
    TC.state.muted = muted;
    if (!muted) ensure();
  }

  return {
    resume() { ensure(); },
    setMuted,
    isMuted() { return muted; },
    toggle() { setMuted(!muted); return muted; },

    click() { tone(920, 0.045, 'square', 0.022, 680); },
    shoot(melee) {
      if (melee) {
        noise(0.09, 0.05, 900);
        tone(110, 0.09, 'sawtooth', 0.04, 60);
      } else {
        tone(720, 0.055, 'square', 0.032, 240);
        noise(0.05, 0.025, 2400);
      }
    },
    hit() {
      noise(0.12, 0.07, 900);
      tone(150, 0.1, 'sawtooth', 0.045, 60);
    },
    crit() {
      tone(980, 0.09, 'square', 0.05, 1480);
      noise(0.18, 0.08, 1800);
      tone(240, 0.16, 'sawtooth', 0.04, 90, 0.03);
    },
    miss() { tone(230, 0.085, 'triangle', 0.03, 140); },
    heal() {
      tone(520, 0.18, 'sine', 0.05, 880);
      tone(780, 0.2, 'sine', 0.034, 1060, 0.06);
    },
    boom() {
      noise(0.36, 0.13, 700);
      tone(72, 0.32, 'sawtooth', 0.08, 28);
    },
    warn() { tone(440, 0.12, 'square', 0.035, 440); tone(440, 0.12, 'square', 0.035, 440, 0.18); },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.045, f, i * 0.11));
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.22, 'triangle', 0.05, f, i * 0.15));
    }
  };
})();


/* ============================================================
 * 合并自 pvp-render.js
 * ============================================================ */

'use strict';

/* ============================================================
 * TACTIC CORE v1.2 · PvP 渲染
 * 2× 缩放 + 以当前单位为中心的圆形视野
 * 视野半径由职业决定：狙击 6 / 侦察 5 / 突击等 3 / 重装 2.5
 * ============================================================ */

TC.pvpRender = (() => {
  const T = TC.DATA.TILE;
  const ZOOM = 2;
  const CX = 240;
  const CY = 176;
  const RADIUS = 2.5 * T * ZOOM;   // 屏幕上的视野圆半径（固定 160px）
  const VISION_DEFAULT = 3;
  const ZOOM_MIN = 0.8;
  const ZOOM_MAX = 2.2;

  let canvas = null;
  let ctx = null;
  let last = 0;
  let matchId = null;
  let myId = null;
  let cam = null;
  let focusId = null;
  let hover = { x: -1, y: -1 };
  let skillMode = null;
  let visuals = new Map();

  const FX = {
    particles: [],
    texts: [],
    explosions: [],
    shake: 0
  };

  function init(c) {
    canvas = c;
    ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
  }

  function reset() {
    matchId = null;
    myId = null;
    cam = null;
    focusId = null;
    hover = { x: -1, y: -1 };
    skillMode = null;
    visuals.clear();
    FX.particles.length = 0;
    FX.texts.length = 0;
    FX.explosions.length = 0;
    FX.shake = 0;
  }

  function setHover(x, y) {
    hover = { x: x, y: y };
  }

  function setSkill(id) {
    skillMode = id || null;
  }

  function getCamera() {
    return {
      x: cam ? cam.x : 0,
      y: cam ? cam.y : 0,
      zoom: cam && cam.z ? cam.z : ZOOM,
      cx: CX,
      cy: CY,
      radius: RADIUS,
      width: canvas ? canvas.width : 480,
      height: canvas ? canvas.height : 352
    };
  }

  /* ---------------- 特效 ---------------- */

  function particles(x, y, color, n) {
    for (let i = 0; i < (n || 8); i++) {
      FX.particles.push({
        x: x,
        y: y,
        vx: (Math.random() - 0.5) * 3,
        vy: -Math.random() * 2.4 - 0.2,
        size: Math.random() < 0.3 ? 2 : 1,
        color: color,
        life: 320 + Math.random() * 360
      });
    }
  }

  function damageText(v, text, color, big) {
    FX.texts.push({
      x: v.vx,
      y: v.vy - 16,
      text: String(text),
      color: color || '#ffffff',
      life: 820,
      big: !!big
    });
  }

  function explosion(x, y, color, scale) {
    FX.explosions.push({
      x: x,
      y: y,
      color: color || '#ffb347',
      maxR: 34 * (scale || 1),
      life: 360,
      max: 360
    });
  }

  function shake(m) {
    FX.shake = Math.min(12, FX.shake + (m || 2));
  }

  /* ---------------- 同步快照 ---------------- */

  function sync(st, dt) {
    if (matchId !== st.matchId) {
      reset();
      matchId = st.matchId;
    }

    const me = (TC.pvpUI && TC.pvpUI.activeUnit && TC.pvpUI.activeUnit())
      || st.units.find(u => u.pid === TC.net.pid) || null;
    myId = me ? me.id : null;

    const seen = new Set();

    st.units.forEach(u => {
      seen.add(u.id);
      const tx = u.x * T + T / 2;
      const ty = u.y * T + T / 2;
      let v = visuals.get(u.id);

      if (!v) {
        v = { vx: tx, vy: ty, hp: u.hp, alive: u.alive, flash: 0 };
        visuals.set(u.id, v);
        if (u.id === myId && !cam) cam = { x: tx, y: ty, z: ZOOM };
      }

      if (u.hp < v.hp) {
        const dmg = v.hp - u.hp;
        damageText(v, '-' + dmg, u.id === myId ? '#ff5d6c' : '#ffffff', dmg >= 20);
        particles(v.vx, v.vy, '#ff7b7b', dmg >= 20 ? 12 : 7);
        v.flash = 10;
        shake(dmg >= 20 ? 4 : 1.5);
      }

      if (!u.alive && v.alive) {
        particles(v.vx, v.vy, '#9aa7bd', 20);
        explosion(v.vx, v.vy, '#ff7b7b', 0.8);
        shake(3);
      }

      v.hp = u.hp;
      v.alive = u.alive;
    });

    visuals.forEach((v, id) => {
      if (!seen.has(id)) visuals.delete(id);
    });

    const k = Math.min(1, dt / 90);
    visuals.forEach((v, id) => {
      const u = st.units.find(x => x.id === id);
      if (!u) return;
      const tx = u.x * T + T / 2;
      const ty = u.y * T + T / 2;
      v.vx += (tx - v.vx) * k;
      v.vy += (ty - v.vy) * k;
      if (v.flash > 0) v.flash = Math.max(0, v.flash - dt / 38);
    });

    const meVis = me ? visuals.get(me.id) : null;
    if (meVis) {
      if (!cam) cam = { x: meVis.vx, y: meVis.vy, z: ZOOM };

      // 视野半径越远，镜头拉得越开，保证圆形视野完整显示
      const vis = me.vision > 0 ? me.vision : VISION_DEFAULT;
      const targetZ = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, RADIUS / (vis * T)));
      if (!cam.z) cam.z = ZOOM;

      if (focusId !== me.id) {
        // 切换控制单位：镜头立刻对准，避免拖拽期间点击错位
        focusId = me.id;
        cam.x = meVis.vx;
        cam.y = meVis.vy;
        cam.z = targetZ;
      } else {
        const ck = Math.min(1, dt / 70);
        cam.x += (meVis.vx - cam.x) * ck;
        cam.y += (meVis.vy - cam.y) * ck;
        cam.z += (targetZ - cam.z) * Math.min(1, dt / 200);
      }
    }

    updateFX(dt);
  }

  function updateFX(dt) {
    const d = dt / 16.67;

    FX.particles.forEach(p => {
      p.x += p.vx * d;
      p.y += p.vy * d;
      p.vy += 0.16 * d;
      p.vx *= 0.985;
      p.life -= dt;
    });
    FX.particles = FX.particles.filter(p => p.life > 0);

    FX.texts.forEach(t => {
      t.y -= 0.42 * d;
      t.life -= dt;
    });
    FX.texts = FX.texts.filter(t => t.life > 0);

    FX.explosions.forEach(e => { e.life -= dt; });
    FX.explosions = FX.explosions.filter(e => e.life > 0);

    FX.shake *= Math.pow(0.9, d);
    if (FX.shake < 0.12) FX.shake = 0;
  }

  /* ---------------- 主循环 ---------------- */

  function frame(t) {
    if (!ctx) return;
    const st = TC.pvp.state;
    if (!st || TC.state.screen !== 'pvp-battle') return;

    const dt = last ? Math.min(50, t - last) : 16;
    last = t;

    sync(st, dt);
    draw(st);
  }

  /* ---------------- 绘制 ---------------- */

  function rect(x, y, w, h, color) {
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255;
    let g = (n >> 8) & 255;
    let b = n & 255;
    r = Math.max(0, Math.min(255, Math.round(r + amt)));
    g = Math.max(0, Math.min(255, Math.round(g + amt)));
    b = Math.max(0, Math.min(255, Math.round(b + amt)));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function hash2(x, y) {
    let h = (x * 374761393 + y * 668265263) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }

  function draw(st) {
    if (!cam) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#04070c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 视野外保持纯黑
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, RADIUS, 0, Math.PI * 2);
    ctx.clip();

    const sx = FX.shake > 0 ? (Math.random() - 0.5) * FX.shake : 0;
    const sy = FX.shake > 0 ? (Math.random() - 0.5) * FX.shake : 0;

    // 圆形视野底光
    const glow = ctx.createRadialGradient(CX, CY, 20, CX, CY, RADIUS);
    glow.addColorStop(0, '#0c1826');
    glow.addColorStop(0.7, '#080e17');
    glow.addColorStop(1, '#05080d');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(CX, CY, RADIUS, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(CX + sx, CY + sy);
    const zoom = cam.z || ZOOM;
    ctx.scale(zoom, zoom);
    ctx.translate(-cam.x, -cam.y);

    drawTiles(st);
    drawOverlays(st);
    drawUnits(st);
    drawFX();

    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // 边缘渐暗
    const vig = ctx.createRadialGradient(CX, CY, RADIUS * 0.58, CX, CY, RADIUS);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.82, 'rgba(0,0,0,0.30)');
    vig.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = vig;
    ctx.beginPath();
    ctx.arc(CX, CY, RADIUS, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    drawRing();
  }

  function drawTiles(st) {
    const half = RADIUS / (cam.z || ZOOM);
    const x0 = Math.max(0, Math.floor((cam.x - half) / T) - 1);
    const x1 = Math.min(st.map.w - 1, Math.ceil((cam.x + half) / T) + 1);
    const y0 = Math.max(0, Math.floor((cam.y - half) / T) - 1);
    const y1 = Math.min(st.map.h - 1, Math.ceil((cam.y + half) / T) + 1);

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const tile = st.map.tiles[y][x];
        const px = x * T;
        const py = y * T;

        if (tile === 'wall') {
          rect(px, py, T, T, '#1a2232');
          rect(px, py, T, 4, '#2c3a53');
          rect(px, py + 4, T, 1, '#121927');
          const h = hash2(x, y);
          if (h % 3 === 0) rect(px + 4, py + 12, T - 8, 1, '#151d2b');
          continue;
        }

        const alt = (x + y) % 2 === 0;
        rect(px, py, T, T, alt ? '#0f1724' : '#0d141e');

        const h = hash2(x, y);
        if (h % 7 < 2) rect(px + 5 + (h % 18), py + 7 + (h % 14), 1, 1, '#1b2638');

        ctx.strokeStyle = 'rgba(120,160,210,0.045)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);

        if (tile === 'crate') {
          rect(px + 4, py + 5, T - 8, T - 9, '#3a2d1d');
          rect(px + 4, py + 5, T - 8, 3, '#5d482c');
          rect(px + 5, py + 8, T - 10, T - 13, '#4a3a25');
          rect(px + 7, py + 10, T - 14, 2, '#6b5433');
          rect(px + 7, py + 10, 2, T - 16, '#6b5433');
          rect(px + T - 9, py + 10, 2, T - 16, '#33281a');
          ctx.strokeStyle = '#5a4529';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + 7, py + 11);
          ctx.lineTo(px + T - 7, py + T - 8);
          ctx.stroke();
        }
      }
    }
  }

  function myUnit(st) {
    if (!myId) return null;
    return st.units.find(u => u.id === myId) || null;
  }

  function drawOverlays(st) {
    const me = myUnit(st);
    const myTurn = me && me.alive && st.phase === 'battle' && me.team === st.turnTeam;

    if (myTurn && me.ap > 0 && !skillMode) {
      const reach = TC.pvp.reachable(st, me);
      reach.forEach(node => {
        rect(node.x * T, node.y * T, T, T, 'rgba(90,169,255,0.13)');
        ctx.strokeStyle = 'rgba(90,169,255,0.26)';
        ctx.strokeRect(node.x * T + 0.5, node.y * T + 0.5, T - 1, T - 1);
      });

      st.units.forEach(u => {
        if (!u.alive || u.team === me.team) return;
        if (TC.pvp.canAttack(st, me, u)) drawBrackets(u, '#ff5d6c');
      });
    }

    if (myTurn && skillMode) {
      const sk = TC.pvp.skillOf(me);
      if (!sk) return;

      if (sk.type === 'ground' || sk.type === 'terrain') {
        for (let y = 0; y < st.map.h; y++) {
          for (let x = 0; x < st.map.w; x++) {
            if (TC.util.cheb(me.x, me.y, x, y) > sk.range) continue;
            if (!TC.pvp.hasLOS(st, me.x, me.y, x, y)) continue;
            rect(x * T, y * T, T, T, 'rgba(255,179,71,0.07)');
            ctx.strokeStyle = 'rgba(255,179,71,0.16)';
            ctx.strokeRect(x * T + 0.5, y * T + 0.5, T - 1, T - 1);
          }
        }

        if (inView(st, hover.x, hover.y) &&
            TC.util.cheb(me.x, me.y, hover.x, hover.y) <= sk.range) {
          for (let y = hover.y - sk.radius; y <= hover.y + sk.radius; y++) {
            for (let x = hover.x - sk.radius; x <= hover.x + sk.radius; x++) {
              if (x < 0 || y < 0 || x >= st.map.w || y >= st.map.h) continue;
              rect(x * T, y * T, T, T, 'rgba(255,93,108,0.20)');
              ctx.strokeStyle = 'rgba(255,93,108,0.45)';
              ctx.strokeRect(x * T + 0.5, y * T + 0.5, T - 1, T - 1);
            }
          }
        }
      } else if (sk.type === 'ally') {
        st.units.forEach(u => {
          if (!u.alive || u.team !== me.team) return;
          if (TC.util.cheb(me.x, me.y, u.x, u.y) > sk.range) return;
          rect(u.x * T, u.y * T, T, T, 'rgba(142,230,168,0.16)');
          ctx.strokeStyle = 'rgba(142,230,168,0.5)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(u.x * T + 1.5, u.y * T + 1.5, T - 3, T - 3);
        });
      } else if (sk.type === 'blink') {
        for (let y = 0; y < st.map.h; y++) {
          for (let x = 0; x < st.map.w; x++) {
            if (TC.util.cheb(me.x, me.y, x, y) > sk.range) continue;
            if (st.map.tiles[y][x] !== 'floor') continue;
            if (st.units.some(u => u.alive && u.x === x && u.y === y)) continue;
            rect(x * T, y * T, T, T, 'rgba(126,224,255,0.13)');
            ctx.strokeStyle = 'rgba(126,224,255,0.3)';
            ctx.strokeRect(x * T + 0.5, y * T + 0.5, T - 1, T - 1);
          }
        }
      } else if (sk.type === 'enemy') {
        st.units.forEach(u => {
          if (!u.alive || u.team === me.team) return;
          if (TC.util.cheb(me.x, me.y, u.x, u.y) > sk.range) return;
          if (!TC.pvp.hasLOS(st, me.x, me.y, u.x, u.y)) return;
          drawBrackets(u, '#ffd166');
        });
      }
    }

    if (inView(st, hover.x, hover.y)) {
      ctx.strokeStyle = 'rgba(210,235,255,0.32)';
      ctx.lineWidth = 1;
      ctx.strokeRect(hover.x * T + 1.5, hover.y * T + 1.5, T - 3, T - 3);
    }

    if (me && me.alive) drawSelRing(me);
  }

  function inView(st, x, y) {
    return x >= 0 && y >= 0 && x < st.map.w && y < st.map.h;
  }

  function drawBrackets(u, color) {
    const px = u.x * T;
    const py = u.y * T;
    const L = 7;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 1, py + 1 + L); ctx.lineTo(px + 1, py + 1); ctx.lineTo(px + 1 + L, py + 1);
    ctx.moveTo(px + T - 1 - L, py + 1); ctx.lineTo(px + T - 1, py + 1); ctx.lineTo(px + T - 1, py + 1 + L);
    ctx.moveTo(px + 1, py + T - 1 - L); ctx.lineTo(px + 1, py + T - 1); ctx.lineTo(px + 1 + L, py + T - 1);
    ctx.moveTo(px + T - 1 - L, py + T - 1); ctx.lineTo(px + T - 1, py + T - 1); ctx.lineTo(px + T - 1, py + T - 1 - L);
    ctx.stroke();
  }

  function drawSelRing(u) {
    const v = visuals.get(u.id);
    if (!v) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(143,211,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 4]);
    ctx.lineDashOffset = -(performance.now() / 45) % 7;
    ctx.beginPath();
    ctx.arc(v.vx, v.vy + 2, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /* ---------------- 单位 ---------------- */

  function drawUnits(st) {
    const me = myUnit(st);
    st.units.forEach(u => {
      const v = visuals.get(u.id);
      if (!v) return;
      if (u.hidden && u.pid !== TC.net.pid) return; // 敌方潜行单位不可见

      const isMe = u.id === myId;
      const z = cam.z || ZOOM;
      const dx = (v.vx - cam.x) * z;
      const dy = (v.vy - cam.y) * z;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (!isMe && dist > RADIUS - 16) return;

      if (!u.alive) {
        drawWreck(v, u);
        return;
      }

      drawUnit(u, v, isMe, me);
    });
  }

  function drawWreck(v, u) {
    ctx.globalAlpha = 0.55;
    rect(v.vx - 6, v.vy - 2, 12, 4, '#2a3446');
    rect(v.vx - 2, v.vy - 8, 4, 14, '#2a3446');
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,93,108,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(v.vx, v.vy, 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawUnit(u, v, isMe, me) {
    const cx = Math.round(v.vx);
    const cy = Math.round(v.vy);
    const body = u.color;
    const dark = shade(body, -70);
    const light = shade(body, 42);
    if (u.hidden) ctx.globalAlpha = 0.42;
    const teamColor = TC.pvp.teamColor(u.team);

    // 队伍色光环
    ctx.strokeStyle = teamColor;
    ctx.globalAlpha = isMe ? 0.95 : 0.7;
    ctx.lineWidth = isMe ? 2 : 1.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 10, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = u.hidden ? 0.42 : 1;

    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 10, 9, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // 腿
    rect(cx - 6, cy + 3, 4, 6, dark);
    rect(cx + 2, cy + 3, 4, 6, dark);

    // 躯干
    rect(cx - 7, cy - 6, 14, 10, body);
    rect(cx - 7, cy - 6, 14, 2, light);
    rect(cx - 7, cy + 2, 14, 2, shade(body, -95));

    // 头盔
    rect(cx - 5, cy - 15, 10, 9, light);
    rect(cx - 5, cy - 15, 10, 2, shade(body, 66));
    rect(cx - 4, cy - 12, 8, 2, u.team === 0 ? '#d8fbff' : '#ffdede');

    // 武器
    const dir = u.team === 0 ? 1 : -1;
    const gunLen = (u.cls === 'infantry' || u.cls === 'scout') ? 4
      : ((u.cls === 'marksman' || u.cls === 'sniper') ? 12 : 9);
    rect(cx + dir * 3, cy - 2, dir * gunLen, 2, '#cddaea');
    rect(cx + dir * 3, cy - 1, dir * 4, 2, '#7e8ea7');

    if (u.cls === 'infantry' || u.cls === 'assault') {
      rect(cx - 9, cy - 6, 3, 6, shade(body, -30));
      rect(cx + 6, cy - 6, 3, 6, shade(body, -30));
    } else if (u.cls === 'medic') {
      rect(cx - 1, cy - 4, 2, 6, '#effff4');
      rect(cx - 3, cy - 2, 6, 2, '#effff4');
    } else if (u.cls === 'sniper' || u.cls === 'marksman') {
      rect(cx - 6, cy - 17, 12, 3, shade(body, -50));
      rect(cx - 2, cy - 18, 4, 2, shade(body, -20));
    } else if (u.cls === 'shotgun') {
      rect(cx + dir * 3, cy - 3, dir * 7, 4, '#b9c6d8');
    } else if (u.cls === 'scout') {
      rect(cx - 5, cy - 14, 10, 2, '#d8fbff');
    } else if (u.cls === 'lancer') {
      rect(cx + dir * 4, cy - 5, dir * 12, 1.5, '#e8d7ff');
    } else if (u.cls === 'mage') {
      rect(cx + dir * 5, cy - 12, 2, 14, '#d9c2ff');
      rect(cx + dir * 3, cy - 14, 6, 3, '#b48cff');
    } else if (u.cls === 'demo') {
      rect(cx - 10, cy - 7, 4, 7, shade(body, -45));
    }

    // 命闪
    if (v.flash > 0) {
      ctx.globalAlpha = Math.min(0.72, v.flash / 10);
      rect(cx - 8, cy - 16, 16, 25, '#ffffff');
      ctx.globalAlpha = 1;
    }

    // 血条
    const bw = 22;
    const bx = cx - bw / 2;
    const by = cy - 24;
    rect(bx - 1, by - 1, bw + 2, 5, '#04070c');
    const ratio = Math.max(0, u.hp / u.maxHp);
    const hpColor = ratio > 0.6 ? '#6ee7a8' : (ratio > 0.3 ? '#ffcc66' : '#ff5d6c');
    rect(bx, by, bw * ratio, 3, hpColor);

    if (u.shield > 0) {
      const sr = Math.min(1, u.shield / 60);
      rect(bx, by - 4, bw * sr, 2, '#7ee0ff');
    }
    if (u.markTurns > 0) rect(cx - 9, by - 8, 4, 4, '#ffd166');
    if (u.stimTurns > 0) rect(cx + 5, by - 8, 4, 4, '#b8e986');

    // 名字
    ctx.font = '7px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    const label = (isMe ? '你 · ' : '') + u.name;
    ctx.strokeText(label, cx, by - 3);
    ctx.fillStyle = isMe ? '#9df3e4' : teamColor;
    ctx.fillText(label, cx, by - 3);

    // AP
    if (isMe) {
      for (let i = 0; i < u.maxAp; i++) {
        rect(cx - 6 + i * 7, cy + 12, 5, 3, i < u.ap ? '#ffcc66' : '#2b3648');
      }
      // 指向箭头
      ctx.fillStyle = '#57e2c9';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 33);
      ctx.lineTo(cx - 4, cy - 38);
      ctx.lineTo(cx + 4, cy - 38);
      ctx.closePath();
      ctx.fill();
    }

    // 瞄准标记
    if (u.aimed) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy - 20, 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 队友可治疗提示（医疗兵选中技能时由 overlay 绘制）
    if (me && me.id !== u.id && me.team === u.team && me.cls === 'medic') {
      if (u.hp < u.maxHp) {
        rect(cx + 7, cy - 19, 5, 5, '#173a2a');
        rect(cx + 8, cy - 18, 3, 3, '#8ee6a8');
      }
    }
    if (u.hidden) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#9fb0c9';
      ctx.font = '7px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('潜行', cx, cy - 42);
    }
    ctx.globalAlpha = 1;
  }

  function drawFX() {
    FX.explosions.forEach(e => {
      const p = 1 - e.life / e.max;
      const r = Math.max(2, e.maxR * p);
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    });

    FX.particles.forEach(p => {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 360));
      rect(p.x, p.y, p.size, p.size, p.color);
      ctx.globalAlpha = 1;
    });

    FX.texts.forEach(t => {
      const a = Math.max(0, Math.min(1, t.life / 420));
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = (t.big ? 'bold 10px ' : '8px ') + 'monospace';
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(t.text, Math.round(t.x), Math.round(t.y));
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, Math.round(t.x), Math.round(t.y));
      ctx.globalAlpha = 1;
    });
  }

  /* ---------------- 圆形镜框 ---------------- */

  function drawRing() {
    ctx.save();
    ctx.strokeStyle = 'rgba(87,226,201,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(CX, CY, RADIUS - 1, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(90,169,255,0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 10]);
    ctx.lineDashOffset = -(performance.now() / 80) % 16;
    ctx.beginPath();
    ctx.arc(CX, CY, RADIUS - 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 视野刻度
    ctx.fillStyle = 'rgba(87,226,201,0.55)';
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      const x = CX + Math.cos(a) * (RADIUS - 2);
      const y = CY + Math.sin(a) * (RADIUS - 2);
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
  }

  return {
    init,
    reset,
    frame,
    setHover,
    setSkill,
    getCamera,
    ZOOM,
    RADIUS
  };
})();

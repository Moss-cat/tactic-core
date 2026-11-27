'use strict';

/* ============================================================
 * TACTIC CORE · 基础状态 / 工具 / 存档 / 特工元数据
 * ============================================================ */

window.TC = window.TC || {};

TC.util = {
  clamp(v, a, b) { return v < a ? a : (v > b ? b : v); },
  randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); },
  choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; },
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  },
  sleep(ms) { return new Promise(r => setTimeout(r, ms)); },
  cheb(x1, y1, x2, y2) { return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)); },
  key(x, y) { return x + ',' + y; },
  pct(v) { return Math.round(v * 100) + '%'; }
};

TC.state = {
  screen: 'title',
  mission: 1,
  turn: 1,
  phase: 'player',       // player | enemy | done
  units: [],
  map: null,
  selectedId: null,
  hover: { x: -1, y: -1 },
  mode: 'idle',          // idle | skill
  activeSkill: null,
  mods: Object.assign({}, TC.DATA.MODS_BASE),
  upgrades: [],
  squadHp: null,
  log: [],
  muted: false,
  busy: false,
  ended: false,
  lastReward: 0,
  runId: 0
};

/** 战斗日志 */
TC.log = function (msg, type) {
  const s = TC.state;
  s.log.push({ msg, type: type || 'info' });
  if (s.log.length > 60) s.log.shift();
  if (TC.ui && TC.ui.renderLog) TC.ui.renderLog();
};

/** 根据改装列表重算加成 */
TC.modsFromUpgrades = function (ids) {
  const mods = Object.assign({}, TC.DATA.MODS_BASE);
  (ids || []).forEach(id => {
    const up = TC.DATA.UPGRADES.find(u => u.id === id);
    if (!up || !up.mods) return;
    Object.keys(up.mods).forEach(k => {
      mods[k] = (mods[k] || 0) + up.mods[k];
    });
  });
  return mods;
};

/** 应用一项改装（累加加成，并同步存档中的生命上限） */
TC.applyUpgrade = function (id) {
  const s = TC.state;
  const up = TC.DATA.UPGRADES.find(u => u.id === id);
  if (!up) return;

  s.upgrades.push(id);
  if (up.mods) {
    Object.keys(up.mods).forEach(k => {
      s.mods[k] = (s.mods[k] || 0) + up.mods[k];
    });
  }

  const addHp = (up.mods && up.mods.hp ? up.mods.hp : 0) + (up.healNow || 0);
  if (addHp && s.squadHp) {
    Object.keys(s.squadHp).forEach(key => {
      s.squadHp[key] = Math.round(s.squadHp[key] + addHp);
    });
  }
};

/** 特工生命上限（含改装） */
TC.maxHpOf = function (agentId) {
  const agent = TC.DATA.AGENTS[agentId] || TC.DATA.AGENTS.raven;
  return agent.maxHp + TC.state.mods.hp;
};

TC.squad = {
  ids() {
    if (TC.meta) return TC.meta.squad();
    return TC.DATA.STARTER_AGENTS.slice();
  },
  initFull() {
    const s = TC.state;
    s.squadHp = {};
    TC.squad.ids().forEach(id => {
      s.squadHp[id] = TC.maxHpOf(id);
    });
  },
  hp(agentId) {
    const s = TC.state;
    if (!s.squadHp || s.squadHp[agentId] == null) return TC.maxHpOf(agentId);
    return TC.util.clamp(Math.round(s.squadHp[agentId]), 1, TC.maxHpOf(agentId));
  }
};

/* ---------------- 特工元数据（信用点 / 已拥有 / 编队） ---------------- */

TC.meta = (() => {
  const KEY = 'tc_meta_v1';
  const D = TC.DATA;
  let cache = null;

  function defaults() {
    return {
      credits: 0,
      owned: D.STARTER_AGENTS.slice(),
      squad: D.STARTER_AGENTS.slice(0, 3)
    };
  }

  function valid(id) {
    return !!(D.AGENTS && D.AGENTS[id]);
  }

  function unique(list) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach(id => {
      if (valid(id) && out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }

  function normalize(raw) {
    const d = defaults();
    if (!raw || typeof raw !== 'object') return d;

    d.credits = Math.max(0, Math.round(Number(raw.credits) || 0));
    d.owned = unique(raw.owned);
    D.STARTER_AGENTS.forEach(id => {
      if (d.owned.indexOf(id) < 0) d.owned.push(id);
    });

    const squad = unique(raw.squad).filter(id => d.owned.indexOf(id) >= 0);
    d.owned.forEach(id => {
      if (squad.length < 3 && squad.indexOf(id) < 0) squad.push(id);
    });
    d.squad = squad.slice(0, 3);
    return d;
  }

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      return normalize(JSON.parse(raw));
    } catch (e) {
      return defaults();
    }
  }

  function write() {
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* 忽略 */ }
  }

  function data() {
    if (!cache) cache = read();
    return cache;
  }

  function owned() {
    return data().owned.slice();
  }

  function squad() {
    return data().squad.slice();
  }

  function squadAgents() {
    return squad().map(id => D.AGENTS[id]).filter(Boolean);
  }

  function has(id) {
    return data().owned.indexOf(id) >= 0;
  }

  function buy(id) {
    const d = data();
    const agent = D.AGENTS[id];
    if (!agent) return { ok: false, msg: '未知特工' };
    if (d.owned.indexOf(id) >= 0) return { ok: false, msg: '已经拥有该特工' };
    if (d.credits < agent.price) return { ok: false, msg: '信用点不足，还差 ' + (agent.price - d.credits) };

    d.credits -= agent.price;
    d.owned.push(id);
    d.owned = unique(d.owned);
    write();
    return { ok: true, msg: '已购买 ' + agent.name };
  }

  function toggleSquad(id) {
    const d = data();
    if (!valid(id)) return { ok: false, msg: '未知特工' };
    if (d.owned.indexOf(id) < 0) return { ok: false, msg: '请先购买该特工' };

    const index = d.squad.indexOf(id);
    if (index >= 0) {
      if (d.squad.length <= 1) return { ok: false, msg: '编队至少保留 1 名特工' };
      d.squad.splice(index, 1);
      write();
      return { ok: true, msg: '已移出编队', added: false };
    }

    if (d.squad.length >= 3) {
      return { ok: false, msg: '编队已满 3 人，请先移出一名' };
    }
    d.squad.push(id);
    write();
    return { ok: true, msg: '已编入队伍', added: true };
  }

  function addCredits(n) {
    const d = data();
    d.credits = Math.max(0, Math.round(d.credits + (Number(n) || 0)));
    write();
    return d.credits;
  }

  function reset() {
    cache = defaults();
    try { localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ }
    return cache;
  }

  function squadReady() {
    return squad().length === 3;
  }

  return {
    owned,
    squad,
    squadAgents,
    has,
    buy,
    toggleSquad,
    addCredits,
    reset,
    squadReady,
    get credits() { return data().credits; }
  };
})();

/* ---------------- 存档 ---------------- */

TC.save = (() => {
  const KEY = 'tc_save_v1';
  const OLD_CLASS_MAP = { vanguard: 'raven', marksman: 'falcon', medic: 'dew' };

  function exists() {
    try { return !!localStorage.getItem(KEY); } catch (e) { return false; }
  }

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function save() {
    const s = TC.state;
    const data = {
      mission: s.mission,
      upgrades: s.upgrades.slice(),
      squadHp: s.squadHp ? Object.assign({}, s.squadHp) : null,
      muted: !!s.muted,
      ts: Date.now()
    };
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 忽略隐私模式 */ }
  }

  function load() {
    const d = read();
    if (!d) return false;
    const s = TC.state;
    s.mission = Math.max(1, d.mission || 1);
    s.upgrades = Array.isArray(d.upgrades) ? d.upgrades : [];
    s.mods = TC.modsFromUpgrades(s.upgrades);

    const rawHp = d.squadHp || null;
    if (!rawHp) {
      TC.squad.initFull();
    } else {
      const fixed = {};
      Object.keys(rawHp).forEach(key => {
        const id = TC.DATA.AGENTS[key] ? key : OLD_CLASS_MAP[key];
        if (id && TC.DATA.AGENTS[id]) fixed[id] = rawHp[key];
      });
      s.squadHp = fixed;
      TC.squad.ids().forEach(id => {
        if (s.squadHp[id] == null) s.squadHp[id] = TC.maxHpOf(id);
      });
      Object.keys(s.squadHp).forEach(id => {
        s.squadHp[id] = TC.util.clamp(Math.round(s.squadHp[id]), 1, TC.maxHpOf(id));
      });
    }
    return true;
  }

  function clear() {
    try { localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ }
  }

  return { exists, read, save, load, clear };
})();


/* ============================================================
 * 合并自 map.js
 * ============================================================ */

'use strict';

/* ============================================================
 * TACTIC CORE · 地图生成 / 寻路 / 视线 / 掩体
 * ============================================================ */

TC.map = (() => {
  const D = TC.DATA;
  const U = TC.util;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function inBounds(x, y) {
    return x >= 0 && y >= 0 && x < D.MAP_W && y < D.MAP_H;
  }

  function tileAt(x, y) {
    const m = TC.state.map;
    if (!m || !inBounds(x, y)) return 'wall';
    return m.tiles[y][x];
  }

  function blocked(x, y) {
    const t = tileAt(x, y);
    return t === 'wall' || t === 'crate';
  }

  function allUnits() {
    return TC.state.units || [];
  }

  function unitAt(x, y, ignoreId) {
    const list = allUnits();
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      if (u.alive && u.x === x && u.y === y && u.id !== ignoreId) return u;
    }
    return null;
  }

  function walkable(x, y, ignoreId) {
    return inBounds(x, y) && !blocked(x, y) && !unitAt(x, y, ignoreId);
  }

  function flood(sx, sy, grid) {
    const seen = new Set([U.key(sx, sy)]);
    const q = [{ x: sx, y: sy }];
    while (q.length) {
      const c = q.shift();
      for (let i = 0; i < DIRS.length; i++) {
        const nx = c.x + DIRS[i][0];
        const ny = c.y + DIRS[i][1];
        if (nx < 0 || ny < 0 || nx >= D.MAP_W || ny >= D.MAP_H) continue;
        if (grid[ny][nx] !== 'floor') continue;
        const k = U.key(nx, ny);
        if (seen.has(k)) continue;
        seen.add(k);
        q.push({ x: nx, y: ny });
      }
    }
    return seen;
  }

  /** 生成一张保证连通的随机地图 */
  function gen(mission) {
    for (let attempt = 0; attempt < 90; attempt++) {
      const grid = [];
      for (let y = 0; y < D.MAP_H; y++) {
        const row = [];
        for (let x = 0; x < D.MAP_W; x++) {
          row.push((x === 0 || y === 0 || x === D.MAP_W - 1 || y === D.MAP_H - 1) ? 'wall' : 'floor');
        }
        grid.push(row);
      }

      // 随机箱子（掩体 / 挡视线）
      const crateCount = 8 + Math.floor(Math.random() * 5);
      let placed = 0;
      let guard = 0;
      while (placed < crateCount && guard++ < 320) {
        const x = 2 + Math.floor(Math.random() * (D.MAP_W - 4));
        const y = 1 + Math.floor(Math.random() * (D.MAP_H - 2));
        if (grid[y][x] !== 'floor') continue;
        grid[y][x] = 'crate';
        placed++;
      }

      const pFree = [];
      const eFree = [];
      for (let y = 1; y < D.MAP_H - 1; y++) {
        for (let x = 1; x <= 2; x++) if (grid[y][x] === 'floor') pFree.push({ x, y });
        for (let x = 10; x <= 12; x++) if (grid[y][x] === 'floor') eFree.push({ x, y });
      }
      if (pFree.length < 3 || eFree.length < 8) continue;

      const pSpawns = U.shuffle(pFree).slice(0, 3);
      const eSpawns = U.shuffle(eFree).slice(0, 10);

      const comp = flood(pSpawns[0].x, pSpawns[0].y, grid);
      if (comp.size < 48) continue;
      if (!eSpawns.every(t => comp.has(U.key(t.x, t.y)))) continue;

      return {
        w: D.MAP_W,
        h: D.MAP_H,
        tiles: grid,
        playerSpawns: pSpawns,
        enemySpawns: eSpawns,
        mission: mission
      };
    }

    // 极端兜底：空场
    const grid = [];
    for (let y = 0; y < D.MAP_H; y++) {
      const row = [];
      for (let x = 0; x < D.MAP_W; x++) {
        row.push((x === 0 || y === 0 || x === D.MAP_W - 1 || y === D.MAP_H - 1) ? 'wall' : 'floor');
      }
      grid.push(row);
    }
    return {
      w: D.MAP_W, h: D.MAP_H, tiles: grid,
      playerSpawns: [{ x: 1, y: 2 }, { x: 1, y: 4 }, { x: 1, y: 6 }],
      enemySpawns: [{ x: 12, y: 1 }, { x: 12, y: 2 }, { x: 12, y: 3 }, { x: 12, y: 4 }, { x: 12, y: 5 },
        { x: 12, y: 6 }, { x: 12, y: 7 }, { x: 11, y: 1 }, { x: 11, y: 2 }, { x: 11, y: 3 }],
      mission: mission
    };
  }

  /** 可移动到的格子（不含起点），受移动力限制 */
  function reachable(unit) {
    const res = new Map();
    const start = U.key(unit.x, unit.y);
    const seen = new Set([start]);
    const q = [{ x: unit.x, y: unit.y, d: 0 }];

    while (q.length) {
      const cur = q.shift();
      if (cur.d >= unit.move) continue;
      for (let i = 0; i < DIRS.length; i++) {
        const nx = cur.x + DIRS[i][0];
        const ny = cur.y + DIRS[i][1];
        const k = U.key(nx, ny);
        if (seen.has(k)) continue;
        if (!inBounds(nx, ny) || blocked(nx, ny)) { seen.add(k); continue; }
        if (unitAt(nx, ny, unit.id)) { seen.add(k); continue; }
        seen.add(k);
        res.set(k, { x: nx, y: ny, dist: cur.d + 1 });
        q.push({ x: nx, y: ny, d: cur.d + 1 });
      }
    }
    return res;
  }

  /** 最短路（不含起点）；不可达返回 null */
  function pathTo(unit, tx, ty) {
    if (unit.x === tx && unit.y === ty) return [];
    const start = U.key(unit.x, unit.y);
    const prev = new Map();
    const seen = new Set([start]);
    const q = [{ x: unit.x, y: unit.y, d: 0 }];
    let found = false;

    while (q.length) {
      const cur = q.shift();
      if (cur.d >= unit.move) continue;
      for (let i = 0; i < DIRS.length; i++) {
        const nx = cur.x + DIRS[i][0];
        const ny = cur.y + DIRS[i][1];
        const k = U.key(nx, ny);
        if (seen.has(k)) continue;
        if (!inBounds(nx, ny) || blocked(nx, ny)) continue;
        if (unitAt(nx, ny, unit.id)) continue;
        seen.add(k);
        prev.set(k, U.key(cur.x, cur.y));
        if (nx === tx && ny === ty) { found = true; q.length = 0; break; }
        q.push({ x: nx, y: ny, d: cur.d + 1 });
      }
    }
    if (!found) return null;

    const path = [];
    let k = U.key(tx, ty);
    while (k !== start) {
      const parts = k.split(',');
      path.push({ x: parseInt(parts[0], 10), y: parseInt(parts[1], 10) });
      k = prev.get(k);
      if (k === undefined) return null;
    }
    return path.reverse();
  }

  /** Bresenham 视线：墙与箱子会遮挡，起点/终点不算 */
  function hasLOS(x0, y0, x1, y1) {
    let dx = Math.abs(x1 - x0);
    let dy = Math.abs(y1 - y0);
    let sx = x0 < x1 ? 1 : -1;
    let sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0;
    let y = y0;
    let guard = 0;

    while ((x !== x1 || y !== y1) && guard++ < 200) {
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
      if ((x !== x1 || y !== y1) && blocked(x, y)) return false;
    }
    return true;
  }

  /** 是否紧贴箱子（掩体：降低远程命中率） */
  function covered(x, y) {
    for (let i = 0; i < DIRS.length; i++) {
      if (tileAt(x + DIRS[i][0], y + DIRS[i][1]) === 'crate') return true;
    }
    return false;
  }

  return {
    inBounds, tileAt, blocked, walkable, unitAt, gen,
    reachable, pathTo, hasLOS, covered, DIRS
  };
})();

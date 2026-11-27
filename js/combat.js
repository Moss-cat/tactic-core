'use strict';

/* ============================================================
 * TACTIC CORE · 战斗核心
 * 回合 / 移动 / 攻击 / 技能 / 敌人 AI / Boss / 结算
 * ============================================================ */

TC.combat = (() => {
  const D = TC.DATA;
  const U = TC.util;
  const S = () => TC.state;

  let seq = 1;

  /* ---------------- 单位构建 ---------------- */

  function playerWeapon(key) {
    const w = D.WEAPONS[key];
    return {
      name: w.name,
      range: w.range + S().mods.range,
      dmg: w.dmg.slice(),
      acc: w.acc,
      color: w.color,
      melee: !!w.melee,
      shots: w.shots || 1,
      shotMul: w.shotMul || 1,
      pierce: w.pierce || 0,
      lunge: !!w.lunge
    };
  }

  function enemyWeapon(key, scale) {
    const w = D.WEAPONS[key];
    return {
      name: w.name,
      range: w.range,
      dmg: [
        Math.max(1, Math.round(w.dmg[0] * scale)),
        Math.max(1, Math.round(w.dmg[1] * scale))
      ],
      acc: w.acc,
      color: w.color,
      melee: !!w.melee
    };
  }

  function squadIds() {
    const ids = (TC.meta ? TC.meta.squad() : D.STARTER_AGENTS.slice()).slice(0, 3);
    const owned = TC.meta ? TC.meta.owned() : D.STARTER_AGENTS.slice();
    for (let i = 0; ids.length < 3 && i < owned.length; i++) {
      if (ids.indexOf(owned[i]) < 0) ids.push(owned[i]);
    }
    D.STARTER_AGENTS.forEach(id => {
      if (ids.length < 3 && ids.indexOf(id) < 0) ids.push(id);
    });
    return ids;
  }

  function createPlayerUnits() {
    const s = S();
    const spawns = U.shuffle(s.map.playerSpawns.slice());
    const list = [];

    squadIds().forEach((agentId, index) => {
      const a = D.AGENTS[agentId];
      if (!a) return;
      const sk = D.SKILLS[a.skill];
      const maxHp = TC.maxHpOf(agentId);
      const hp = TC.squad.hp(agentId);
      const sp = spawns[index] || { x: 1, y: 1 + index };

      list.push({
        id: 'p' + (seq++),
        side: 'player',
        cls: a.role,
        agentId: agentId,
        name: a.name,
        role: a.title,
        color: a.color,
        x: sp.x,
        y: sp.y,
        vx: sp.x * D.TILE + D.TILE / 2,
        vy: sp.y * D.TILE + D.TILE / 2,
        hp: hp,
        maxHp: maxHp,
        ap: a.maxAp,
        maxAp: a.maxAp,
        move: a.move + s.mods.move,
        vision: a.vision,
        weapon: playerWeapon(a.weapon),
        crit: a.crit,
        skill: a.skill,
        skillCd: 0,
        healCharges: sk && sk.charges ? sk.charges + s.mods.healCharge : 0,
        shield: 0,
        shieldTurns: 0,
        stimTurns: 0,
        stimAmp: 0,
        stimCrit: 0,
        markTurns: 0,
        markAmp: 0,
        aimed: false,
        hidden: false,
        alive: true,
        flash: 0
      });
    });
    return list;
  }

  function pickEnemyType(mission) {
    const pool = [
      { t: 'grunt', w: 40 },
      { t: 'runner', w: mission >= 2 ? 25 : 22 }
    ];
    if (mission >= 2) pool.push({ t: 'marksman', w: 18 });
    if (mission >= 3) pool.push({ t: 'brute', w: 17 });
    else pool.push({ t: 'grunt', w: 12 });

    let total = 0;
    for (let i = 0; i < pool.length; i++) total += pool[i].w;
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].w;
      if (r <= 0) return pool[i].t;
    }
    return 'grunt';
  }

  function createEnemyUnits(mission) {
    const s = S();
    const isBoss = mission % 5 === 0;
    let count = Math.min(3 + Math.floor((mission - 1) / 2), 7);
    if (isBoss) count = Math.max(2, count - 2);

    const types = [];
    for (let i = 0; i < count; i++) types.push(pickEnemyType(mission));
    if (isBoss) types.push('warden');

    const spawns = U.shuffle(s.map.enemySpawns.slice());
    const hpScale = 1 + 0.12 * (mission - 1);
    const dmgScale = 1 + 0.09 * (mission - 1);

    return types.map((typeId, i) => {
      const st = D.ENEMY_TYPES[typeId];
      const sp = spawns[i % spawns.length];
      const maxHp = Math.round(st.hp * hpScale);
      return {
        id: 'e' + (seq++),
        side: 'enemy',
        cls: typeId,
        name: st.name,
        role: st.boss ? 'BOSS' : 'HOSTILE',
        color: st.color,
        boss: !!st.boss,
        x: sp.x,
        y: sp.y,
        vx: sp.x * D.TILE + D.TILE / 2,
        vy: sp.y * D.TILE + D.TILE / 2,
        hp: maxHp,
        maxHp: maxHp,
        ap: 0,
        maxAp: 0,
        move: st.move,
        weapon: enemyWeapon(st.weapon, dmgScale),
        crit: 0.08,
        skill: null,
        skillCd: 0,
        healCharges: 0,
        shield: 0,
        shieldTurns: 0,
        stimTurns: 0,
        stimAmp: 0,
        stimCrit: 0,
        markTurns: 0,
        markAmp: 0,
        aimed: false,
        hidden: false,
        alive: true,
        flash: 0
      };
    });
  }

  /* ---------------- 战斗数学 ---------------- */

  function hitChance(att, def) {
    const dist = U.cheb(att.x, att.y, def.x, def.y);
    let p = att.weapon.acc;
    if (att.side === 'player') p += S().mods.acc;

    if (!att.weapon.melee) {
      p -= dist * 0.012;
      if (TC.map.covered(def.x, def.y)) p -= 0.15;
    } else {
      p += 0.04;
    }
    return U.clamp(p, 0.30, 0.98);
  }

  function canAttack(att, def) {
    if (!att || !def || !att.alive || !def.alive) return false;
    if (att.side === def.side) return false;
    const dist = U.cheb(att.x, att.y, def.x, def.y);
    if (dist > att.weapon.range) return false;
    if (!att.weapon.melee && !TC.map.hasLOS(att.x, att.y, def.x, def.y)) return false;
    return true;
  }

  function applyDamage(target, dmg, crit) {
    if (!target.alive) return;
    let rest = dmg;

    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, rest);
      target.shield -= absorbed;
      rest -= absorbed;
      if (absorbed > 0) {
        TC.render.particles(target.vx, target.vy, '#7ee0ff', 6);
        TC.render.damageText(target, '-' + absorbed + ' 盾', '#7ee0ff', false);
      }
      if (target.shield <= 0) {
        target.shield = 0;
        target.shieldTurns = 0;
      }
    }

    target.hp = Math.max(0, target.hp - rest);
    target.flash = 8;

    TC.render.damageText(target, String(dmg), crit ? '#ffd43b' : '#ffffff', !!crit);
    TC.render.particles(target.vx, target.vy, crit ? '#ffd43b' : '#ff7b7b', crit ? 14 : 8);

    if (target.hp <= 0) {
      target.alive = false;
      TC.render.particles(target.vx, target.vy, '#9aa7bd', 22);
      TC.render.shake(4);
      TC.log(target.name + ' 被击倒', target.side === 'player' ? 'warn' : 'good');
    }
  }

  /** 贯穿：沿攻击方向穿过一条直线上的敌人，遇到墙 / 掩体停止 */
  function pierceTargets(att, def, maxLen) {
    const dx = def.x - att.x;
    const dy = def.y - att.y;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    if (!(adx === 0 || ady === 0 || adx === ady)) return [def];

    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    const st = S();
    const out = [];

    for (let i = 1; i <= maxLen; i++) {
      const x = att.x + sx * i;
      const y = att.y + sy * i;
      if (!TC.map.inBounds(x, y)) break;
      const tile = st.map.tiles[y][x];
      if (tile === 'wall' || tile === 'crate') break;
      const u = st.units.find(v => v.alive && v.side !== att.side && v.x === x && v.y === y);
      if (u) out.push(u);
    }
    if (out.indexOf(def) < 0) out.push(def);
    return out;
  }

  async function performAttack(att, def, opts) {
    opts = opts || {};
    if (!att.alive || !def.alive) return;

    const guaranteed = !!opts.guaranteed;
    const mul = opts.mul || 1;
    const shots = Math.max(1, att.weapon.shots || 1);
    const shotMul = att.weapon.shotMul || 1;
    const pierce = att.weapon.pierce || 0;
    const victims = pierce ? pierceTargets(att, def, pierce) : [def];
    const ambush = !!att.hidden;
    if (ambush) {
      att.hidden = false;
      TC.log(att.name + ' 脱离潜行，发动突袭', 'good');
    }

    const last = victims[victims.length - 1] || def;
    TC.render.beam(att.vx, att.vy, last.vx, last.vy, att.weapon.color);
    TC.audio.shoot(!!att.weapon.melee);
    await U.sleep(90);

    if (!att.alive) return;

    let hits = 0;
    let crits = 0;
    let total = 0;
    let kills = 0;
    const perVictimShots = pierce ? 1 : shots;

    victims.forEach(v => {
      if (!v.alive) return;
      for (let i = 0; i < perVictimShots; i++) {
        if (!v.alive) break;
        if (!att.weapon.melee && i > 0 && !TC.map.hasLOS(att.x, att.y, v.x, v.y)) break;

        const hit = guaranteed || Math.random() < hitChance(att, v);
        if (!hit) continue;
        hits += 1;

        let dmg = U.randInt(att.weapon.dmg[0], att.weapon.dmg[1]) * mul * shotMul;
        if (att.side === 'player') dmg *= 1 + S().mods.dmg;
        if (ambush) dmg *= 1.5;
        if (att.stimTurns > 0) dmg *= 1 + (att.stimAmp || 0);
        if (v.markTurns > 0) dmg *= 1 + (v.markAmp || 0);

        let crit = !!opts.forceCrit;
        if (!crit && !opts.noCrit) {
          const base = (att.crit || 0) + (att.side === 'player' ? S().mods.crit : 0);
          crit = Math.random() < base + (att.stimTurns > 0 ? (att.stimCrit || 0) : 0);
        }
        if (crit) dmg *= 1.7 + (att.side === 'player' ? S().mods.critDmg : 0);
        if (v.side === 'player') dmg *= 1 + S().mods.taken;

        dmg = Math.max(1, Math.round(dmg));
        total += dmg;
        if (crit) crits += 1;
        applyDamage(v, dmg, crit);
        if (!v.alive) kills += 1;
      }
    });

    if (!hits) {
      TC.render.damageText(def, 'MISS', '#9fb0c9', false);
      TC.audio.miss();
      TC.log(att.name + ' 的攻击被 ' + def.name + ' 闪避', 'muted');
      return;
    }

    if (crits) { TC.audio.crit(); TC.render.shake(6); }
    else { TC.audio.hit(); TC.render.shake(2); }

    if (pierce && victims.length > 1) {
      TC.log(
        att.name + ' 贯穿 ' + hits + ' 名敌人' + (crits ? '（暴击）' : '') + '，共 ' + total + ' 伤害',
        att.side === 'player' ? 'good' : 'warn'
      );
    } else if (shots > 1) {
      TC.log(
        att.name + ' 连射 ' + hits + '/' + shots + ' 发' + (crits ? '（暴击）' : '')
        + ' 命中 ' + def.name + '，共 ' + total + ' 伤害',
        att.side === 'player' ? 'good' : 'warn'
      );
    } else {
      TC.log(
        att.name + (crits ? ' 暴击 ' : ' 命中 ') + def.name + '，造成 ' + total + ' 伤害',
        att.side === 'player' ? 'good' : 'warn'
      );
    }

    // 骑兵突刺：击倒目标后向前踏入其格子
    if (att.weapon.lunge && kills && !def.alive) {
      const tx = def.x;
      const ty = def.y;
      const occupied = S().units.some(v => v.alive && v !== att && v.x === tx && v.y === ty);
      if (TC.map.inBounds(tx, ty)
        && S().map.tiles[ty][tx] === 'floor'
        && !occupied) {
        att.x = tx;
        att.y = ty;
        att.vx = tx * D.TILE + D.TILE / 2;
        att.vy = ty * D.TILE + D.TILE / 2;
        TC.render.particles(att.vx, att.vy, att.color, 10);
        TC.log(att.name + ' 突刺前压，踏入目标位置', 'good');
      }
    }
  }

  /* ---------------- 玩家操作 ---------------- */

  async function playerAttack(unit, target) {
    const s = S();
    if (s.busy || s.phase !== 'player' || s.ended) return;
    if (!unit || !unit.alive) return;
    if (unit.ap <= 0) { TC.ui.hint('行动点不足'); return; }
    if (!canAttack(unit, target)) { TC.ui.hint('目标不在射程内，或没有视线'); return; }

    s.busy = true;
    const run = s.runId;
    unit.ap -= 1;
    const force = unit.aimed;
    unit.aimed = false;

    await performAttack(unit, target, { guaranteed: force, forceCrit: force });
    if (S().runId !== run) return;

    if (!unit.alive) s.selectedId = null;
    if (unit.ap <= 0) s.selectedId = null;
    s.mode = 'idle';
    s.activeSkill = null;
    s.busy = false;
    TC.ui.refresh();
    checkOutcome();
  }

  async function animatePath(unit, path) {
    for (let i = 0; i < path.length; i++) {
      unit.x = path[i].x;
      unit.y = path[i].y;
      await U.sleep(88);
    }
  }

  async function playerMove(unit, x, y) {
    const s = S();
    if (s.busy || s.phase !== 'player' || s.ended) return;
    if (!unit || !unit.alive) return;
    if (unit.ap <= 0) { TC.ui.hint('行动点不足'); return; }
    if (!TC.map.reachable(unit).has(U.key(x, y))) return;

    const path = TC.map.pathTo(unit, x, y);
    if (!path || !path.length) return;

    s.busy = true;
    const run = s.runId;
    unit.ap -= 1;
    TC.audio.click();
    await animatePath(unit, path);
    if (S().runId !== run) return;
    s.busy = false;

    if (unit.ap <= 0) {
      s.selectedId = null;
      TC.ui.refresh();
      TC.ui.hint(unit.name + ' 行动点已用完');
    } else {
      TC.ui.refresh();
      TC.ui.hint(unit.name + ' 已移动：可点击敌人攻击，或再移动一格');
    }
  }

  function skillOf(unit) {
    return unit && unit.skill ? D.SKILLS[unit.skill] : null;
  }

  function addShield(unit, amount, turns) {
    unit.shield = Math.max(0, (unit.shield || 0) + amount);
    unit.shieldTurns = Math.max(unit.shieldTurns || 0, turns || 1);
  }

  function activateSkill(unit) {
    const s = S();
    if (s.phase !== 'player' || s.busy || s.ended || !unit || !unit.alive) return;
    const sk = skillOf(unit);
    if (!sk) return;

    if (unit.ap < sk.cost) { TC.ui.hint('行动点不足（需要 ' + sk.cost + ' AP）'); return; }
    if (unit.skillCd > 0) { TC.ui.hint('技能冷却中（还需 ' + unit.skillCd + ' 回合）'); return; }
    if (sk.charges && unit.healCharges <= 0) { TC.ui.hint('急救次数已用完'); return; }

    if (sk.type === 'self') {
      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      s.mode = 'idle';
      s.activeSkill = null;

      if (sk.shield) {
        addShield(unit, sk.shield, sk.turns);
        TC.render.particles(unit.vx, unit.vy, '#7ee0ff', 14);
        TC.render.damageText(unit, '+' + sk.shield + ' 盾', '#7ee0ff', true);
        TC.log(unit.name + ' 展开护盾：获得 ' + sk.shield + ' 点护盾', 'good');
        TC.ui.hint('护盾已展开，持续 ' + sk.turns + ' 回合');
      } else if (sk.hidden) {
        unit.hidden = true;
        TC.render.particles(unit.vx, unit.vy, '#9fb0c9', 12);
        TC.log(unit.name + ' 进入潜行，敌方无法锁定', 'good');
        TC.ui.hint('潜行中：下次攻击 +50% 伤害');
      } else {
        unit.aimed = true;
        TC.render.particles(unit.vx, unit.vy, '#ffd166', 10);
        TC.log(unit.name + ' 稳定瞄准：下一击必定命中并暴击', 'good');
        TC.ui.hint('瞄准就绪：点击射程内敌人');
      }
      TC.audio.click();
      TC.ui.refresh();
      return;
    }

    if (sk.type === 'rally') {
      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      s.mode = 'idle';
      s.activeSkill = null;

      const allies = s.units.filter(u =>
        u.alive && u.side === 'player' && U.cheb(unit.x, unit.y, u.x, u.y) <= sk.range
      );
      const pct = sk.healPct + s.mods.heal * 0.5;
      let healed = 0;
      allies.forEach(u => {
        const before = u.hp;
        const amount = Math.round(u.maxHp * pct);
        u.hp = Math.min(u.maxHp, u.hp + amount);
        u.ap = Math.min(u.maxAp, u.ap + sk.apGain);
        healed += u.hp - before;
        TC.render.damageText(u, '+' + amount, '#8ee6a8', false);
        TC.render.particles(u.vx, u.vy, '#8ee6a8', 8);
      });
      TC.audio.heal();
      TC.log(unit.name + ' 生命共鸣：' + allies.length + ' 名队员回复 ' + healed + ' 生命并 +' + sk.apGain + ' AP', 'good');
      TC.ui.refresh();
      return;
    }

    s.selectedId = unit.id;
    s.mode = 'skill';
    s.activeSkill = sk.id;
    TC.ui.refresh();

    if (sk.type === 'ground') {
      TC.ui.hint('选择区域：半径 ' + sk.radius + '，射程 ' + sk.range);
    } else if (sk.type === 'terrain') {
      TC.ui.hint('选择爆破点：炸毁半径 ' + sk.radius + ' 内的掩体');
    } else if (sk.type === 'blink') {
      TC.ui.hint('选择 ' + sk.range + ' 格内的空地闪现');
    } else if (sk.type === 'enemy') {
      TC.ui.hint('选择射程 ' + sk.range + ' 格内的敌人');
    } else if (sk.healPct) {
      TC.ui.hint('选择 ' + sk.range + ' 格内的友军进行治疗');
    } else {
      TC.ui.hint('选择 ' + sk.range + ' 格内的友军施放技能');
    }
  }

  async function useSkillAt(unit, x, y) {
    const s = S();
    if (s.busy || s.ended || s.mode !== 'skill') return;
    const sk = skillOf(unit);
    if (!sk) return;

    if (sk.type === 'ground') {
      if (U.cheb(unit.x, unit.y, x, y) > sk.range || !TC.map.hasLOS(unit.x, unit.y, x, y)) {
        TC.ui.hint('超出技能射程，或没有视线');
        return;
      }
      if (unit.ap < sk.cost) { TC.ui.hint('行动点不足'); return; }

      s.busy = true;
      const run = s.runId;
      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      s.mode = 'idle';
      s.activeSkill = null;

      const px = x * D.TILE + D.TILE / 2;
      const py = y * D.TILE + D.TILE / 2;
      TC.render.beam(unit.vx, unit.vy, px, py, '#ffb347');
      TC.audio.boom();
      TC.render.explosion(px, py, '#ffb347', 1.35);
      TC.render.shake(5);
      await U.sleep(150);
      if (S().runId !== run) return;

      const victims = s.units.filter(e =>
        e.alive && e.side === 'enemy' && U.cheb(e.x, e.y, x, y) <= sk.radius
      );
      for (let i = 0; i < victims.length; i++) {
        const v = victims[i];
        if (sk.apDrain) v.ap = Math.max(0, v.ap - sk.apDrain);
        await performAttack(unit, v, { mul: sk.mul, guaranteed: true, noCrit: true });
        if (S().runId !== run) return;
        if (s.ended) break;
      }
      if (!victims.length) TC.log(sk.name + ' 没有命中任何敌人', 'muted');
      else TC.log(sk.name + ' 覆盖 ' + victims.length + ' 名敌人', 'good');

      if (unit.ap <= 0) s.selectedId = null;
      s.busy = false;
      TC.ui.refresh();
      checkOutcome();
      return;
    }

    if (sk.type === 'terrain') {
      if (U.cheb(unit.x, unit.y, x, y) > sk.range || !TC.map.hasLOS(unit.x, unit.y, x, y)) {
        TC.ui.hint('超出爆破射程，或没有视线');
        return;
      }
      if (unit.ap < sk.cost) { TC.ui.hint('行动点不足'); return; }

      s.busy = true;
      const run = s.runId;
      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      s.mode = 'idle';
      s.activeSkill = null;

      const tx0 = x * D.TILE + D.TILE / 2;
      const ty0 = y * D.TILE + D.TILE / 2;
      TC.render.beam(unit.vx, unit.vy, tx0, ty0, '#ff6b6b');
      TC.audio.boom();
      TC.render.explosion(tx0, ty0, '#ff6b6b', 1.35);
      TC.render.shake(5);
      await U.sleep(150);
      if (S().runId !== run) return;

      let destroyed = 0;
      for (let dy = -sk.radius; dy <= sk.radius; dy++) {
        for (let dx = -sk.radius; dx <= sk.radius; dx++) {
          const tx = x + dx;
          const ty = y + dy;
          if (!TC.map.inBounds(tx, ty)) continue;
          if (s.map.tiles[ty][tx] === 'crate') {
            s.map.tiles[ty][tx] = 'floor';
            destroyed += 1;
          }
        }
      }
      TC.log(sk.name + '：炸毁 ' + destroyed + ' 处掩体障碍', destroyed ? 'good' : 'muted');

      if (unit.ap <= 0) s.selectedId = null;
      s.busy = false;
      TC.ui.refresh();
      return;
    }

    if (sk.type === 'blink') {
      if (!TC.map.inBounds(x, y)) {
        TC.ui.hint('该位置无法落点');
        return;
      }
      if (TC.map.tiles[y][x] !== 'floor') { TC.ui.hint('只能闪现到空地'); return; }
      if (s.units.some(u => u.alive && u.x === x && u.y === y)) { TC.ui.hint('目标格已有单位'); return; }
      if (U.cheb(unit.x, unit.y, x, y) > sk.range) { TC.ui.hint('超出闪现距离'); return; }
      if (unit.ap < sk.cost) { TC.ui.hint('行动点不足'); return; }

      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      unit.x = x;
      unit.y = y;
      s.mode = 'idle';
      s.activeSkill = null;

      TC.render.particles(unit.vx, unit.vy, '#7ee0ff', 12);
      TC.render.particles(x * D.TILE + D.TILE / 2, y * D.TILE + D.TILE / 2, '#7ee0ff', 16);
      TC.audio.click();
      TC.log(unit.name + ' 相位突进', 'good');

      if (unit.ap <= 0) s.selectedId = null;
      TC.ui.refresh();
      return;
    }

    if (sk.type === 'enemy') {
      const target = s.units.find(u => u.alive && u.side === 'enemy' && u.x === x && u.y === y);
      if (!target) { TC.ui.hint('请点击敌人所在格'); return; }
      if (U.cheb(unit.x, unit.y, x, y) > sk.range) { TC.ui.hint('目标超出技能射程'); return; }
      if (!TC.map.hasLOS(unit.x, unit.y, x, y)) { TC.ui.hint('没有视线'); return; }
      if (unit.ap < sk.cost) { TC.ui.hint('行动点不足'); return; }

      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      s.mode = 'idle';
      s.activeSkill = null;

      if (sk.markAmp) {
        target.markTurns = sk.turns;
        target.markAmp = sk.markAmp;
        TC.render.damageText(target, '标记', '#ffd166', true);
        TC.render.particles(target.vx, target.vy, '#ffd166', 10);
        TC.audio.click();
        TC.log(unit.name + ' 标记 ' + target.name + '：受伤 +' + U.pct(sk.markAmp) + '，持续 ' + sk.turns + ' 回合', 'good');
        if (unit.ap <= 0) s.selectedId = null;
        TC.ui.refresh();
        return;
      }

      s.busy = true;
      const run = s.runId;
      TC.log(unit.name + ' 发动死神点名', 'good');
      await performAttack(unit, target, { mul: sk.mul, guaranteed: true });
      if (S().runId !== run) return;
      s.busy = false;
      if (unit.ap <= 0) s.selectedId = null;
      TC.ui.refresh();
      checkOutcome();
      return;
    }

    if (sk.type === 'ally') {
      const target = s.units.find(u => u.alive && u.side === 'player' && u.x === x && u.y === y);
      if (!target) { TC.ui.hint('请点击友军所在格'); return; }
      if (U.cheb(unit.x, unit.y, x, y) > sk.range) { TC.ui.hint('目标超出技能范围'); return; }
      if (unit.ap < sk.cost) { TC.ui.hint('行动点不足'); return; }

      if (sk.healPct) {
        if (target.hp >= target.maxHp) { TC.ui.hint('该队员生命值已满'); return; }
        if (unit.healCharges <= 0) { TC.ui.hint('急救次数已用完'); return; }
      }

      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      s.mode = 'idle';
      s.activeSkill = null;

      if (sk.healPct) {
        unit.healCharges -= 1;
        const amount = Math.round(target.maxHp * (sk.healPct + s.mods.heal));
        target.hp = Math.min(target.maxHp, target.hp + amount);
        TC.render.damageText(target, '+' + amount, '#8ee6a8', true);
        TC.render.particles(target.vx, target.vy, '#8ee6a8', 14);
        TC.audio.heal();
        TC.log(unit.name + ' 治疗 ' + target.name + '，回复 ' + amount + ' 生命', 'good');
      } else if (sk.shield) {
        addShield(target, sk.shield, sk.turns);
        TC.render.damageText(target, '+' + sk.shield + ' 盾', '#7ee0ff', true);
        TC.render.particles(target.vx, target.vy, '#7ee0ff', 12);
        TC.audio.click();
        TC.log(unit.name + ' 为 ' + target.name + ' 展开 ' + sk.shield + ' 点护盾', 'good');
      } else {
        target.stimTurns = sk.turns;
        target.stimAmp = sk.dmgAmp;
        target.stimCrit = sk.critAmp;
        TC.render.damageText(target, '强化', '#b8e986', true);
        TC.render.particles(target.vx, target.vy, '#b8e986', 12);
        TC.audio.click();
        TC.log(unit.name + ' 强化 ' + target.name + '：伤害 +' + U.pct(sk.dmgAmp) + '、暴击 +' + U.pct(sk.critAmp), 'good');
      }

      if (unit.ap <= 0) s.selectedId = null;
      TC.ui.refresh();
    }
  }

  function endPlayerTurn() {
    const s = S();
    if (s.phase !== 'player' || s.busy || s.ended) return;
    s.selectedId = null;
    s.mode = 'idle';
    s.activeSkill = null;
    TC.audio.click();
    enemyTurn();
  }

  /* ---------------- 敌人 AI ---------------- */

  function alivePlayers() {
    return S().units.filter(u => u.alive && u.side === 'player' && !u.hidden);
  }

  function pickTarget(e, targets) {
    if (!targets.length) return null;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const d = U.cheb(e.x, e.y, t.x, t.y);
      const score = d * 10 + (t.hp / t.maxHp) * 12;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  function chooseApproach(e, target) {
    if (!target) return null;
    const reach = TC.map.reachable(e);
    let best = null;
    let bestScore = Infinity;

    reach.forEach(node => {
      const d = U.cheb(node.x, node.y, target.x, target.y);
      let score = d * 10;
      if (d <= e.weapon.range) score -= 8;
      if (TC.map.covered(node.x, node.y)) score -= 2;
      if (node.x === e.x && node.y === e.y) score += 1;
      if (score < bestScore) { bestScore = score; best = { x: node.x, y: node.y }; }
    });
    return best;
  }

  async function bossBlast(e, targets, run) {
    let best = null;
    let bestHits = -1;

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const cands = [
        [t.x, t.y], [t.x + 1, t.y], [t.x - 1, t.y], [t.x, t.y + 1], [t.x, t.y - 1]
      ];
      for (let c = 0; c < cands.length; c++) {
        const cx = cands[c][0];
        const cy = cands[c][1];
        if (!TC.map.inBounds(cx, cy)) continue;
        if (U.cheb(e.x, e.y, cx, cy) > e.weapon.range) continue;
        let hits = 0;
        for (let p = 0; p < targets.length; p++) {
          if (U.cheb(targets[p].x, targets[p].y, cx, cy) <= 1) hits++;
        }
        if (hits > bestHits) { bestHits = hits; best = { x: cx, y: cy }; }
      }
    }
    if (!best) best = { x: targets[0].x, y: targets[0].y };

    TC.log('典狱长充能震爆炮……', 'warn');
    TC.audio.warn();
    TC.render.warning(best.x, best.y);
    TC.ui.hint('警告：典狱长正在蓄力范围攻击！');
    await U.sleep(520);
    if (S().runId !== run) return;

    const px = best.x * D.TILE + D.TILE / 2;
    const py = best.y * D.TILE + D.TILE / 2;
    TC.render.beam(e.vx, e.vy, px, py, '#ffd43b');
    TC.audio.boom();
    TC.render.explosion(px, py, '#ffd43b', 1.5);
    TC.render.shake(9);
    await U.sleep(160);
    if (S().runId !== run) return;

    const victims = targets.filter(p =>
      p.alive && U.cheb(p.x, p.y, best.x, best.y) <= 1
    );
    for (let i = 0; i < victims.length; i++) {
      const p = victims[i];
      let dmg = U.randInt(e.weapon.dmg[0], e.weapon.dmg[1]);
      if (TC.map.covered(p.x, p.y)) dmg *= 0.85;
      dmg *= 1 + S().mods.taken;
      dmg = Math.max(1, Math.round(dmg));
      applyDamage(p, dmg, false);
      TC.audio.hit();
      await U.sleep(80);
      if (S().runId !== run) return;
    }
    if (!victims.length) TC.log('震爆落空，没有队员被击中', 'good');
    else TC.log('典狱长震爆命中 ' + victims.length + ' 名队员', 'warn');
  }

  async function enemyAct(e, run) {
    const s = S();
    if (!e.alive || s.phase !== 'enemy') return;

    const targets = alivePlayers();
    if (!targets.length) return;

    if (e.boss && s.turn % 3 === 0) {
      await bossBlast(e, targets, run);
      if (S().runId === run) TC.ui.refresh();
      return;
    }

    let target = pickTarget(e, targets);
    if (target && canAttack(e, target)) {
      await performAttack(e, target);
      if (S().runId !== run) return;
      TC.ui.refresh();
      return;
    }

    const dest = chooseApproach(e, target);
    if (dest && (dest.x !== e.x || dest.y !== e.y)) {
      const path = TC.map.pathTo(e, dest.x, dest.y);
      if (path && path.length) {
        await animatePath(e, path);
        if (S().runId !== run) return;
        TC.ui.refresh();
      }
    }

    const t2 = pickTarget(e, alivePlayers());
    if (t2 && canAttack(e, t2)) {
      await performAttack(e, t2);
      if (S().runId !== run) return;
      TC.ui.refresh();
    }
  }

  async function enemyTurn() {
    const s = S();
    s.phase = 'enemy';
    s.selectedId = null;
    s.mode = 'idle';
    s.activeSkill = null;
    TC.ui.refresh();
    TC.ui.hint('敌方行动中……');
    await U.sleep(320);

    const run = s.runId;
    const enemies = s.units.filter(u => u.side === 'enemy' && u.alive);

    for (let i = 0; i < enemies.length; i++) {
      if (S().runId !== run) return;
      const e = enemies[i];
      if (!e.alive) continue;
      await enemyAct(e, run);
      if (S().runId !== run) return;
      if (checkOutcome()) return;
      await U.sleep(150);
    }

    if (S().runId !== run) return;
    startPlayerTurn();
  }

  function startPlayerTurn() {
    const s = S();
    s.turn += 1;
    s.phase = 'player';
    s.busy = false;
    s.selectedId = null;
    s.mode = 'idle';
    s.activeSkill = null;

    s.units.forEach(u => {
      if (u.side === 'player' && u.alive) {
        u.ap = u.maxAp;
        u.skillCd = Math.max(0, u.skillCd - 1);
        if (u.shieldTurns > 0) {
          u.shieldTurns -= 1;
          if (u.shieldTurns <= 0) { u.shield = 0; u.shieldTurns = 0; }
        }
        if (u.stimTurns > 0) {
          u.stimTurns -= 1;
          if (u.stimTurns <= 0) { u.stimAmp = 0; u.stimCrit = 0; }
        }
      }
      if (u.markTurns > 0) {
        u.markTurns -= 1;
        if (u.markTurns <= 0) u.markAmp = 0;
      }
    });

    TC.log('--- 第 ' + s.turn + ' 回合 ---', 'system');
    TC.ui.refresh();
    TC.ui.hint('TURN ' + s.turn + '：选择队员行动');
  }

  /* ---------------- 胜负 / 流程 ---------------- */

  function onVictory() {
    const s = S();
    s.phase = 'done';
    s.ended = true;
    s.busy = false;

    s.squadHp = {};
    let survivors = 0;
    s.units.filter(u => u.side === 'player').forEach(p => {
      if (p.alive) survivors += 1;
      s.squadHp[p.agentId] = p.alive ? p.hp : Math.round(p.maxHp * 0.4);
    });

    const reward = Math.round((60 + s.mission * 15 + survivors * 15) / 10) * 10;
    s.lastReward = reward;
    if (TC.meta) TC.meta.addCredits(reward);

    TC.audio.win();
    TC.log('任务完成：所有敌对目标已清除', 'system');
    TC.log('获得信用点 +' + reward + '（可在标题页特工中心消费）', 'good');

    const pool = U.shuffle(D.UPGRADES.slice()).slice(0, 3);
    TC.ui.showUpgrade(pool);
  }

  function onDefeat() {
    const s = S();
    s.phase = 'done';
    s.ended = true;
    s.busy = false;
    TC.audio.lose();
    TC.log('小队全灭……', 'warn');
    TC.ui.showDefeat();
  }

  function checkOutcome() {
    const s = S();
    if (s.ended) return true;
    const enemies = s.units.filter(u => u.side === 'enemy' && u.alive).length;
    const players = s.units.filter(u => u.side === 'player' && u.alive).length;
    if (enemies === 0) { onVictory(); return true; }
    if (players === 0) { onDefeat(); return true; }
    return false;
  }

  function chooseUpgrade(id) {
    const s = S();
    s.busy = false;
    TC.applyUpgrade(id);

    s.mission += 1;

    if (s.squadHp) {
      // 下一关是首领关时多回复一些
      const healPct = (s.mission % 5 === 0) ? 0.7 : 0.4;
      Object.keys(s.squadHp).forEach(cls => {
        const max = TC.maxHpOf(cls);
        s.squadHp[cls] = U.clamp(Math.round(s.squadHp[cls] + max * healPct), 1, max);
      });
    }

    TC.save.save();
    TC.ui.hideOverlays();
    startMission(s.mission);
    TC.ui.hint('改装完成，MISSION ' + s.mission + ' 开始');
  }

  function retryMission() {
    const s = S();
    TC.squad.initFull();
    TC.ui.hideOverlays();
    startMission(s.mission);
  }

  function startMission(mission) {
    const s = S();
    s.runId += 1;
    s.mission = mission;
    s.turn = 1;
    s.phase = 'player';
    s.ended = false;
    s.busy = false;
    s.selectedId = null;
    s.hover = { x: -1, y: -1 };
    s.mode = 'idle';
    s.activeSkill = null;
    s.log = [];

    s.map = TC.map.gen(mission);
    s.units = createPlayerUnits().concat(createEnemyUnits(mission));

    TC.render.clear();
    TC.ui.showScreen('battle');
    TC.ui.hideOverlays();
    TC.ui.refresh();
    TC.log('MISSION ' + mission + '：清除全部敌对目标', 'system');
    if (mission % 5 === 0) TC.log('警告：侦测到首领单位「典狱长」', 'warn');
    TC.ui.hint('点击队员 → 蓝色格移动 → 点击敌人攻击；空格结束回合');
  }

  function unitById(id) {
    return S().units.find(u => u.id === id) || null;
  }

  return {
    startMission,
    retryMission,
    chooseUpgrade,
    canAttack,
    hitChance,
    playerAttack,
    playerMove,
    activateSkill,
    useSkillAt,
    endPlayerTurn,
    checkOutcome,
    unitById,
    skillOf
  };
})();


/* ============================================================
 * 合并自 pvp.js
 * ============================================================ */

'use strict';

/* ============================================================
 * TACTIC CORE v1.2 · PvP 对战核心（房主权威）
 * 28×18 大场地 / 1v1 / 2v2 / 1v1v1v1 / 回合与技能
 * ============================================================ */

TC.pvp = (() => {
  const D = TC.DATA;
  const U = TC.util;
  const W = 28;
  const H = 18;
  const TILE = D.TILE;
  const AP_MAX = 2;

  const MODES = {
    '1v1': { id: '1v1', label: '1v1 对决 · 每人 4 名', players: 2, perPlayer: 4 },
    '2v2': { id: '2v2', label: '2v2 团队战 · 每人 2 名', players: 4, perPlayer: 2 },
    'ffa3': { id: 'ffa3', label: '1v1v1 混战 · 每人 2 名', players: 3, perPlayer: 2 },
    'ffa': { id: 'ffa', label: '1v1v1v1 混战 · 每人 1 名', players: 4, perPlayer: 1 }
  };

  const TEAM_COLORS = ['#5aa9ff', '#ff5d6c', '#ffd166', '#c084fc'];
  const TEAM_NAMES = ['蓝队', '红队', '黄队', '紫队'];
  const TEAMS_FOR = {
    '1v1': [0, 1],
    '2v2': [0, 0, 1, 1],
    'ffa3': [0, 1, 2],
    'ffa': [0, 1, 2, 3]
  };
  const SPAWNS = {
    '1v1': [
      { x: 3, y: 3 }, { x: 3, y: 6 }, { x: 3, y: 9 }, { x: 3, y: 12 },
      { x: 24, y: 3 }, { x: 24, y: 6 }, { x: 24, y: 9 }, { x: 24, y: 12 }
    ],
    '2v2': [
      { x: 3, y: 7 }, { x: 3, y: 10 }, { x: 3, y: 13 }, { x: 3, y: 4 },
      { x: 24, y: 10 }, { x: 24, y: 7 }, { x: 24, y: 4 }, { x: 24, y: 13 }
    ],
    'ffa3': [
      { x: 3, y: 3 }, { x: 3, y: 5 },
      { x: 24, y: 3 }, { x: 24, y: 5 },
      { x: 12, y: 14 }, { x: 15, y: 14 }
    ],
    'ffa': [{ x: 3, y: 3 }, { x: 24, y: 3 }, { x: 3, y: 14 }, { x: 24, y: 14 }]
  };

  const G = {
    state: null,
    active: false,
    host: false
  };

  /* ---------------- 查询工具 ---------------- */

  function modeInfo(mode) {
    return MODES[mode] || MODES['1v1'];
  }

  function teamsFor(mode, count) {
    const base = TEAMS_FOR[mode] || TEAMS_FOR['1v1'];
    const out = [];
    for (let i = 0; i < count; i++) out.push(base[i % base.length]);
    return out;
  }

  function teamName(team) {
    return TEAM_NAMES[team] || ('队伍 ' + (team + 1));
  }

  function teamColor(team) {
    return TEAM_COLORS[team] || '#9aa7bd';
  }

  function inBounds(st, x, y) {
    return x >= 0 && y >= 0 && x < st.map.w && y < st.map.h;
  }

  function tileAt(st, x, y) {
    if (!inBounds(st, x, y)) return 'wall';
    return st.map.tiles[y][x];
  }

  function blocked(st, x, y) {
    const t = tileAt(st, x, y);
    return t === 'wall' || t === 'crate';
  }

  function unitAt(st, x, y, ignoreId) {
    for (let i = 0; i < st.units.length; i++) {
      const u = st.units[i];
      if (u.alive && u.x === x && u.y === y && u.id !== ignoreId) return u;
    }
    return null;
  }

  function hasLOS(st, x0, y0, x1, y1) {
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
      if ((x !== x1 || y !== y1) && blocked(st, x, y)) return false;
    }
    return true;
  }

  function covered(st, x, y) {
    const dirs = TC.map.DIRS;
    for (let i = 0; i < dirs.length; i++) {
      if (tileAt(st, x + dirs[i][0], y + dirs[i][1]) === 'crate') return true;
    }
    return false;
  }

  /** 可移动格（四向 BFS，受移动力限制） */
  function reachable(st, unit) {
    const res = new Map();
    if (!unit || !unit.alive) return res;
    const start = U.key(unit.x, unit.y);
    const seen = new Set([start]);
    const q = [{ x: unit.x, y: unit.y, d: 0 }];

    while (q.length) {
      const cur = q.shift();
      if (cur.d >= unit.move) continue;
      for (let i = 0; i < 4; i++) {
        const nx = cur.x + TC.map.DIRS[i][0];
        const ny = cur.y + TC.map.DIRS[i][1];
        const k = U.key(nx, ny);
        if (seen.has(k)) continue;
        seen.add(k);
        if (!inBounds(st, nx, ny) || blocked(st, nx, ny)) continue;
        if (unitAt(st, nx, ny, unit.id)) continue;
        res.set(k, { x: nx, y: ny, dist: cur.d + 1 });
        q.push({ x: nx, y: ny, d: cur.d + 1 });
      }
    }
    return res;
  }

  function hitChance(st, att, def) {
    const dist = U.cheb(att.x, att.y, def.x, def.y);
    let p = att.weapon.acc;
    if (!att.weapon.melee) {
      p -= dist * 0.012;
      if (covered(st, def.x, def.y)) p -= 0.15;
    } else {
      p += 0.04;
    }
    return U.clamp(p, 0.30, 0.98);
  }

  function canAttack(st, att, def) {
    if (!att || !def || !att.alive || !def.alive) return false;
    if (att.team === def.team) return false;
    if (def.hidden) return false;
    const dist = U.cheb(att.x, att.y, def.x, def.y);
    if (dist > att.weapon.range) return false;
    if (!att.weapon.melee && !hasLOS(st, att.x, att.y, def.x, def.y)) return false;
    return true;
  }

  function pierceLine(st, att, def, maxLen) {
    const dx = def.x - att.x;
    const dy = def.y - att.y;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    if (!(adx === 0 || ady === 0 || adx === ady)) return [def];

    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    const out = [];
    for (let i = 1; i <= maxLen; i++) {
      const x = att.x + sx * i;
      const y = att.y + sy * i;
      if (!inBounds(st, x, y) || blocked(st, x, y)) break;
      const u = unitAt(st, x, y, att.id);
      if (u && u.alive && u.team !== att.team) out.push(u);
    }
    if (out.indexOf(def) < 0) out.push(def);
    return out;
  }

  function skillOf(unit) {
    return unit && unit.skill ? D.SKILLS[unit.skill] : null;
  }

  function teamsAlive(st) {
    const set = [];
    st.units.forEach(u => {
      if (u.alive && set.indexOf(u.team) < 0) set.push(u.team);
    });
    set.sort((a, b) => a - b);
    return set;
  }

  function addLog(st, msg, type) {
    st.log.push({ msg: msg, type: type || 'info' });
    if (st.log.length > 44) st.log.shift();
  }

  /* ---------------- 地图生成 ---------------- */

  function flood(tiles, sx, sy) {
    const seen = new Set([U.key(sx, sy)]);
    const q = [{ x: sx, y: sy }];
    while (q.length) {
      const c = q.shift();
      for (let i = 0; i < 4; i++) {
        const nx = c.x + TC.map.DIRS[i][0];
        const ny = c.y + TC.map.DIRS[i][1];
        if (nx <= 0 || ny <= 0 || nx >= W - 1 || ny >= H - 1) continue;
        if (tiles[ny][nx] !== 'floor') continue;
        const k = U.key(nx, ny);
        if (seen.has(k)) continue;
        seen.add(k);
        q.push({ x: nx, y: ny });
      }
    }
    return seen;
  }

  function emptyMap(spawns) {
    const tiles = [];
    for (let y = 0; y < H; y++) {
      const row = [];
      for (let x = 0; x < W; x++) {
        row.push((x === 0 || y === 0 || x === W - 1 || y === H - 1) ? 'wall' : 'floor');
      }
      tiles.push(row);
    }
    return { w: W, h: H, tiles: tiles, spawns: spawns.map(s => ({ x: s.x, y: s.y })) };
  }

  function genMap(mode) {
    const sp = SPAWNS[mode] || SPAWNS['1v1'];

    for (let attempt = 0; attempt < 200; attempt++) {
      const tiles = [];
      for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
          row.push((x === 0 || y === 0 || x === W - 1 || y === H - 1) ? 'wall' : 'floor');
        }
        tiles.push(row);
      }

      // 散落掩体箱
      const crates = 28 + U.randInt(0, 10);
      for (let i = 0; i < crates; i++) {
        const x = U.randInt(2, W - 3);
        const y = U.randInt(2, H - 3);
        if (tiles[y][x] === 'floor') tiles[y][x] = 'crate';
      }

      // 短墙，制造视线阻断
      for (let i = 0; i < 6; i++) {
        const vert = Math.random() < 0.5;
        const len = U.randInt(2, 4);
        const cx = U.randInt(5, W - 7);
        const cy = U.randInt(3, H - 4);
        for (let j = 0; j < len; j++) {
          const x = vert ? cx : cx + j;
          const y = vert ? cy + j : cy;
          if (x > 1 && x < W - 2 && y > 1 && y < H - 2 && tiles[y][x] === 'floor') {
            tiles[y][x] = 'wall';
          }
        }
      }

      // 出生点周围 3×3 清空
      sp.forEach(s => {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const x = s.x + dx;
            const y = s.y + dy;
            if (x > 0 && x < W - 1 && y > 0 && y < H - 1) tiles[y][x] = 'floor';
          }
        }
      });

      const comp = flood(tiles, sp[0].x, sp[0].y);
      let ok = comp.size >= Math.floor((W - 2) * (H - 2) * 0.5);
      for (let i = 1; ok && i < sp.length; i++) {
        if (!comp.has(U.key(sp[i].x, sp[i].y))) ok = false;
      }
      if (!ok) continue;

      return {
        w: W,
        h: H,
        tiles: tiles,
        spawns: sp.map(s => ({ x: s.x, y: s.y }))
      };
    }

    return emptyMap(sp);
  }

  /* ---------------- 单位 ---------------- */

  function makeUnit(player, index, spawn, agentId) {
    const a = D.AGENTS[agentId] || D.AGENTS[player.agents && player.agents[0]] || D.AGENTS.raven;
    const w = D.WEAPONS[a.weapon];
    const sk = D.SKILLS[a.skill];
    return {
      id: 'u' + index,
      pid: player.pid,
      team: player.team,
      cls: a.role,
      agentId: a.id,
      name: a.name,
      playerName: player.name,
      role: a.title,
      color: a.color,
      x: spawn.x,
      y: spawn.y,
      hp: a.maxHp,
      maxHp: a.maxHp,
      ap: a.maxAp,
      maxAp: a.maxAp,
      move: a.move,
      vision: a.vision,
      weapon: {
        name: w.name,
        range: w.range,
        dmg: w.dmg.slice(),
        acc: w.acc,
        color: w.color,
        melee: !!w.melee,
        shots: w.shots || 1,
        shotMul: w.shotMul || 1,
        pierce: w.pierce || 0,
        lunge: !!w.lunge
      },
      crit: a.crit,
      skill: a.skill,
      skillCd: 0,
      healCharges: sk && sk.charges ? sk.charges : 0,
      shield: 0,
      shieldTurns: 0,
      stimTurns: 0,
      stimAmp: 0,
      stimCrit: 0,
      markTurns: 0,
      markAmp: 0,
      aimed: false,
      hidden: false,
      alive: true
    };
  }

  function startMatch(players, mode) {
    if (!TC.net.isHost()) return false;
    const info = modeInfo(mode);
    const list = (players || []).slice(0, info.players);
    if (list.length !== info.players) return false;

    const per = info.perPlayer || 1;
    const teams = teamsFor(mode, list.length);
    const ps = list.map((p, i) => ({
      pid: p.pid,
      name: (p.name || '玩家').slice(0, 10),
      agent: D.AGENTS[p.agent] ? p.agent : 'raven',
      agents: [],
      team: teams[i]
    }));

    ps.forEach((p, i) => {
      const src = (list[i].agents && list[i].agents.length) ? list[i].agents : [p.agent];
      for (let k = 0; k < per; k++) {
        p.agents.push(D.AGENTS[src[k]] ? src[k] : 'raven');
      }
    });

    const map = genMap(mode);
    const units = [];
    ps.forEach((p, i) => {
      for (let k = 0; k < per; k++) {
        const spawn = map.spawns[i * per + k] || map.spawns[0];
        units.push(makeUnit(p, units.length, spawn, p.agents[k]));
      }
    });
    const order = teamsAlive({ units: units });

    const st = {
      v: 12,
      matchId: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      phase: 'battle',
      seq: 0,
      mode: mode,
      round: 1,
      turnOrder: order,
      turnTeam: order[0],
      players: ps,
      units: units,
      map: map,
      winner: null,
      log: [],
      ts: Date.now()
    };

    addLog(st, info.label + ' 开始 · ' + teamName(order[0]) + ' 先手', 'system');

    G.state = st;
    G.active = true;
    G.host = true;
    if (TC.pvpRender) TC.pvpRender.reset();
    if (TC.pvpUI) TC.pvpUI.enterBattle();
    publish();
    return true;
  }

  function publish() {
    if (!G.state) return;
    if (G.host) TC.net.publishState(G.state);
    if (TC.pvpUI) TC.pvpUI.onBattleState();
  }

  function commit() {
    const st = G.state;
    if (!st) return;
    st.seq = (st.seq || 0) + 1;
    st.ts = Date.now();
    publish();
  }

  function finish(st, teams) {
    if (st.phase === 'done') return;
    st.phase = 'done';
    st.winner = teams.length === 1 ? teams[0] : null;
    if (st.winner == null) addLog(st, '对局结束：平局', 'system');
    else addLog(st, '对局结束：' + teamName(st.winner) + ' 获胜', 'system');
  }

  function afterAction(st) {
    const teams = teamsAlive(st);
    if (teams.length <= 1) {
      finish(st, teams);
      return;
    }
    const current = st.units.filter(u => u.alive && u.team === st.turnTeam);
    if (!current.length) advance(st);
  }

  function advance(st) {
    const teams = teamsAlive(st);
    if (teams.length <= 1) {
      finish(st, teams);
      return;
    }
    const cur = teams.indexOf(st.turnTeam);
    let next = cur < 0 ? 0 : (cur + 1) % teams.length;
    if (next === 0) st.round += 1;

    st.turnOrder = teams;
    st.turnTeam = teams[next];
    st.units.forEach(u => {
      if (!u.alive || u.team !== st.turnTeam) return;
      u.ap = u.maxAp;
      u.skillCd = Math.max(0, u.skillCd - 1);
      if (u.shieldTurns > 0) {
        u.shieldTurns -= 1;
        if (u.shieldTurns <= 0) { u.shield = 0; u.shieldTurns = 0; }
      }
      if (u.stimTurns > 0) {
        u.stimTurns -= 1;
        if (u.stimTurns <= 0) { u.stimAmp = 0; u.stimCrit = 0; }
      }
      if (u.markTurns > 0) {
        u.markTurns -= 1;
        if (u.markTurns <= 0) u.markAmp = 0;
      }
    });
    addLog(st, '第 ' + st.round + ' 回合 · ' + teamName(st.turnTeam) + ' 行动', 'system');
  }

  /* ---------------- 伤害 ---------------- */

  function addShield(unit, amount, turns) {
    unit.shield = Math.max(0, (unit.shield || 0) + amount);
    unit.shieldTurns = Math.max(unit.shieldTurns || 0, turns || 1);
  }

  function dealDamage(st, att, target, raw, crit) {
    let dmg = raw;
    if (att.stimTurns > 0) dmg *= 1 + (att.stimAmp || 0);
    if (target.markTurns > 0) dmg *= 1 + (target.markAmp || 0);
    dmg = Math.max(1, Math.round(dmg));

    let rest = dmg;
    let absorbed = 0;
    if (target.shield > 0) {
      absorbed = Math.min(target.shield, rest);
      target.shield -= absorbed;
      rest -= absorbed;
      if (target.shield <= 0) {
        target.shield = 0;
        target.shieldTurns = 0;
      }
    }

    target.hp = Math.max(0, target.hp - rest);
    if (target.hp <= 0) target.alive = false;
    return { dmg: dmg, absorbed: absorbed, dead: !target.alive, crit: !!crit };
  }

  function rollCrit(unit) {
    let chance = unit.crit || 0;
    if (unit.stimTurns > 0) chance += unit.stimCrit || 0;
    return Math.random() < chance;
  }

  /* ---------------- 动作 ---------------- */

  function handleAction(pid, action) {
    if (!G.host || !G.active || !G.state || G.state.phase !== 'battle' || !action) return;
    const st = G.state;
    let unit = null;
    if (action.unitId) {
      unit = st.units.find(u => u.id === action.unitId && u.alive && u.pid === pid) || null;
    }
    if (!unit) unit = st.units.find(u => u.pid === pid && u.alive) || null;
    if (!unit || unit.team !== st.turnTeam) return;

    if (action.type === 'endTurn') {
      advance(st);
      commit();
      return;
    }

    if (action.type === 'move') {
      if (unit.ap < 1) return;
      const x = Math.round(action.x);
      const y = Math.round(action.y);
      const reach = reachable(st, unit);
      if (!reach.has(U.key(x, y))) return;
      unit.x = x;
      unit.y = y;
      unit.ap -= 1;
      unit.aimed = false;
      addLog(st, unit.name + ' 移动', 'muted');
      afterAction(st);
      commit();
      return;
    }

    if (action.type === 'attack') {
      if (unit.ap < 1) return;
      const target = st.units.find(u => u.id === action.targetId && u.alive);
      if (!canAttack(st, unit, target)) return;

      const force = unit.aimed;
      const ambush = !!unit.hidden;
      unit.aimed = false;
      if (ambush) unit.hidden = false;
      unit.ap -= 1;

      const pierce = unit.weapon.pierce || 0;
      const victims = pierce ? pierceLine(st, unit, target, pierce) : [target];
      const shots = Math.max(1, unit.weapon.shots || 1);
      const shotMul = unit.weapon.shotMul || 1;
      const perVictim = pierce ? 1 : shots;
      let hits = 0;
      let total = 0;
      let absorbed = 0;
      let killed = 0;
      let critAny = false;

      victims.forEach(v => {
        if (!v.alive) return;
        const chance = hitChance(st, unit, v);
        for (let i = 0; i < perVictim; i++) {
          if (!v.alive) break;
          if (!unit.weapon.melee && i > 0 && !hasLOS(st, unit.x, unit.y, v.x, v.y)) break;
          const hit = force || Math.random() < chance;
          if (!hit) continue;
          hits += 1;
          const crit = force || rollCrit(unit);
          if (crit) critAny = true;
          let raw = U.randInt(unit.weapon.dmg[0], unit.weapon.dmg[1]) * shotMul;
          if (crit) raw *= 1.7;
          if (ambush) raw *= 1.5;
          const out = dealDamage(st, unit, v, raw, crit);
          total += out.dmg;
          absorbed += out.absorbed;
          if (out.dead) killed += 1;
        }
      });

      if (!hits) {
        addLog(st, unit.name + ' 攻击 ' + target.name + ' 被闪避', 'muted');
      } else if (pierce && victims.length > 1) {
        let txt = unit.name + ' 贯穿 ' + hits + ' 名敌人' + (critAny ? '（暴击）' : '') + '，' + total + ' 伤害';
        if (ambush) txt += ' · 潜行突袭';
        if (absorbed > 0) txt += '（护盾吸收 ' + absorbed + '）';
        if (killed) txt += ' · 击倒 ' + killed;
        addLog(st, txt, killed ? 'warn' : 'info');
      } else {
        let txt = perVictim > 1
          ? unit.name + ' 连射 ' + hits + '/' + perVictim + ' 发' + (critAny ? '（暴击）' : '') + ' 命中 ' + target.name + '，' + total + ' 伤害'
          : unit.name + (critAny ? ' 暴击 ' : ' 命中 ') + target.name + '，' + total + ' 伤害';
        if (ambush) txt += ' · 潜行突袭';
        if (absorbed > 0) txt += '（护盾吸收 ' + absorbed + '）';
        if (killed) txt += ' · 击倒';
        addLog(st, txt, killed ? 'warn' : 'info');
      }

      // 骑兵突刺：击倒目标后向前踏入其格子
      if (unit.weapon.lunge && !target.alive) {
        const tx = target.x;
        const ty = target.y;
        if (inBounds(st, tx, ty) && !blocked(st, tx, ty) && !unitAt(st, tx, ty, unit.id)) {
          unit.x = tx;
          unit.y = ty;
          addLog(st, unit.name + ' 突刺前压，踏入目标位置', 'good');
        }
      }

      afterAction(st);
      commit();
      return;
    }

    if (action.type === 'skill') {
      useSkill(st, unit, action);
    }
  }

  function useSkill(st, unit, action) {
    const sk = skillOf(unit);
    if (!sk) return;
    if (unit.skillCd > 0 || unit.ap < sk.cost) return;
    if (sk.charges && unit.healCharges <= 0) return;

    if (sk.type === 'self') {
      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      if (sk.shield) {
        addShield(unit, sk.shield, sk.turns);
        addLog(st, unit.name + ' 展开护盾 +' + sk.shield, 'good');
      } else if (sk.hidden) {
        unit.hidden = true;
        addLog(st, unit.name + ' 进入潜行，敌方无法锁定', 'good');
      } else {
        unit.aimed = true;
        addLog(st, unit.name + ' 稳定瞄准：下一击必中且暴击', 'good');
      }
      afterAction(st);
      commit();
      return;
    }

    if (sk.type === 'terrain') {
      const x = Math.round(action.x);
      const y = Math.round(action.y);
      if (!inBounds(st, x, y)) return;
      if (U.cheb(unit.x, unit.y, x, y) > sk.range) return;
      if (!hasLOS(st, unit.x, unit.y, x, y)) return;

      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;

      let destroyed = 0;
      for (let dy = -sk.radius; dy <= sk.radius; dy++) {
        for (let dx = -sk.radius; dx <= sk.radius; dx++) {
          const tx = x + dx;
          const ty = y + dy;
          if (!inBounds(st, tx, ty)) continue;
          if (st.map.tiles[ty][tx] === 'crate') {
            st.map.tiles[ty][tx] = 'floor';
            destroyed += 1;
          }
        }
      }
      addLog(st, unit.name + ' ' + sk.name + '，炸毁 ' + destroyed + ' 处掩体', destroyed ? 'good' : 'muted');
      afterAction(st);
      commit();
      return;
    }

    if (sk.type === 'rally') {
      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      const allies = st.units.filter(v =>
        v.alive && v.team === unit.team && U.cheb(unit.x, unit.y, v.x, v.y) <= sk.range
      );
      allies.forEach(v => {
        const amount = Math.round(v.maxHp * sk.healPct);
        v.hp = Math.min(v.maxHp, v.hp + amount);
        v.ap = Math.min(v.maxAp, v.ap + sk.apGain);
      });
      addLog(st, unit.name + ' 生命共鸣：' + allies.length + ' 名队友回复并 +' + sk.apGain + ' AP', 'good');
      afterAction(st);
      commit();
      return;
    }

    if (sk.type === 'ground') {
      const x = Math.round(action.x);
      const y = Math.round(action.y);
      if (!inBounds(st, x, y)) return;
      if (U.cheb(unit.x, unit.y, x, y) > sk.range) return;
      if (!hasLOS(st, unit.x, unit.y, x, y)) return;

      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;

      const victims = st.units.filter(v =>
        v.alive && v.team !== unit.team && U.cheb(v.x, v.y, x, y) <= sk.radius
      );
      victims.forEach(v => {
        if (sk.apDrain) v.ap = Math.max(0, v.ap - sk.apDrain);
        const raw = U.randInt(unit.weapon.dmg[0], unit.weapon.dmg[1]) * sk.mul;
        const out = dealDamage(st, unit, v, raw, false);
        if (out.dead) addLog(st, v.name + ' 被 ' + sk.name + ' 击倒', 'warn');
      });
      addLog(st, unit.name + ' ' + sk.name + '，命中 ' + victims.length + ' 名敌人', victims.length ? 'good' : 'muted');
      afterAction(st);
      commit();
      return;
    }

    if (sk.type === 'blink') {
      const x = Math.round(action.x);
      const y = Math.round(action.y);
      if (!inBounds(st, x, y)) return;
      if (st.map.tiles[y][x] !== 'floor') return;
      if (unitAt(st, x, y, unit.id)) return;
      if (U.cheb(unit.x, unit.y, x, y) > sk.range) return;

      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;
      unit.x = x;
      unit.y = y;
      addLog(st, unit.name + ' 相位突进', 'good');
      afterAction(st);
      commit();
      return;
    }

    if (sk.type === 'enemy') {
      const x = Math.round(action.x);
      const y = Math.round(action.y);
      const target = st.units.find(v => v.alive && v.team !== unit.team && v.x === x && v.y === y);
      if (!target) return;
      if (U.cheb(unit.x, unit.y, x, y) > sk.range) return;
      if (!hasLOS(st, unit.x, unit.y, x, y)) return;

      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;

      if (sk.markAmp) {
        target.markTurns = sk.turns;
        target.markAmp = sk.markAmp;
        addLog(st, unit.name + ' 标记 ' + target.name + '：受伤 +' + U.pct(sk.markAmp), 'good');
      } else {
        const crit = rollCrit(unit);
        const raw = U.randInt(unit.weapon.dmg[0], unit.weapon.dmg[1]) * sk.mul * (crit ? 1.7 : 1);
        const out = dealDamage(st, unit, target, raw, crit);
        addLog(st, unit.name + ' ' + sk.name + ' ' + target.name + '，' + out.dmg + ' 伤害'
          + (out.dead ? ' · 击倒' : ''), out.dead ? 'warn' : 'good');
      }
      afterAction(st);
      commit();
      return;
    }

    if (sk.type === 'ally') {
      const x = Math.round(action.x);
      const y = Math.round(action.y);
      const target = st.units.find(v => v.alive && v.team === unit.team && v.x === x && v.y === y);
      if (!target) return;
      if (U.cheb(unit.x, unit.y, x, y) > sk.range) return;
      if (sk.healPct && target.hp >= target.maxHp) return;

      unit.ap -= sk.cost;
      unit.skillCd = sk.cd;

      if (sk.healPct) {
        unit.healCharges -= 1;
        const amount = Math.round(target.maxHp * sk.healPct);
        target.hp = Math.min(target.maxHp, target.hp + amount);
        addLog(st, unit.name + ' 治疗 ' + target.name + '，回复 ' + amount + ' 生命', 'good');
      } else if (sk.shield) {
        addShield(target, sk.shield, sk.turns);
        addLog(st, unit.name + ' 为 ' + target.name + ' 提供 ' + sk.shield + ' 点护盾', 'good');
      } else {
        target.stimTurns = sk.turns;
        target.stimAmp = sk.dmgAmp;
        target.stimCrit = sk.critAmp;
        addLog(st, unit.name + ' 强化 ' + target.name + '：伤害 +' + U.pct(sk.dmgAmp) + '、暴击 +' + U.pct(sk.critAmp), 'good');
      }

      afterAction(st);
      commit();
    }
  }

  function handleLocalAction(action) {
    handleAction(TC.net.pid, action);
  }

  function handleRemote(msg) {
    if (!G.host) return;
    if (!msg || !msg.pid || !msg.action) return;
    handleAction(msg.pid, msg.action);
  }

  function applySnapshot(snap) {
    if (!snap || !snap.units || !snap.map || !snap.players) return;
    const myPid = TC.net.pid;
    const inMatch = snap.players.some(p => p.pid === myPid);
    const changedMatch = !G.state || G.state.matchId !== snap.matchId;

    if (!inMatch && (!G.active || changedMatch)) return;
    if (G.active && G.state && snap.matchId === G.state.matchId && snap.seq <= (G.state.seq || 0)) return;

    G.state = snap;
    G.active = true;
    G.host = TC.net.isHost();

    if (changedMatch && TC.pvpRender) TC.pvpRender.reset();
    if (TC.pvpUI) {
      TC.pvpUI.enterBattle();
      TC.pvpUI.onBattleState();
    }
  }

  function tick() {
    if (!G.host || !G.active || !G.state || G.state.phase !== 'battle') return;
    const st = G.state;
    const now = Date.now();
    const pids = st.players.filter(p => p.team === st.turnTeam).map(p => p.pid);
    const online = pids.some(pid => {
      const p = TC.net.presenceOf(pid);
      return p && now - (p.ts || 0) < 90000;
    });
    if (online) return;

    addLog(st, teamName(st.turnTeam) + ' 无人响应，跳过回合', 'muted');
    advance(st);
    commit();
  }

  function reset() {
    G.state = null;
    G.active = false;
    G.host = false;
    if (TC.pvpRender) TC.pvpRender.reset();
  }

  return {
    MODES: MODES,
    TEAM_COLORS: TEAM_COLORS,
    TEAM_NAMES: TEAM_NAMES,
    modeInfo: modeInfo,
    teamsFor: teamsFor,
    teamName: teamName,
    teamColor: teamColor,
    reachable: reachable,
    canAttack: canAttack,
    hitChance: hitChance,
    hasLOS: hasLOS,
    covered: covered,
    skillOf: skillOf,
    startMatch: startMatch,
    handleLocalAction: handleLocalAction,
    handleRemote: handleRemote,
    applySnapshot: applySnapshot,
    tick: tick,
    reset: reset,
    get state() { return G.state; },
    get active() { return G.active; },
    get isHostSide() { return G.host; },
    get W() { return W; },
    get H() { return H; }
  };
})();

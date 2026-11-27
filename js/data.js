'use strict';

/* ============================================================
 * TACTIC CORE · 静态数据
 * 9 大职业 / 60 名特工 / 60 个独立技能 / 武器 / 敌人 / 改装
 * ============================================================ */

window.TC = window.TC || {};

TC.DATA = (() => {
  const TILE = 32;
  const MAP_W = 14;
  const MAP_H = 9;
  const AP_MAX = 2;

  // 武器：range 为切比雪夫距离，melee 为近战（无视掩体）
  // shots / shotMul：一次攻击连续打出多颗子弹，每颗单独判定命中
  const WEAPONS = {
    rifle:    { name: '脉冲步枪', range: 5, dmg: [20, 26], acc: 0.88, color: '#8fd3ff' },
    burst:    { name: '突击步枪', range: 5, dmg: [7, 10],  acc: 0.83, color: '#7ee0ff', shots: 3, shotMul: 1 },
    smg:      { name: '蜂鸟冲锋枪', range: 3, dmg: [8, 12], acc: 0.87, color: '#6ee7ff', shots: 2, shotMul: 1 },
    shotgun:  { name: '破门霰弹', range: 2, dmg: [10, 14], acc: 0.84, color: '#ff9f68', shots: 3, shotMul: 1 },
    bulwark:  { name: '破阵霰弹', range: 3, dmg: [28, 36], acc: 0.78, color: '#ff9f68' },
    dmr:      { name: '精确射手步枪', range: 6, dmg: [26, 34], acc: 0.93, color: '#ffd166' },
    longrail: { name: '长轨狙击', range: 9, dmg: [42, 56], acc: 0.95, color: '#e599f7', pierce: 9 },
    arcane:   { name: '奥术法杖', range: 5, dmg: [18, 24], acc: 0.95, color: '#b48cff' },
    knife:    { name: '战术短刀', range: 1, dmg: [26, 34], acc: 0.92, color: '#cddaea', melee: true },
    lance:    { name: '铁骑长矛', range: 1, dmg: [34, 44], acc: 0.88, color: '#c792ea', melee: true, pierce: 3, lunge: true },
    gl:       { name: '榴弹发射器', range: 4, dmg: [22, 30], acc: 0.74, color: '#ffb347' },
    carbine:  { name: '卡宾枪', range: 5, dmg: [16, 22], acc: 0.84, color: '#ffb86b' },
    pistol:   { name: '制式手枪', range: 4, dmg: [12, 16], acc: 0.85, color: '#b8e986' },
    needle:   { name: '麻醉针枪', range: 4, dmg: [10, 15], acc: 0.83, color: '#8ee6a8' },
    egun:     { name: '敌制步枪', range: 4, dmg: [10, 15], acc: 0.75, color: '#ff8a8a' },
    claw:     { name: '撕裂爪',   range: 1, dmg: [16, 22], acc: 0.90, color: '#ffa94d', melee: true },
    esnipe:   { name: '敌制狙击', range: 7, dmg: [20, 26], acc: 0.70, color: '#e599f7' },
    hammer:   { name: '重锤',     range: 1, dmg: [24, 32], acc: 0.85, color: '#ff6b6b', melee: true },
    blast:    { name: '震爆炮',   range: 7, dmg: [18, 24], acc: 0.80, color: '#ffd43b' }
  };

  /* ---------------- 职业定义 ---------------- */

  const CLASS_DEFS = [
    {
      id: 'infantry', name: '步兵', color: '#5aa9ff',
      desc: '重甲近战步兵，手持短刀，攻距 1，靠高生命顶住阵线。',
      names: ['磐石', '长枪', '铁砧', '老兵', '方阵', '守卫', '壁垒'],
      prefix: 'inf', weapons: ['knife', 'knife', 'knife'],
      hp: 118, hpStep: 5, weight: 26, vision: 2.5, moves: [3, 4], crit: 0.06,
      priceBase: 240, priceStep: 60, skills: ['steady', 'brace', 'bayonet'], starter: true
    },
    {
      id: 'assault', name: '突击', color: '#ff9f68',
      desc: '连发步枪一次打出多颗子弹，单发伤害低但压制力强。',
      names: ['雷恩', '火舌', '疾风', '破晓', '蜂群', '短刃', '脉冲'],
      ids: ['raven', 'asl2', 'asl3', 'asl4', 'asl5', 'asl6', 'asl7'],
      weapons: ['burst', 'burst', 'smg'],
      hp: 100, hpStep: 4, weight: 20, vision: 3, moves: [4, 5], crit: 0.08,
      priceBase: 260, priceStep: 60, skills: ['frag', 'rush', 'suppress'], starter: true
    },
    {
      id: 'scout', name: '侦察', color: '#6ee7ff',
      desc: '轻装侦察兵，手持短刀，攻距 1；负重最低，行动点最多。',
      names: ['游隼', '影子', '轻羽', '鹰眼', '风铃', '夜莺', '探针'],
      prefix: 'sct', weapons: ['knife', 'knife', 'knife'],
      hp: 85, hpStep: 3, weight: 14, vision: 5, moves: [5, 4, 5], crit: 0.10,
      priceBase: 280, priceStep: 60, skills: ['cloak', 'recon', 'dash'], starter: true
    },
    {
      id: 'shotgun', name: '霰弹', color: '#ffb347',
      desc: '近距离一次喷射多颗弹丸，贴脸爆发最高。',
      names: ['破门', '轰响', '铁砂', '暴雨', '碎石', '咆哮', '火花'],
      prefix: 'sgn', weapons: ['shotgun', 'shotgun', 'bulwark'],
      hp: 125, hpStep: 5, weight: 28, vision: 2.5, moves: [3, 3, 4], crit: 0.07,
      priceBase: 300, priceStep: 70, skills: ['slug', 'guard', 'blastOff'], starter: true
    },
    {
      id: 'sniper', name: '狙击', color: '#ffd166',
      desc: '超远射程，子弹可贯穿一条线上的多个敌人，能潜伏隐藏。',
      names: ['隼', '幽灵', '白鸦', '静默', '长弓', '星落', '冷光'],
      ids: ['falcon', 'snp2', 'snp3', 'snp4', 'snp5', 'snp6', 'snp7'],
      weapons: ['longrail', 'longrail', 'dmr'],
      hp: 72, hpStep: 4, weight: 16, vision: 6, moves: [3, 4], crit: 0.15,
      priceBase: 520, priceStep: 90, skills: ['aim', 'hide', 'snipe']
    },
    {
      id: 'medic', name: '医疗', color: '#8ee6a8',
      desc: '治疗、护盾与强化队友，队伍的续航核心。',
      names: ['白露', '织命', '庇护', '星火', '银针', '晨雾', '安魂'],
      ids: ['dew', 'med2', 'med3', 'med4', 'med5', 'med6', 'med7'],
      weapons: ['pistol', 'needle', 'pistol'],
      hp: 90, hpStep: 4, weight: 18, vision: 3, moves: [3, 4], crit: 0.06,
      priceBase: 320, priceStep: 70, skills: ['heal', 'barrier', 'stim']
    },
    {
      id: 'lancer', name: '矛骑', color: '#c792ea',
      desc: '攻击时向前突刺，长矛可穿透一条线上的多个敌人。',
      names: ['铁骑', '长槊', '冲锋', '破阵', '狂风', '铁蹄'],
      prefix: 'lnc', weapons: ['lance', 'lance', 'lance'],
      hp: 115, hpStep: 6, weight: 24, vision: 3, moves: [4, 5], crit: 0.09,
      priceBase: 420, priceStep: 80, skills: ['charge', 'pierce', 'brace2']
    },
    {
      id: 'mage', name: '法师', color: '#b48cff',
      desc: '奥术范围伤害与霜缚控场，身板较脆。',
      names: ['星尘', '秘银', '霜语', '焰心', '虚空', '符文'],
      prefix: 'mag', weapons: ['arcane', 'arcane', 'dmr'],
      hp: 78, hpStep: 4, weight: 16, vision: 3, moves: [3, 4], crit: 0.11,
      priceBase: 560, priceStep: 90, skills: ['arcane', 'frost', 'ward']
    },
    {
      id: 'demo', name: '爆破', color: '#ff6b6b',
      desc: '每回合可用 2 AP 炸开一片掩体障碍，也能造成范围伤害。',
      names: ['雷暴', '坑道', '火柴', '硝烟', '震源', '拆迁'],
      prefix: 'dem', weapons: ['gl', 'gl', 'carbine'],
      hp: 110, hpStep: 5, weight: 25, vision: 2.5, moves: [3, 3, 4], crit: 0.07,
      priceBase: 380, priceStep: 80, skills: ['demolish', 'grenade', 'shockmine']
    }
  ];

  /* ---------------- 技能模板 ---------------- */

  const SKILL_TPL = {
    steady:    { name: '横扫斩', type: 'ground', cost: 2, cd: 2, range: 2, radius: 1, mul: 0.70, apDrain: 1 },
    brace:     { name: '防御姿态', type: 'self', cost: 1, cd: 3, shield: 40, turns: 2 },
    bayonet:   { name: '刺刀冲锋', type: 'blink', cost: 1, cd: 2, range: 3 },

    frag:      { name: '破片手雷', type: 'ground', cost: 2, cd: 2, range: 4, radius: 1, mul: 0.95 },
    rush:      { name: '战术突进', type: 'blink', cost: 1, cd: 2, range: 4 },
    suppress:  { name: '火力压制', type: 'ground', cost: 2, cd: 2, range: 5, radius: 1, mul: 0.50, apDrain: 1 },

    cloak:     { name: '隐蔽潜行', type: 'self', cost: 1, cd: 3, hidden: true },
    recon:     { name: '战术侦察', type: 'enemy', cost: 1, cd: 2, range: 7, markAmp: 0.25, turns: 2 },
    dash:      { name: '相位突进', type: 'blink', cost: 1, cd: 2, range: 4 },

    slug:      { name: '独头弹', type: 'enemy', cost: 2, cd: 2, range: 3, mul: 1.60 },
    guard:     { name: '抵肩防御', type: 'self', cost: 1, cd: 3, shield: 45, turns: 2 },
    blastOff:  { name: '震爆推射', type: 'ground', cost: 2, cd: 2, range: 3, radius: 1, mul: 0.85 },

    aim:       { name: '稳定瞄准', type: 'self', cost: 1, cd: 2 },
    hide:      { name: '伪装潜伏', type: 'self', cost: 1, cd: 3, hidden: true },
    snipe:     { name: '死神点名', type: 'enemy', cost: 2, cd: 3, range: 9, mul: 1.70 },

    heal:      { name: '战地急救', type: 'ally', cost: 1, cd: 1, range: 3, healPct: 0.35, charges: 2 },
    barrier:   { name: '守护屏障', type: 'ally', cost: 1, cd: 3, range: 3, shield: 50, turns: 2 },
    stim:      { name: '超载兴奋剂', type: 'ally', cost: 1, cd: 3, range: 3, dmgAmp: 0.30, critAmp: 0.08, turns: 2 },

    charge:    { name: '铁骑冲锋', type: 'blink', cost: 1, cd: 2, range: 3 },
    pierce:    { name: '贯穿突刺', type: 'ground', cost: 2, cd: 2, range: 2, radius: 1, mul: 1.15 },
    brace2:    { name: '架矛防御', type: 'self', cost: 1, cd: 3, shield: 45, turns: 2 },

    arcane:    { name: '奥术爆发', type: 'ground', cost: 2, cd: 2, range: 5, radius: 1, mul: 1.00 },
    frost:     { name: '霜缚', type: 'ground', cost: 2, cd: 2, range: 5, radius: 1, mul: 0.55, apDrain: 1 },
    ward:      { name: '符文护盾', type: 'ally', cost: 1, cd: 3, range: 3, shield: 55, turns: 2 },

    demolish:  { name: '定向爆破', type: 'terrain', cost: 2, cd: 0, range: 3, radius: 1 },
    grenade:   { name: '高爆榴弹', type: 'ground', cost: 2, cd: 3, range: 4, radius: 1, mul: 1.20 },
    shockmine: { name: '震荡雷', type: 'ground', cost: 2, cd: 3, range: 3, radius: 1, mul: 0.80, apDrain: 1 }
  };

  const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ'];

  /* ---------------- 生成 60 名特工 ---------------- */

  const ROLES = {};
  const AGENTS = {};
  const AGENT_LIST = [];
  const SKILLS = {};
  const STARTER_AGENTS = ['inf1', 'raven', 'sct1', 'sgn1'];

  const usedHp = new Set();
  const usedCrit = new Set();
  const usedDmg = new Set();

  function pct(v) { return Math.round(v * 100) + '%'; }

  function mixHex(hex, to, t) {
    function parse(h) {
      const s = h.replace('#', '');
      return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
    }
    const a = parse(hex);
    const b = parse(to);
    const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
    return '#' + c.map(v => ('0' + Math.max(0, Math.min(255, v)).toString(16)).slice(-2)).join('');
  }

  function uniqueHp(v) {
    let n = Math.max(60, Math.round(v));
    while (usedHp.has(n)) n += 1;
    usedHp.add(n);
    return n;
  }

  function uniqueCrit(v) {
    let c = Math.round(v * 1000) / 1000;
    while (usedCrit.has(c)) c = Math.round((c + 0.003) * 1000) / 1000;
    usedCrit.add(c);
    return c;
  }

  function uniqueDmg(a, b) {
    let lo = Math.max(4, Math.round(a));
    let hi = Math.max(lo + 3, Math.round(b));
    while (usedDmg.has(lo + '-' + hi)) { lo += 1; hi += 1; }
    usedDmg.add(lo + '-' + hi);
    return [lo, hi];
  }

  function describe(s) {
    if (s.type === 'terrain') {
      return '炸毁半径 ' + s.radius + ' 内的掩体障碍，射程 ' + s.range + '，每回合可用';
    }
    if (s.type === 'ground') {
      let t = '半径 ' + s.radius + ' 区域造成 ' + pct(s.mul) + ' 伤害';
      if (s.apDrain) t += '，削减目标 ' + s.apDrain + ' AP';
      return t + '，射程 ' + s.range;
    }
    if (s.type === 'enemy') {
      if (s.markAmp) return '标记射程 ' + s.range + ' 内敌人，其受伤 +' + pct(s.markAmp) + '，持续 ' + s.turns + ' 回合';
      return '射程 ' + s.range + '，' + pct(s.mul) + ' 伤害，必定命中';
    }
    if (s.type === 'ally') {
      if (s.healPct) return '治疗友军 ' + pct(s.healPct) + ' 最大生命，每场 ' + s.charges + ' 次';
      if (s.shield) return '为友军提供 ' + s.shield + ' 点护盾，持续 ' + s.turns + ' 回合';
      return '友军伤害 +' + pct(s.dmgAmp) + '、暴击 +' + pct(s.critAmp) + '，持续 ' + s.turns + ' 回合';
    }
    if (s.type === 'rally') {
      return s.range + ' 格内友军回复 ' + pct(s.healPct) + ' 生命并 +' + s.apGain + ' AP';
    }
    if (s.type === 'blink') {
      return '闪现至 ' + s.range + ' 格内空地，无视路径阻挡';
    }
    if (s.hidden) return '进入潜行，敌方无法锁定，下次攻击 +50% 伤害';
    if (s.shield) return '获得 ' + s.shield + ' 点护盾，持续 ' + s.turns + ' 回合';
    return '下一次攻击必定命中并暴击';
  }

  function makeSkill(clsId, tplId, tpl, tier) {
    const factor = 1 + tier * 0.06;
    const s = {
      id: clsId + '_' + tplId + '_' + (tier + 1),
      name: tpl.name + ' ' + ROMAN[tier],
      type: tpl.type,
      cost: tpl.cost,
      cd: tpl.cd,
      cls: clsId
    };
    ['range', 'radius', 'apDrain', 'turns', 'charges', 'apGain', 'hidden', 'mul',
      'healPct', 'shield', 'dmgAmp', 'critAmp', 'markAmp'].forEach(k => {
      if (tpl[k] != null) s[k] = tpl[k];
    });

    if (s.mul) s.mul = Math.round(s.mul * factor * 100) / 100;
    if (s.healPct) s.healPct = Math.round(Math.min(0.6, s.healPct * factor) * 100) / 100;
    if (s.shield) s.shield = Math.round(s.shield * factor);
    if (s.markAmp) s.markAmp = Math.round(s.markAmp * factor * 100) / 100;
    if (s.dmgAmp) s.dmgAmp = Math.round(s.dmgAmp * factor * 100) / 100;
    if (s.critAmp) s.critAmp = Math.round(s.critAmp * factor * 100) / 100;

    if (s.type === 'terrain') s.cd = 0;
    s.desc = describe(s);
    return s;
  }

  CLASS_DEFS.forEach(c => {
    ROLES[c.id] = { id: c.id, name: c.name, color: c.color };
    const ids = c.ids || c.names.map((_, i) => c.prefix + (i + 1));

    c.names.forEach((name, i) => {
      const id = ids[i];
      const base = WEAPONS[c.weapons[i % c.weapons.length]];
      const wkey = 'w_' + id;
      WEAPONS[wkey] = {
        name: base.name,
        range: base.range,
        dmg: uniqueDmg(base.dmg[0] + Math.floor(i / 2), base.dmg[1] + i),
        acc: base.acc,
        color: base.color,
        melee: !!base.melee,
        shots: base.shots,
        shotMul: base.shotMul,
        pierce: base.pierce,
        lunge: base.lunge
      };

      const tplId = c.skills[i % c.skills.length];
      const skill = makeSkill(c.id, tplId, SKILL_TPL[tplId], i);
      SKILLS[skill.id] = skill;

      const starter = !!c.starter && i === 0;
      AGENTS[id] = {
        id: id,
        name: name,
        role: c.id,
        title: c.name,
        color: i === 0 ? c.color : mixHex(c.color, i % 2 ? '#ffffff' : '#000000', 0.06 * i),
        maxHp: uniqueHp(c.hp + i * c.hpStep),
        maxAp: c.weight <= 15 ? 4 : (c.weight <= 23 ? 3 : 2),
        weight: c.weight,
        vision: c.vision,
        move: c.moves[i % c.moves.length],
        crit: uniqueCrit(c.crit + i * 0.01),
        weapon: wkey,
        skill: skill.id,
        price: starter ? 0 : c.priceBase + i * c.priceStep,
        starter: starter,
        blurb: c.desc
      };
      AGENT_LIST.push(id);
    });
  });

  /* ---------------- 敌人 ---------------- */

  const ENEMY_TYPES = {
    grunt:    { id: 'grunt',    name: '步兵',     hp: 60,  move: 3, weapon: 'egun',   color: '#ff7b7b', weight: 40 },
    runner:   { id: 'runner',   name: '突袭者', hp: 50,  move: 5, weapon: 'claw',   color: '#ffa94d', weight: 25 },
    marksman: { id: 'marksman', name: '敌方狙击', hp: 55,  move: 2, weapon: 'esnipe', color: '#e599f7', weight: 18 },
    brute:    { id: 'brute',    name: '重装',     hp: 130, move: 2, weapon: 'hammer', color: '#d64545', weight: 17 },
    warden:   { id: 'warden',   name: '典狱长',   hp: 260, move: 2, weapon: 'blast',  color: '#ffd43b', boss: true }
  };

  // 每关结束三选一
  const UPGRADES = [
    { id: 'ammo',  name: '强化弹药', icon: '▮', desc: '全队伤害 +12%',                   mods: { dmg: 0.12 } },
    { id: 'armor', name: '战术护甲', icon: '▣', desc: '全队最大生命 +18，并立刻回复 18', mods: { hp: 18 }, healNow: 18 },
    { id: 'acc',   name: '精准校准', icon: '◎', desc: '全队命中率 +5%',                 mods: { acc: 0.05 } },
    { id: 'move',  name: '快速突进', icon: '»', desc: '全队移动力 +1',                   mods: { move: 1 } },
    { id: 'med',   name: '战地医疗', icon: '✚', desc: '治疗量 +25%，急救次数 +1',        mods: { heal: 0.25, healCharge: 1 } },
    { id: 'crit',  name: '致命打击', icon: '✦', desc: '暴击率 +8%，暴击伤害 +20%',       mods: { crit: 0.08, critDmg: 0.2 } },
    { id: 'plate', name: '反应装甲', icon: '▤', desc: '受到的伤害 -10%',                 mods: { taken: -0.10 } },
    { id: 'range', name: '弹药改良', icon: '→', desc: '武器射程 +1',                     mods: { range: 1 } }
  ];

  const MODS_BASE = {
    dmg: 0, hp: 0, acc: 0, move: 0, heal: 0, healCharge: 0,
    crit: 0, critDmg: 0, taken: 0, range: 0
  };

  return {
    TILE, MAP_W, MAP_H, AP_MAX, WEAPONS, ROLES,
    AGENTS, AGENT_LIST, STARTER_AGENTS, SKILLS, ENEMY_TYPES, UPGRADES, MODS_BASE
  };
})();

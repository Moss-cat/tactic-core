'use strict';

/* ============================================================
 * TACTIC CORE · DOM 界面 / 输入 / HUD
 * ============================================================ */

TC.ui = (() => {
  const D = TC.DATA;
  const U = TC.util;
  const S = () => TC.state;

  const MUTE_KEY = 'tc_mute_v1';
  let el = {};
  let canvas = null;
  let upgradeLocked = false;
  let shopMsg = '';

  function $(id) { return document.getElementById(id); }

  function init() {
    el = {
      title: $('screen-title'),
      battle: $('screen-battle'),
      btnNew: $('btn-new'),
      btnContinue: $('btn-continue'),
      saveNote: $('save-note'),
      titleCredits: $('title-credits'),
      btnShop: $('btn-shop'),
      btnReset: $('btn-reset'),
      shop: $('screen-shop'),
      shopBack: $('shop-back'),
      shopCredits: $('shop-credits'),
      shopGrid: $('shop-grid'),
      shopHint: $('shop-hint'),
      squadSlots: $('squad-slots'),
      squadCount: $('squad-count'),
      hudMission: $('hud-mission'),
      hudTurn: $('hud-turn'),
      hudHostiles: $('hud-hostiles'),
      btnMute: $('btn-mute'),
      btnQuit: $('btn-quit'),
      squad: $('squad'),
      log: $('log'),
      btnEndTurn: $('btn-end-turn'),
      hint: $('hint'),
      overlayUpgrade: $('overlay-upgrade'),
      upgradeCards: $('upgrade-cards'),
      rewardLine: $('reward-line'),
      overlayEnd: $('overlay-end'),
      endTitle: $('end-title'),
      endDesc: $('end-desc'),
      btnRetry: $('btn-retry'),
      btnHome: $('btn-home'),
      canvas: $('game')
    };
    canvas = el.canvas;

    bindTitle();
    bindBattle();
    bindCanvas();
    bindKeyboard();

    // 音效偏好
    let muted = false;
    try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { /* 忽略 */ }
    TC.audio.setMuted(muted);
    updateMuteButton();

    refreshTitle();
    setHint('点击队员开始行动');
  }

  /* ---------------- 标题 ---------------- */

  function bindTitle() {
    el.btnNew.addEventListener('click', () => {
      TC.audio.resume();
      if (TC.save.exists()) {
        const ok = window.confirm('开始新任务会覆盖现有存档，确定吗？');
        if (!ok) return;
      }
      TC.game.newGame();
    });

    el.btnContinue.addEventListener('click', () => {
      TC.audio.resume();
      TC.game.continueGame();
    });

    el.btnShop.addEventListener('click', () => {
      TC.audio.click();
      openShop();
    });

    el.btnReset.addEventListener('click', () => {
      const ok = window.confirm('清除账号会删除全部信用点、已购买特工、编队与战役存档，且无法恢复。确定清除吗？');
      if (!ok) return;
      TC.audio.click();
      TC.meta.reset();
      TC.save.clear();
      S().squadHp = {};
      shopMsg = '';
      refreshTitle();
    });

    el.shopBack.addEventListener('click', () => {
      TC.audio.click();
      TC.ui.showScreen('title');
    });
  }

  function refreshTitle() {
    const save = TC.save.read();
    const owned = TC.meta.owned().length;
    const squad = TC.meta.squad().length;
    const total = TC.DATA.AGENT_LIST.length;

    el.titleCredits.textContent = '信用点 ' + TC.meta.credits
      + ' · 已拥有 ' + owned + ' / ' + total + ' · 编队 ' + squad + ' / 3';
    el.btnNew.disabled = !TC.meta.squadReady();

    if (save) {
      el.btnContinue.disabled = false;
      el.btnContinue.textContent = '继续存档 · M' + String(save.mission || 1).padStart(2, '0');
      const ups = Array.isArray(save.upgrades) ? save.upgrades.length : 0;
      el.saveNote.textContent = '存档 MISSION ' + String(save.mission || 1).padStart(2, '0') + ' · 已获得改装 ' + ups + ' 项';
    } else {
      el.btnContinue.disabled = true;
      el.btnContinue.textContent = '继续存档';
      el.saveNote.textContent = '暂无存档，将从 MISSION 01 开始';
    }

    if (!TC.meta.squadReady()) {
      el.saveNote.textContent = '编队需要 3 名特工，请先进入「特工中心」完成编队';
    }
  }

  /* ---------------- 特工中心 ---------------- */

  function openShop() {
    shopMsg = '';
    showScreen('shop');
    renderShop();
  }

  function renderShop() {
    const D = TC.DATA;
    const credits = TC.meta.credits;
    const owned = TC.meta.owned();
    const squad = TC.meta.squad();

    el.shopCredits.textContent = String(credits);
    el.squadCount.textContent = squad.length + ' / 3';
    el.shopHint.textContent = shopMsg
      || (squad.length === 3
        ? '编队已就绪，可以返回标题开始任务。'
        : '任务需要 3 名特工，点击已拥有特工即可编入编队。');

    // 编队槽
    el.squadSlots.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const id = squad[i];
      const agent = id ? D.AGENTS[id] : null;
      const slot = document.createElement('div');
      slot.className = 'squad-slot' + (agent ? ' filled' : '');
      if (agent) {
        slot.style.setProperty('--ac', agent.color);
        slot.innerHTML = '<span class="ss-name" style="color:' + agent.color + '">' + agent.name + '</span>'
          + '<span class="ss-meta">' + D.ROLES[agent.role].name + ' · ' + agent.title + '</span>';
        slot.title = '点击移出编队';
        slot.addEventListener('click', () => {
          const r = TC.meta.toggleSquad(agent.id);
          shopMsg = r.msg;
          TC.audio.click();
          renderShop();
        });
      } else {
        slot.innerHTML = '<span class="ss-empty">空位 · 从下方编入</span>';
      }
      el.squadSlots.appendChild(slot);
    }

    // 特工卡片
    el.shopGrid.innerHTML = '';
    D.AGENT_LIST.forEach(id => {
      const a = D.AGENTS[id];
      const sk = D.SKILLS[a.skill];
      const w = D.WEAPONS[a.weapon];
      const isOwned = owned.indexOf(id) >= 0;
      const inSquad = squad.indexOf(id) >= 0;

      const card = document.createElement('div');
      card.className = 'agent-card' + (isOwned ? ' owned' : '') + (inSquad ? ' in-squad' : '');
      card.style.setProperty('--ac', a.color);

      card.innerHTML =
        '<div class="agent-head">' +
          '<span class="agent-name" style="color:' + a.color + '">' + a.name + '</span>' +
          '<span class="agent-role">' + D.ROLES[a.role].name + ' · 负重 ' + a.weight + ' · 视野 ' + a.vision + '</span>' +
          '<span class="agent-price">' + (isOwned ? (inSquad ? '已编入' : '已拥有') : (a.price + ' CR')) + '</span>' +
        '</div>' +
        '<p class="agent-blurb">' + a.blurb + '</p>' +
        '<div class="agent-stats">' +
          '<div class="agent-stat"><b>' + a.maxHp + '</b><span>生命</span></div>' +
          '<div class="agent-stat"><b>' + a.maxAp + '</b><span>行动点</span></div>' +
          '<div class="agent-stat"><b>' + a.move + '</b><span>移动</span></div>' +
          '<div class="agent-stat"><b>' + w.dmg[0] + '-' + w.dmg[1] + '</b><span>伤害</span></div>' +
          '<div class="agent-stat"><b>' + Math.round(a.crit * 100) + '%</b><span>暴击</span></div>' +
          '<div class="agent-stat"><b>' + w.range + '</b><span>射程</span></div>' +
        '</div>' +
        '<div class="agent-skill"><b>' + sk.name + '</b> · ' + sk.cost + ' AP · CD ' + sk.cd +
          (sk.charges ? ' · ' + sk.charges + ' 次' : '') + '<br>' + sk.desc + '</div>' +
        '<div class="agent-actions"></div>';

      const actions = card.querySelector('.agent-actions');

      if (!isOwned) {
        const buy = document.createElement('button');
        buy.type = 'button';
        buy.className = 'btn primary';
        buy.textContent = '购买 · ' + a.price;
        buy.disabled = credits < a.price;
        buy.title = credits < a.price ? '信用点不足' : '购买 ' + a.name;
        buy.addEventListener('click', () => {
          const r = TC.meta.buy(id);
          shopMsg = r.msg;
          if (r.ok) TC.audio.win(); else TC.audio.miss();
          renderShop();
          refreshTitle();
        });
        actions.appendChild(buy);
      } else {
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'btn ' + (inSquad ? 'squad-btn' : 'owned-btn');
        toggle.textContent = inSquad ? '移出编队' : '编入编队';
        toggle.disabled = !inSquad && squad.length >= 3;
        if (toggle.disabled) toggle.title = '编队已满，请先移出一名';
        toggle.addEventListener('click', () => {
          const r = TC.meta.toggleSquad(id);
          shopMsg = r.msg;
          TC.audio.click();
          renderShop();
        });
        actions.appendChild(toggle);
      }

      el.shopGrid.appendChild(card);
    });
  }

  function showScreen(name) {
    S().screen = name;
    el.title.classList.toggle('active', name === 'title');
    el.battle.classList.toggle('active', name === 'battle');
    if (el.shop) el.shop.classList.toggle('active', name === 'shop');
    const pvpLobby = document.getElementById('screen-pvp');
    const pvpBattle = document.getElementById('screen-pvp-battle');
    if (pvpLobby) pvpLobby.classList.toggle('active', name === 'pvp');
    if (pvpBattle) pvpBattle.classList.toggle('active', name === 'pvp-battle');
    if (name === 'title') refreshTitle();
  }

  /* ---------------- 战斗按钮 ---------------- */

  function bindBattle() {
    el.btnEndTurn.addEventListener('click', () => {
      TC.audio.click();
      TC.combat.endPlayerTurn();
    });

    el.btnMute.addEventListener('click', () => {
      const muted = TC.audio.toggle();
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* 忽略 */ }
      updateMuteButton();
      TC.audio.click();
    });

    el.btnQuit.addEventListener('click', () => {
      const ok = window.confirm('退出当前任务？本关未保存的进度会丢失。');
      if (!ok) return;
      TC.audio.click();
      TC.game.home();
    });

    el.btnRetry.addEventListener('click', () => {
      TC.audio.click();
      TC.combat.retryMission();
    });

    el.btnHome.addEventListener('click', () => {
      TC.audio.click();
      TC.game.home();
    });
  }

  function updateMuteButton() {
    const muted = TC.audio.isMuted();
    el.btnMute.classList.toggle('off', muted);
    el.btnMute.title = muted ? '音效已关闭' : '音效开启';
  }

  /* ---------------- Canvas 输入 ---------------- */

  function toTile(ev) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const x = Math.floor((ev.clientX - r.left) / r.width * canvas.width / D.TILE);
    const y = Math.floor((ev.clientY - r.top) / r.height * canvas.height / D.TILE);
    if (!TC.map.inBounds(x, y)) return null;
    return { x, y };
  }

  function bindCanvas() {
    canvas.addEventListener('click', ev => {
      const s = S();
      if (s.screen !== 'battle' || s.busy || s.ended || s.phase !== 'player') return;
      const p = toTile(ev);
      if (!p) return;

      const x = p.x;
      const y = p.y;
      const sel = s.selectedId ? TC.combat.unitById(s.selectedId) : null;
      const target = s.units.find(u => u.alive && u.x === x && u.y === y) || null;

      if (s.mode === 'skill' && sel) {
        TC.combat.useSkillAt(sel, x, y);
        return;
      }

      if (sel && target && target.side === 'enemy') {
        TC.combat.playerAttack(sel, target);
        return;
      }

      if (sel && target && target.side === 'player' && target.id !== sel.id) {
        selectUnit(target);
        return;
      }

      if (sel && !target && TC.map.reachable(sel).has(U.key(x, y))) {
        TC.combat.playerMove(sel, x, y);
        return;
      }

      if (target && target.side === 'player') {
        selectUnit(target);
        return;
      }

      // 点空地：取消选择
      s.selectedId = null;
      s.mode = 'idle';
      s.activeSkill = null;
      refresh();
      setHint('点击队员开始行动');
    });

    canvas.addEventListener('mousemove', ev => {
      const s = S();
      const p = toTile(ev);
      if (!p) {
        s.hover = { x: -1, y: -1 };
        return;
      }
      s.hover = p;
      if (s.screen !== 'battle' || s.ended) return;
      hoverHint(p);
    });

    canvas.addEventListener('mouseleave', () => {
      S().hover = { x: -1, y: -1 };
      const s = S();
      if (s.screen !== 'battle' || s.ended) return;
      if (s.mode === 'skill') return;
      setHint(s.selectedId ? '点击蓝色格移动，或点击敌人攻击' : '点击队员开始行动');
    });
  }

  function hoverHint(p) {
    const s = S();
    const sel = s.selectedId ? TC.combat.unitById(s.selectedId) : null;
    const u = s.units.find(v => v.alive && v.x === p.x && v.y === p.y) || null;

    if (s.mode === 'skill') {
      const sk = sel ? TC.combat.skillOf(sel) : null;
      if (!sk) return;
      if (sk.type === 'ground') setHint('选择区域：半径 ' + sk.radius + '，射程 ' + sk.range);
      else if (sk.type === 'terrain') setHint('选择爆破点：半径 ' + sk.radius + '，射程 ' + sk.range);
      else if (sk.type === 'blink') setHint('选择 ' + sk.range + ' 格内的空地闪现');
      else if (sk.type === 'enemy') setHint('选择射程 ' + sk.range + ' 格内的敌人');
      else if (sk.healPct) setHint('选择 ' + sk.range + ' 格内的友军进行治疗');
      else setHint('选择 ' + sk.range + ' 格内的友军施放技能');
      return;
    }

    if (!u) {
      setHint(sel ? '点击蓝色格移动，或点击敌人攻击' : '点击队员开始行动');
      return;
    }

    const covered = TC.map.covered(u.x, u.y) ? ' · 掩体' : '';

    if (u.side === 'enemy') {
      let txt = u.name + ' · HP ' + u.hp + '/' + u.maxHp + covered;
      if (sel) {
        if (TC.combat.canAttack(sel, u)) {
          txt += ' · 命中率 ' + U.pct(TC.combat.hitChance(sel, u));
        } else {
          txt += ' · 超出射程 / 无视线';
        }
      }
      setHint(txt);
      return;
    }

    let txt = u.name + ' · HP ' + u.hp + '/' + u.maxHp + ' · AP ' + u.ap + '/' + u.maxAp;
    if (u.shield > 0) txt += ' · 护盾 ' + u.shield;
    if (u.shieldTurns > 0) txt += ' (' + u.shieldTurns + '回合)';
    if (u.aimed) txt += ' · 瞄准就绪';
    if (u.hidden) txt += ' · 潜行中';
    if (u.stimTurns > 0) txt += ' · 强化 ' + u.stimTurns + '回合';
    if (u.skillCd > 0) txt += ' · 技能冷却 ' + u.skillCd;
    setHint(txt);
  }

  /* ---------------- 键盘 ---------------- */

  function bindKeyboard() {
    window.addEventListener('keydown', ev => {
      const s = S();
      if (s.screen !== 'battle' || s.ended) return;

      if (ev.code === 'Space') {
        ev.preventDefault();
        TC.combat.endPlayerTurn();
        return;
      }

      if (ev.code === 'Escape') {
        ev.preventDefault();
        if (s.mode === 'skill') {
          s.mode = 'idle';
          s.activeSkill = null;
          refresh();
          setHint('已取消技能选择');
        } else {
          s.selectedId = null;
          refresh();
          setHint('点击队员开始行动');
        }
        return;
      }

      if (ev.code === 'Digit1' || ev.code === 'Digit2' || ev.code === 'Digit3') {
        const idx = Number(ev.code.slice(-1)) - 1;
        const players = s.units.filter(u => u.side === 'player');
        if (players[idx] && players[idx].alive) selectUnit(players[idx]);
        return;
      }

      if (ev.key === 's' || ev.key === 'S') {
        const sel = s.selectedId ? TC.combat.unitById(s.selectedId) : null;
        if (sel) TC.combat.activateSkill(sel);
      }
    });
  }

  function selectUnit(u) {
    const s = S();
    if (s.phase !== 'player' || s.ended || s.busy) return;
    if (!u || !u.alive) return;

    s.selectedId = u.id;
    s.mode = 'idle';
    s.activeSkill = null;
    TC.audio.click();
    refresh();

    if (u.ap <= 0) {
      setHint(u.name + ' 本回合行动点已用完');
    } else {
      setHint(u.name + '：点击蓝色格移动（1 AP），点击射程内敌人攻击（1 AP）');
    }
  }

  /* ---------------- 刷新 HUD ---------------- */

  function refresh() {
    const s = S();
    if (!el.squad) return;

    el.hudMission.textContent = String(s.mission).padStart(2, '0');
    el.hudTurn.textContent = String(s.turn);
    el.hudHostiles.textContent = String(s.units.filter(u => u.side === 'enemy' && u.alive).length);

    renderSquad();
    renderLog();

    el.btnEndTurn.disabled = s.phase !== 'player' || s.busy || s.ended;
  }

  function apPips(u) {
    let html = '';
    for (let i = 0; i < u.maxAp; i++) {
      html += '<span class="pip' + (i < u.ap ? ' on' : '') + '"></span>';
    }
    return html;
  }

  function renderSquad() {
    const s = S();
    el.squad.innerHTML = '';

    s.units.filter(u => u.side === 'player').forEach(u => {
      const card = document.createElement('div');
      const ratio = Math.max(0, u.hp / u.maxHp);
      card.className = 'unit-card'
        + (u.id === s.selectedId ? ' selected' : '')
        + (u.alive ? '' : ' dead');
      card.style.setProperty('--uc', u.color);

      if (!u.alive) {
        card.innerHTML = '<div class="uc-top"><span class="uc-name">' + u.name
          + '</span><span class="uc-role">阵亡</span></div>'
          + '<div class="uc-meta"><span>HP 0 / ' + u.maxHp + '</span><span>—</span></div>';
        el.squad.appendChild(card);
        return;
      }

      const sk = TC.combat.skillOf(u);
      const skName = sk ? sk.name : '无技能';
      let tags = '';
      if (u.aimed) tags += '<span class="aimed-tag">◎瞄准</span>';
      if (u.hidden) tags += '<span class="aimed-tag">潜行</span>';
      if (u.shield > 0) tags += '<span class="aimed-tag shield-tag">盾' + u.shield + '</span>';
      if (u.stimTurns > 0) tags += '<span class="aimed-tag stim-tag">强化</span>';

      let skillLabel = skName + ' · ' + (sk ? sk.cost : 0) + 'AP';
      if (sk && sk.charges) skillLabel = skName + ' · ' + u.healCharges + '次';
      if (u.skillCd > 0) skillLabel = skName + ' · CD ' + u.skillCd;

      const lowClass = ratio <= 0.3 ? ' crit' : (ratio <= 0.6 ? ' low' : '');
      const extra = u.shield > 0 ? ' · 盾' + u.shield : '';

      card.innerHTML =
        '<div class="uc-top"><span class="uc-name">' + u.name + tags + '</span>' +
          '<span class="uc-role">' + u.role + '</span></div>' +
        '<div class="hpbar' + lowClass + '"><i style="width:' + (ratio * 100).toFixed(1) + '%"></i></div>' +
        '<div class="uc-meta"><span>HP ' + u.hp + ' / ' + u.maxHp + extra + '</span>' +
          '<span class="pips">' + apPips(u) + '</span></div>' +
        '<button class="skill-btn" type="button">' + skillLabel + '</button>';

      card.addEventListener('click', () => selectUnit(u));

      const btn = card.querySelector('.skill-btn');
      if (btn) {
        const blocked = s.phase !== 'player' || s.busy || s.ended
          || u.ap < (sk ? sk.cost : 1)
          || u.skillCd > 0
          || (sk && sk.charges && u.healCharges <= 0);
        btn.disabled = !!blocked;
        btn.title = sk ? sk.desc : '';
        btn.addEventListener('click', ev => {
          ev.stopPropagation();
          selectUnit(u);
          if (!blocked) TC.combat.activateSkill(u);
        });
      }

      el.squad.appendChild(card);
    });
  }

  function renderLog() {
    if (!el.log) return;
    const s = S();
    const rows = s.log.slice(-9);
    el.log.innerHTML = '';
    rows.forEach(row => {
      const div = document.createElement('div');
      div.className = row.type || 'info';
      div.textContent = row.msg;
      el.log.appendChild(div);
    });
    el.log.scrollTop = el.log.scrollHeight;
  }

  function setHint(text, type) {
    if (!el.hint) return;
    el.hint.textContent = text;
    el.hint.className = 'hint' + (type ? ' ' + type : '');
  }

  /* ---------------- 覆盖层 ---------------- */

  function showUpgrade(choices) {
    upgradeLocked = false;
    el.upgradeCards.innerHTML = '';

    choices.forEach(up => {
      const b = document.createElement('button');
      b.className = 'upgrade-card';
      b.type = 'button';
      b.innerHTML =
        '<span class="u-icon">' + up.icon + '</span>' +
        '<span class="u-name">' + up.name + '</span>' +
        '<span class="u-desc">' + up.desc + '</span>' +
        '<span class="u-pick">选择</span>';

      b.addEventListener('click', () => {
        if (upgradeLocked) return;
        upgradeLocked = true;
        const all = el.upgradeCards.querySelectorAll('button');
        all.forEach(x => { x.disabled = true; });
        TC.audio.click();
        TC.combat.chooseUpgrade(up.id);
      });

      el.upgradeCards.appendChild(b);
    });

    el.overlayEnd.classList.remove('show');
    el.overlayUpgrade.classList.add('show');
    if (el.rewardLine) {
      el.rewardLine.textContent = '本次获得 ' + (S().lastReward || 0)
        + ' 信用点 · 当前余额 ' + TC.meta.credits;
    }
    setHint('任务完成：选择一项改装');
  }

  function showDefeat() {
    const s = S();
    el.endTitle.textContent = '小队全灭';
    el.endDesc.textContent = 'MISSION ' + String(s.mission).padStart(2, '0')
      + ' 失败。改装会保留，重试本关时小队满血。';
    el.overlayUpgrade.classList.remove('show');
    el.overlayEnd.classList.add('show');
    setHint('任务失败');
  }

  function hideOverlays() {
    el.overlayUpgrade.classList.remove('show');
    el.overlayEnd.classList.remove('show');
  }

  return {
    init,
    showScreen,
    refresh,
    refreshTitle,
    renderLog,
    hint: setHint,
    showUpgrade,
    showDefeat,
    hideOverlays
  };
})();


/* ============================================================
 * 合并自 pvp-ui.js
 * ============================================================ */

'use strict';

/* ============================================================
 * TACTIC CORE v1.2 · 联机大厅 / 对战界面
 * ============================================================ */

TC.pvpUI = (() => {
  const D = TC.DATA;
  const U = TC.util;

  let el = {};
  let canvas = null;
  let localMode = '1v1';
  let localAgent = 'inf1';
  let localAgent2 = '';
  let localAgent3 = '';
  let localAgent4 = '';
  let activeUid = null;
  let skillMode = null;
  let resultMatch = null;
  let lastMatchId = null;
  let baseHint = '';

  function $(id) { return document.getElementById(id); }

  /* ---------------- 初始化 ---------------- */

  function init() {
    el = {
      screen: $('screen-pvp'),
      btnPvp: $('btn-pvp'),
      back: $('pvp-back'),
      status: $('net-status'),
      name: $('pvp-name'),
      picks: $('pvp-agent-picks'),
      agentInfo: $('pvp-agent-info'),
      modePick: $('mode-pick'),
      code: $('pvp-code'),
      join: $('pvp-join'),
      create: $('pvp-create'),
      note: $('pvp-note'),
      roomCode: $('pvp-room-code'),
      copy: $('pvp-copy'),
      leave: $('pvp-leave'),
      players: $('pvp-players'),
      ready: $('pvp-ready'),
      start: $('pvp-start'),
      lobbyHint: $('pvp-lobby-hint'),

      battle: $('screen-pvp-battle'),
      hudRoom: $('pvp-hud-room'),
      hudRound: $('pvp-hud-round'),
      hudTurn: $('pvp-hud-turn'),
      mute: $('pvp-mute'),
      quit: $('pvp-quit'),
      canvas: $('pvp-canvas'),
      hint: $('pvp-hint'),
      me: $('pvp-me'),
      roster: $('pvp-roster'),
      log: $('pvp-log'),
      end: $('pvp-end'),

      overlay: $('overlay-pvp'),
      resultEyebrow: $('pvp-result-eyebrow'),
      resultTitle: $('pvp-result-title'),
      resultDesc: $('pvp-result-desc'),
      resultLobby: $('pvp-result-lobby'),
      resultHome: $('pvp-result-home')
    };
    canvas = el.canvas;

    try {
      const m = localStorage.getItem('tc_pvp_mode');
      if (m && TC.pvp.MODES[m]) localMode = m;
      const a = localStorage.getItem('tc_pvp_agent');
      if (a && D.AGENTS[a]) localAgent = a;
      const a2 = localStorage.getItem('tc_pvp_agent2');
      if (a2 && D.AGENTS[a2]) localAgent2 = a2;
      const a3 = localStorage.getItem('tc_pvp_agent3');
      if (a3 && D.AGENTS[a3]) localAgent3 = a3;
      const a4 = localStorage.getItem('tc_pvp_agent4');
      if (a4 && D.AGENTS[a4]) localAgent4 = a4;
      const n = localStorage.getItem('tc_pvp_name');
      if (n) el.name.value = n;
    } catch (e) { /* 忽略 */ }

    normalizePicks();

    buildAgentOptions();
    updateAgentInfo();

    bindLobby();
    bindBattle();
    bindCanvas();
    bindKeyboard();
    bindNet();

    window.addEventListener('pagehide', ev => {
      if (!ev.persisted && TC.net.room) TC.net.leaveRoom();
    });

    syncChips();
    updateNetStatus({ state: TC.net.status });
    renderLobby();

    setInterval(() => {
      if (TC.pvp) TC.pvp.tick();
      if (TC.state.screen === 'pvp') renderLobby();
    }, 5000);
  }

  function bindLobby() {
    el.btnPvp.addEventListener('click', () => {
      TC.audio.resume();
      open();
    });

    el.back.addEventListener('click', () => {
      TC.audio.click();
      if (TC.net.room) {
        const ok = window.confirm('离开房间？');
        if (!ok) return;
      }
      leaveAll();
      TC.game.home();
    });

    el.name.addEventListener('input', () => {
      try { localStorage.setItem('tc_pvp_name', el.name.value.trim().slice(0, 10)); } catch (e) { /* 忽略 */ }
    });

    el.modePick.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-mode]');
      if (!btn || btn.disabled) return;
      localMode = btn.getAttribute('data-mode');
      try { localStorage.setItem('tc_pvp_mode', localMode); } catch (e) { /* 忽略 */ }
      if (TC.net.room && TC.net.isHost()) {
        TC.net.setMode(localMode);
        ensureTeams();
      }
      TC.net.setAgents(localAgents());
      TC.audio.click();
      buildAgentOptions();
      syncChips();
      renderLobby();
    });

    el.create.addEventListener('click', () => {
      TC.audio.resume();
      const name = (el.name.value || '').trim() || '玩家';
      setNote('正在创建房间…');
      TC.net.createRoom({ name: name, agent: localAgent, agents: localAgents(), mode: localMode })
        .then(code => {
          setNote('房间已创建：' + code + ' · 把房间号发给朋友');
          syncChips();
          renderLobby();
        })
        .catch(err => {
          setNote('创建失败：' + (err && err.message ? err.message : '网络不可用') + '，请重试');
          updateNetStatus({ state: 'offline' });
        });
    });

    el.join.addEventListener('click', () => {
      TC.audio.resume();
      const code = (el.code.value || '').trim().toUpperCase();
      if (code.length < 4) {
        setNote('请输入完整的房间号');
        return;
      }
      const name = (el.name.value || '').trim() || '玩家';
      setNote('正在加入 ' + code + '…');
      TC.net.joinRoom(code, { name: name, agent: localAgent, agents: localAgents() })
        .then(joined => {
          setNote('已加入房间 ' + joined);
          renderLobby();
          setTimeout(() => {
            if (TC.net.room === joined && !TC.net.meta) {
              TC.net.leaveRoom();
              setNote('未找到房间，或房主已离开');
              renderLobby();
            }
          }, 2600);
        })
        .catch(err => {
          setNote('加入失败：' + (err && err.message ? err.message : '网络不可用'));
        });
    });

    el.ready.addEventListener('click', () => {
      TC.audio.click();
      const me = TC.net.currentPresence();
      TC.net.setReady(!(me && me.ready));
      renderLobby();
    });

    el.start.addEventListener('click', () => {
      TC.audio.click();
      const mode = currentMode();
      const info = TC.pvp.modeInfo(mode);
      const list = activePresences();
      if (!TC.net.isHost() || list.length !== info.players) {
        setNote('人数不足：' + info.label + ' 需要 ' + info.players + ' 人');
        return;
      }
      if (!list.every(p => p.ready)) {
        setNote('还有玩家未准备');
        return;
      }
      if (!TC.pvp.startMatch(list, mode)) setNote('开局失败，请重试');
    });

    el.copy.addEventListener('click', () => {
      if (!TC.net.room) return;
      TC.audio.click();
      copyText(TC.net.room);
    });

    el.leave.addEventListener('click', () => {
      TC.audio.click();
      TC.net.leaveRoom();
      TC.pvp.reset();
      hideResult();
      lastMatchId = null;
      setNote('已离开房间');
      renderLobby();
    });

    el.resultLobby.addEventListener('click', () => {
      TC.audio.click();
      leaveAll();
      open();
    });

    el.resultHome.addEventListener('click', () => {
      TC.audio.click();
      leaveAll();
      TC.game.home();
    });
  }

  function bindBattle() {
    el.mute.addEventListener('click', () => {
      const muted = TC.audio.toggle();
      try { localStorage.setItem('tc_mute_v1', muted ? '1' : '0'); } catch (e) { /* 忽略 */ }
      el.mute.classList.toggle('off', muted);
      TC.audio.click();
    });

    el.quit.addEventListener('click', () => {
      if (!window.confirm('离开对局？房间将解散。')) return;
      TC.audio.click();
      leaveAll();
      TC.ui.showScreen('pvp');
      setNote('已离开对局');
      renderLobby();
    });

    el.end.addEventListener('click', () => {
      endTurn();
    });
  }

  /* ---------------- 网络事件 ---------------- */

  function bindNet() {
    TC.net.on('status', payload => {
      updateNetStatus(payload);
      if (payload && payload.state === 'online' && TC.state.screen === 'pvp') renderLobby();
    });

    TC.net.on('meta', () => {
      if (TC.net.meta && TC.net.meta.mode) {
        localMode = TC.net.meta.mode;
        buildAgentOptions();
        TC.net.setAgents(localAgents());
        syncChips();
      }
      if (TC.state.screen === 'pvp') {
        ensureTeams();
        renderLobby();
      }
    });

    TC.net.on('presence', () => {
      if (TC.state.screen === 'pvp') {
        ensureTeams();
        renderLobby();
      } else if (TC.state.screen === 'pvp-battle') {
        onBattleState();
      }
    });

    TC.net.on('state', snap => {
      if (TC.pvp) TC.pvp.applySnapshot(snap);
    });

    TC.net.on('act', msg => {
      if (TC.pvp) TC.pvp.handleRemote(msg);
    });

    TC.net.on('sys', msg => {
      if (msg && msg.event === 'hostLeft') {
        TC.net.leaveRoom();
        TC.pvp.reset();
        hideResult();
        lastMatchId = null;
        skillMode = null;
        TC.ui.showScreen('pvp');
        setNote('房主已离开，房间已解散');
        renderLobby();
      }
    });
  }

  /* ---------------- 大厅 ---------------- */

  function open() {
    TC.ui.showScreen('pvp');
    hideResult();
    buildAgentOptions();
    updateAgentInfo();
    syncChips();
    renderLobby();
    TC.net.connect().catch(err => {
      setNote('MQTT 连接失败：' + (err && err.message ? err.message : '网络不可用')
        + ' · 点「创建房间」或「加入」重试');
    });
  }

  function currentMode() {
    return (TC.net.meta && TC.net.meta.mode) || localMode;
  }

  function activePresences() {
    const now = Date.now();
    return TC.net.presences().filter(p => {
      if (p.pid === TC.net.pid) return true;
      return now - (p.ts || 0) < 90000;
    });
  }

  function ensureTeams() {
    if (!TC.net.isHost() || !TC.net.meta || !TC.net.room) return;
    const mode = currentMode();
    const info = TC.pvp.modeInfo(mode);
    const list = activePresences().slice(0, info.players);
    if (!list.length) return;

    const teams = TC.pvp.teamsFor(mode, info.players);
    const map = {};
    list.forEach((p, i) => { map[p.pid] = teams[i]; });

    if (JSON.stringify(TC.net.meta.teams || {}) !== JSON.stringify(map)) {
      TC.net.updateMeta({ teams: map, mode: mode });
    }
  }

  function teamForPid(pid, mode, index, list) {
    const meta = TC.net.meta;
    if (meta && meta.teams && meta.teams[pid] != null) return meta.teams[pid];
    const teams = TC.pvp.teamsFor(mode, Math.max(list.length, 1));
    return teams[index % teams.length];
  }

  function renderLobby() {
    if (!el.players || TC.state.screen !== 'pvp') return;

    if (TC.net.room && TC.net.isHost()) ensureTeams();

    const room = TC.net.room;
    const meta = TC.net.meta;
    const mode = currentMode();
    const info = TC.pvp.modeInfo(mode);
    const list = activePresences();

    el.roomCode.textContent = room || '——';
    el.copy.disabled = !room;
    el.leave.disabled = !room;
    el.ready.disabled = !room;
    el.name.disabled = !!room;

    const me = TC.net.currentPresence();
    el.ready.textContent = me && me.ready ? '取消准备' : '准备';

    // 玩家槽位
    el.players.innerHTML = '';
    if (!room) {
      const empty = document.createElement('div');
      empty.className = 'pvp-empty';
      empty.textContent = '尚未加入房间';
      el.players.appendChild(empty);
    } else {
      for (let i = 0; i < info.players; i++) {
        const p = list[i];
        const slot = document.createElement('div');
        slot.className = 'pvp-slot' + (p ? ' filled' : '');
        if (p) {
          const team = teamForPid(p.pid, mode, i, list);
          const isMe = p.pid === TC.net.pid;
          slot.style.setProperty('--tc', TC.pvp.teamColor(team));
          slot.innerHTML =
            '<span class="slot-badge">' + TC.pvp.teamName(team) + '</span>' +
            '<span class="slot-name">' + escapeHtml(p.name || '玩家') + (isMe ? '（你）' : '') + '</span>' +
            '<span class="slot-agent">' + ((p.agents && p.agents.length ? p.agents : [p.agent]).map(agentName).join(' + ')) + '</span>' +
            '<span class="slot-state">' +
              (p.pid === (meta && meta.host) ? '<i class="host-star">★</i>' : '') +
              (p.ready ? '<i class="ready-ok">✓ 已准备</i>' : '<i class="ready-no">未准备</i>') +
            '</span>';
        } else {
          slot.innerHTML = '<span class="slot-empty">空位 · 等待玩家</span>';
        }
        el.players.appendChild(slot);
      }

      if (list.length > info.players) {
        const extra = document.createElement('div');
        extra.className = 'pvp-extra';
        extra.textContent = '房间人数超出模式上限（' + list.length + '/' + info.players + '），请多余玩家离开';
        el.players.appendChild(extra);
      }
    }

    // 开始按钮
    const isHost = TC.net.isHost();
    el.start.style.display = room && isHost ? '' : 'none';
    const allReady = list.length === info.players && list.every(p => p.ready);
    el.start.disabled = !(room && isHost && allReady);

    // 底部提示
    if (!room) {
      el.lobbyHint.textContent = '创建房间，或输入房间号加入朋友。';
    } else if (list.length > info.players) {
      el.lobbyHint.textContent = '人数超出上限，请多余玩家离开。';
    } else if (list.length < info.players) {
      el.lobbyHint.textContent = '等待玩家加入：' + list.length + ' / ' + info.players
        + ' · 全员准备后由房主开始';
    } else if (!allReady) {
      el.lobbyHint.textContent = '人数已满，等待全员准备。';
    } else if (isHost) {
      el.lobbyHint.textContent = '全员准备完毕，可以开始对战。';
    } else {
      el.lobbyHint.textContent = '全员准备完毕，等待房主开始。';
    }

    // 模式 / 特工按钮状态
    syncChips();
  }

  function syncChips() {
    if (!el.modePick) return;
    const inRoom = !!TC.net.room;
    const host = TC.net.isHost();
    const mode = currentMode();

    el.modePick.querySelectorAll('[data-mode]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-mode') === mode);
      btn.disabled = inRoom && !host;
    });

    if (el.picks) {
      const selects = el.picks.querySelectorAll('select');
      localAgents().forEach((id, i) => {
        if (selects[i] && D.AGENTS[id]) selects[i].value = id;
      });
    }
    updateAgentInfo();

    if (el.mute) el.mute.classList.toggle('off', TC.audio.isMuted());
  }

  function pickList() {
    return [localAgent, localAgent2, localAgent3, localAgent4];
  }

  function adoptPicks(list) {
    localAgent = list[0] || 'inf1';
    localAgent2 = list[1] || '';
    localAgent3 = list[2] || '';
    localAgent4 = list[3] || '';
  }

  function pickKey(i) {
    return i === 0 ? 'tc_pvp_agent' : ('tc_pvp_agent' + (i + 1));
  }

  function normalizePicks() {
    const owned = TC.meta ? TC.meta.owned() : D.STARTER_AGENTS.slice();
    const list = pickList();
    for (let i = 0; i < list.length; i++) {
      if (!list[i] || owned.indexOf(list[i]) < 0) {
        list[i] = owned[i % owned.length] || 'inf1';
      }
    }
    adoptPicks(list);
  }

  function buildAgentOptions() {
    if (!el.picks) return;
    const owned = TC.meta ? TC.meta.owned() : D.STARTER_AGENTS.slice();
    const per = (TC.pvp.modeInfo(currentMode()).perPlayer) || 1;
    const picks = pickList();
    for (let i = 0; i < picks.length; i++) {
      if (!picks[i] || owned.indexOf(picks[i]) < 0) picks[i] = owned[i % owned.length] || 'inf1';
    }
    adoptPicks(picks);

    el.picks.innerHTML = '';
    for (let i = 0; i < per; i++) {
      const sel = document.createElement('select');
      sel.className = 'pvp-select';
      D.AGENT_LIST.forEach(id => {
        if (owned.indexOf(id) < 0) return;
        const a = D.AGENTS[id];
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = a.name + ' · ' + D.ROLES[a.role].name;
        sel.appendChild(opt);
      });
      sel.value = picks[i];
      sel.addEventListener('change', () => {
        const list = pickList();
        list[i] = sel.value;
        adoptPicks(list);
        try { localStorage.setItem(pickKey(i), sel.value); } catch (e) { /* 忽略 */ }
        TC.net.setAgents(localAgents());
        TC.audio.click();
        updateAgentInfo();
      });
      el.picks.appendChild(sel);
    }
  }

  function localAgents() {
    const per = (TC.pvp.modeInfo(currentMode()).perPlayer) || 1;
    return pickList().slice(0, per);
  }

  function updateAgentInfo() {
    if (!el.agentInfo) return;
    const ids = localAgents();
    el.agentInfo.innerHTML = ids.map((id, i) => {
      const a = D.AGENTS[id];
      if (!a) return '';
      const w = D.WEAPONS[a.weapon];
      const sk = D.SKILLS[a.skill];
      return (ids.length > 1 ? '<span class="pvp-agent-index">' + (i + 1) + '</span> ' : '')
        + 'HP ' + a.maxHp + ' · AP ' + a.maxAp + ' · 负重 ' + a.weight + ' · 视野 ' + a.vision + ' · 移动 ' + a.move
        + ' · 伤害 ' + w.dmg[0] + '-' + w.dmg[1] + (w.shots > 1 ? '×' + w.shots : '')
        + ' · 暴击 ' + Math.round(a.crit * 100) + '%'
        + '<br><b style="color:' + a.color + '">' + sk.name + '</b>：' + sk.desc;
    }).join('<br>');
  }

  function updateNetStatus(payload) {
    if (!el.status) return;
    const state = (payload && payload.state) || TC.net.status || 'offline';
    el.status.className = 'net-status ' + state;
    el.status.textContent = state === 'online' ? '● 已连接'
      : (state === 'connecting' ? '● 连接中…' : '● 离线');
    if (payload && payload.text) el.status.title = payload.text;
  }

  function setNote(text) {
    if (el.note) el.note.textContent = text;
  }

  function agentName(id) {
    const a = D.AGENTS[id];
    return a ? a.name : '未知特工';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        setNote('房间号已复制：' + text);
      }).catch(() => {
        window.prompt('复制房间号', text);
      });
    } else {
      window.prompt('复制房间号', text);
    }
  }

  function leaveAll() {
    TC.net.leaveRoom();
    TC.pvp.reset();
    hideResult();
    lastMatchId = null;
    skillMode = null;
    TC.pvpRender.setSkill(null);
  }

  /* ---------------- 对战界面 ---------------- */

  function enterBattle() {
    if (TC.state.screen !== 'pvp-battle') {
      TC.ui.showScreen('pvp-battle');
      skillMode = null;
      TC.pvpRender.setSkill(null);
    }
  }

  function myUnits(st) {
    if (!st) return [];
    return st.units.filter(u => u.pid === TC.net.pid);
  }

  function myUnit(st) {
    if (!st) return null;
    const list = myUnits(st);
    if (activeUid) {
      const picked = list.find(u => u.id === activeUid && u.alive);
      if (picked) return picked;
    }
    return list.find(u => u.alive) || null;
  }

  function activeUnit() {
    return myUnit(TC.pvp.state);
  }

  function isMyTurn(st, me) {
    return !!(st && me && me.alive && st.phase === 'battle' && me.team === st.turnTeam);
  }

  function onBattleState() {
    const st = TC.pvp.state;
    if (!st) return;

    if (TC.state.screen !== 'pvp-battle') enterBattle();

    if (st.matchId !== lastMatchId) {
      lastMatchId = st.matchId;
      resultMatch = null;
      skillMode = null;
      activeUid = null;
      TC.pvpRender.setSkill(null);
      hideResult();
    }

    const own = myUnits(st);
    if (!activeUid || !own.some(u => u.id === activeUid && u.alive)) {
      const first = own.find(u => u.alive);
      activeUid = first ? first.id : null;
    }

    const me = myUnit(st);
    const turn = isMyTurn(st, me);

    if (!turn && skillMode) {
      skillMode = null;
      TC.pvpRender.setSkill(null);
    }

    el.hudRoom.textContent = TC.net.room || st.matchId.slice(-4);
    el.hudRound.textContent = String(st.round);
    el.hudTurn.textContent = st.phase === 'done'
      ? '结束'
      : (me && me.team === st.turnTeam ? '你的队伍' : TC.pvp.teamName(st.turnTeam));

    renderMe(st, me, turn);
    renderRoster(st, me);
    renderLog(st);
    updateHint(st, me, turn);

    el.end.disabled = !(me && me.alive && st.phase === 'battle' && me.team === st.turnTeam);

    if (st.phase === 'done') showResult(st, me);
  }

  function renderMe(st, me, turn) {
    if (!me) {
      const own = myUnits(st);
      el.me.innerHTML = own.length
        ? '<div class="pm-empty">你的单位已全部阵亡</div>'
        : '<div class="pm-empty">你不在本局对战中</div>';
      return;
    }

    const ownAlive = myUnits(st).filter(u => u.alive);
    let tabs = '';
    if (ownAlive.length > 1) {
      tabs = '<div class="pm-tabs">' + ownAlive.map(u => {
        return '<button type="button" class="pm-tab' + (u.id === me.id ? ' active' : '') + '" data-uid="' + u.id + '">'
          + escapeHtml(u.name) + '<i>' + u.hp + '</i></button>';
      }).join('') + '</div>';
    }

    const ratio = Math.max(0, me.hp / me.maxHp);
    const low = ratio <= 0.3 ? ' crit' : (ratio <= 0.6 ? ' low' : '');
    const sk = TC.pvp.skillOf(me);

    let skillLabel = sk ? sk.name + ' · ' + sk.cost + ' AP' : '无技能';
    if (sk && sk.charges) skillLabel = sk.name + ' · ' + me.healCharges + ' 次';
    if (me.skillCd > 0) skillLabel = (sk ? sk.name : '技能') + ' · CD ' + me.skillCd;

    let pips = '';
    for (let i = 0; i < me.maxAp; i++) {
      pips += '<span class="pip' + (i < me.ap ? ' on' : '') + '"></span>';
    }

    el.me.innerHTML = tabs +
      '<div class="pm-top">' +
        '<span class="pm-name">' + escapeHtml(me.name) + '</span>' +
        '<span class="pm-team" style="color:' + TC.pvp.teamColor(me.team) + '">' + TC.pvp.teamName(me.team) + '</span>' +
      '</div>' +
      '<div class="pm-role">' + me.role + (me.hidden ? ' · <b class="hide-tag">潜行</b>' : '') + (me.aimed ? ' · <b class="aim">◎ 瞄准就绪</b>' : '')
        + (me.shield > 0 ? ' · <b class="shield-tag">护盾 ' + me.shield + '</b>' : '')
        + (me.stimTurns > 0 ? ' · <b class="stim-tag">强化</b>' : '') + '</div>' +
      '<div class="hpbar' + low + '"><i style="width:' + (ratio * 100).toFixed(1) + '%"></i></div>' +
      '<div class="uc-meta"><span>HP ' + me.hp + ' / ' + me.maxHp + '</span>' +
        '<span class="pips">' + pips + '</span></div>' +
      '<button class="skill-btn' + (skillMode ? ' picking' : '') + '" type="button">' + skillLabel + '</button>';

    el.me.querySelectorAll('.pm-tab').forEach(tabBtn => {
      tabBtn.addEventListener('click', () => {
        activeUid = tabBtn.getAttribute('data-uid');
        skillMode = null;
        TC.pvpRender.setSkill(null);
        TC.audio.click();
        onBattleState();
      });
    });

    const btn = el.me.querySelector('.skill-btn');
    const blocked = !turn || !me.alive || !sk || me.ap < sk.cost || me.skillCd > 0
      || (sk.charges && me.healCharges <= 0);
    if (btn) {
      btn.disabled = !!blocked;
      btn.title = sk ? sk.desc : '';
      btn.addEventListener('click', () => {
        TC.audio.click();
        if (blocked) return;
        if (sk.type === 'self') {
          TC.net.sendAction({ type: 'skill', unitId: me.id });
          setHint(sk.shield ? '护盾已展开，持续 ' + sk.turns + ' 回合'
            : (sk.hidden ? '已进入潜行，敌方无法锁定' : '瞄准就绪，下一次攻击必中且暴击'));
        } else if (sk.type === 'rally') {
          TC.net.sendAction({ type: 'skill', unitId: me.id });
          setHint('生命共鸣已发动');
        } else {
          toggleSkill(sk);
        }
      });
    }
  }

  function toggleSkill(sk) {
    const st = TC.pvp.state;
    const me = myUnit(st);
    if (!st || !me || !isMyTurn(st, me)) return;

    if (skillMode === sk.id) {
      skillMode = null;
      TC.pvpRender.setSkill(null);
      setHint(baseHint);
      onBattleState();
      return;
    }

    skillMode = sk.id;
    TC.pvpRender.setSkill(sk.id);
    if (sk.type === 'ground') {
      setHint(sk.name + '：点击区域中心（半径 ' + sk.radius + '，射程 ' + sk.range + '）');
    } else if (sk.type === 'blink') {
      setHint(sk.name + '：点击 ' + sk.range + ' 格内空地闪现');
    } else if (sk.type === 'enemy') {
      setHint(sk.name + '：点击射程 ' + sk.range + ' 格内敌人');
    } else if (sk.healPct) {
      setHint(sk.name + '：点击 ' + sk.range + ' 格内受伤友军');
    } else if (sk.shield) {
      setHint(sk.name + '：点击 ' + sk.range + ' 格内友军套盾');
    } else {
      setHint(sk.name + '：点击 ' + sk.range + ' 格内友军强化');
    }
    onBattleState();
  }

  function clearSkill() {
    if (!skillMode) return;
    skillMode = null;
    TC.pvpRender.setSkill(null);
    setHint(baseHint);
    onBattleState();
  }

  function renderRoster(st, me) {
    const rows = [];
    const sorted = st.units.slice().sort((a, b) => (a.team - b.team) || a.id.localeCompare(b.id));

    sorted.forEach(u => {
      const isMe = u.pid === TC.net.pid;
      if (u.hidden && !isMe) return; // 敌方潜行单位不可见
      const isTurnTeam = u.team === st.turnTeam && st.phase === 'battle';
      const color = TC.pvp.teamColor(u.team);
      const pres = TC.net.presenceOf(u.pid);
      const offline = !pres || Date.now() - (pres.ts || 0) > 60000;
      rows.push(
        '<div class="pr-row' + (isTurnTeam ? ' turn' : '') + (u.alive ? '' : ' dead') + '">' +
          '<span class="pr-dot" style="background:' + color + '"></span>' +
          '<span class="pr-name">' + escapeHtml(u.name) + (isMe ? '<i>你</i>' : '') + '</span>' +
          '<span class="pr-cls">' + u.role + (u.hidden ? ' · 潜行' : '') + '</span>' +
          '<span class="pr-hp">' + (u.alive ? u.hp + '/' + u.maxHp + (u.shield > 0 ? ' +' + u.shield : '') : '阵亡')
            + (offline && u.alive ? '<i class="off">离线</i>' : '') + '</span>' +
        '</div>'
      );
    });

    el.roster.innerHTML = rows.join('');
  }

  function renderLog(st) {
    const rows = st.log.slice(-8);
    el.log.innerHTML = rows.map(r =>
      '<div class="' + (r.type || 'info') + '">' + escapeHtml(r.msg) + '</div>'
    ).join('');
    el.log.scrollTop = el.log.scrollHeight;
  }

  function updateHint(st, me, turn) {
    if (st.phase === 'done') {
      baseHint = '对局结束';
    } else if (!me) {
      baseHint = '观战中';
    } else if (!me.alive) {
      baseHint = '你已阵亡，等待队友或对局结束';
    } else if (!turn) {
      const now = Date.now();
      const pids = st.players.filter(p => p.team === st.turnTeam).map(p => p.pid);
      const anyOnline = pids.some(pid => {
        const p = TC.net.presenceOf(pid);
        return p && now - (p.ts || 0) < 60000;
      });
      baseHint = anyOnline
        ? ('等待 ' + TC.pvp.teamName(st.turnTeam) + ' 行动…')
        : '对方似乎已断线，等待重连或超时跳过…';
    } else if (me.ap <= 0) {
      baseHint = '本回合行动点用完，按空格或点「结束回合」';
    } else {
      baseHint = '你的回合：点击己方单位或标签切换，点击蓝格移动，点击红框敌人攻击 · 视野 ' + (me.vision || 2.5) + ' 格';
    }

    if (!skillMode) setHint(baseHint);
  }

  function setHint(text) {
    if (!el.hint) return;
    el.hint.textContent = text;
  }

  function endTurn() {
    const st = TC.pvp.state;
    const me = myUnit(st);
    if (!st || st.phase !== 'battle' || !me || !me.alive || me.team !== st.turnTeam) {
      setHint('现在不是你的回合');
      return;
    }
    TC.audio.click();
    skillMode = null;
    TC.pvpRender.setSkill(null);
    TC.net.sendAction({ type: 'endTurn' });
  }

  function showResult(st, me) {
    if (resultMatch === st.matchId) return;
    resultMatch = st.matchId;

    const info = TC.pvp.modeInfo(st.mode);
    let title = '平局';
    let eyebrow = 'MATCH OVER';

    if (st.winner != null) {
      if (me && st.winner === me.team) {
        title = '胜利';
        eyebrow = 'VICTORY';
      } else {
        title = '败北';
        eyebrow = 'DEFEAT';
      }
    }

    el.resultEyebrow.textContent = eyebrow + ' · ' + info.label;
    el.resultTitle.textContent = title;
    el.resultDesc.textContent = st.winner != null
      ? (TC.pvp.teamName(st.winner) + ' 取得胜利 · 房间 ' + (TC.net.room || '----'))
      : ('无人生还 · 房间 ' + (TC.net.room || '----'));

    el.overlay.classList.add('show');
    if (me && st.winner === me.team) TC.audio.win();
    else TC.audio.lose();
  }

  function hideResult() {
    if (el.overlay) el.overlay.classList.remove('show');
  }

  /* ---------------- Canvas 操作 ---------------- */

  function toTile(ev) {
    if (!canvas) return null;
    const st = TC.pvp.state;
    if (!st) return null;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;

    const sx = (ev.clientX - r.left) / r.width * canvas.width;
    const sy = (ev.clientY - r.top) / r.height * canvas.height;
    const cam = TC.pvpRender.getCamera();
    const dx = sx - cam.cx;
    const dy = sy - cam.cy;
    if (Math.sqrt(dx * dx + dy * dy) > cam.radius - 2) return null;

    const wx = cam.x + dx / cam.zoom;
    const wy = cam.y + dy / cam.zoom;
    const tx = Math.floor(wx / D.TILE);
    const ty = Math.floor(wy / D.TILE);
    if (tx < 0 || ty < 0 || tx >= st.map.w || ty >= st.map.h) return null;
    return { x: tx, y: ty };
  }

  function bindCanvas() {
    canvas.addEventListener('mousemove', ev => {
      const p = toTile(ev);
      TC.pvpRender.setHover(p ? p.x : -1, p ? p.y : -1);

      const st = TC.pvp.state;
      const me = myUnit(st);
      if (!st || !me || !me.alive || st.phase !== 'battle') return;
      if (me.team !== st.turnTeam) return;
      if (!p) return;

      const u = st.units.find(x => x.alive && x.x === p.x && x.y === p.y);
      if (!u) return;
      if (u.hidden && u.pid !== TC.net.pid) return;
      const shieldTxt = u.shield > 0 ? ' · 护盾 ' + u.shield : '';
      if (u.team !== me.team) {
        let txt = u.name + ' · HP ' + u.hp + '/' + u.maxHp + shieldTxt;
        txt += TC.pvp.canAttack(st, me, u)
          ? ' · 命中率 ' + U.pct(TC.pvp.hitChance(st, me, u))
          : ' · 超出射程 / 无视线';
        setHint(txt);
      } else {
        setHint(u.name + ' · HP ' + u.hp + '/' + u.maxHp + shieldTxt
          + ' · AP ' + u.ap + '/' + u.maxAp + (u.hp < u.maxHp ? ' · 可治疗' : ''));
      }
    });

    canvas.addEventListener('mouseleave', () => {
      TC.pvpRender.setHover(-1, -1);
      if (!skillMode) setHint(baseHint);
    });

    canvas.addEventListener('click', ev => {
      const st = TC.pvp.state;
      if (!st || st.phase !== 'battle') return;
      const me = myUnit(st);
      if (!me || !me.alive) { setHint('你已阵亡，观战中'); return; }
      if (me.team !== st.turnTeam) { setHint('还没轮到你'); return; }

      const p = toTile(ev);
      if (!p) return;

      if (skillMode) {
        const sk = TC.pvp.skillOf(me);
        if (!sk) { clearSkill(); return; }
        const target = st.units.find(u => u.alive && u.x === p.x && u.y === p.y);

        if (sk.type === 'ground' || sk.type === 'terrain') {
          if (U.cheb(me.x, me.y, p.x, p.y) > sk.range) { setHint('超出技能射程'); return; }
          if (!TC.pvp.hasLOS(st, me.x, me.y, p.x, p.y)) { setHint('没有视线'); return; }
          sendSkill(p);
          return;
        }

        if (sk.type === 'blink') {
          if (st.map.tiles[p.y][p.x] !== 'floor') { setHint('只能闪现到空地'); return; }
          if (target) { setHint('目标格已有单位'); return; }
          if (U.cheb(me.x, me.y, p.x, p.y) > sk.range) { setHint('超出闪现距离'); return; }
          sendSkill(p);
          return;
        }

        if (sk.type === 'enemy') {
          if (!target || target.team === me.team) { setHint('请点击敌人所在格'); return; }
          if (U.cheb(me.x, me.y, p.x, p.y) > sk.range) { setHint('目标超出技能射程'); return; }
          if (!TC.pvp.hasLOS(st, me.x, me.y, p.x, p.y)) { setHint('没有视线'); return; }
          sendSkill(p);
          return;
        }

        if (sk.type === 'ally') {
          if (!target || target.team !== me.team) { setHint('请点击友军所在格'); return; }
          if (U.cheb(me.x, me.y, p.x, p.y) > sk.range) { setHint('目标超出技能范围'); return; }
          if (sk.healPct && target.hp >= target.maxHp) { setHint('该友军生命已满'); return; }
          sendSkill(p);
          return;
        }

        clearSkill();
        return;
      }

      const target = st.units.find(u => u.alive && u.x === p.x && u.y === p.y);

      if (target && target.team !== me.team) {
        if (me.ap < 1) { setHint('行动点不足'); return; }
        if (!TC.pvp.canAttack(st, me, target)) { setHint('目标不在射程内，或没有视线'); return; }
        TC.audio.shoot(me.weapon.melee);
        TC.net.sendAction({ type: 'attack', targetId: target.id, unitId: me.id });
        return;
      }

      if (!target && me.ap > 0) {
        const reach = TC.pvp.reachable(st, me);
        if (reach.has(U.key(p.x, p.y))) {
          TC.audio.click();
          TC.net.sendAction({ type: 'move', x: p.x, y: p.y, unitId: me.id });
          return;
        }
      }

      if (target && target.team === me.team && target.id !== me.id) {
        // 点击己方单位直接切换控制，避免误以为只有第一个单位能动
        if (target.pid === TC.net.pid) {
          activeUid = target.id;
          skillMode = null;
          TC.pvpRender.setSkill(null);
          TC.audio.click();
          onBattleState();
          setHint('已切换到 ' + target.name + ' · 视野 ' + (target.vision || 2.5) + ' 格');
        } else {
          setHint('只能控制自己的单位');
        }
        return;
      }

      setHint('点击蓝格移动，或点击红框敌人攻击');
    });
  }

  function sendSkill(p) {
    skillMode = null;
    TC.pvpRender.setSkill(null);
    const me = myUnit(TC.pvp.state);
    TC.net.sendAction({ type: 'skill', x: p.x, y: p.y, unitId: me ? me.id : undefined });
  }

  function bindKeyboard() {
    window.addEventListener('keydown', ev => {
      if (TC.state.screen !== 'pvp-battle') return;

      if (ev.code === 'Space') {
        ev.preventDefault();
        endTurn();
        return;
      }

      if (ev.key === 's' || ev.key === 'S') {
        const st = TC.pvp.state;
        const me = myUnit(st);
        if (!st || !me || !isMyTurn(st, me)) return;
        const sk = TC.pvp.skillOf(me);
        if (!sk) return;
        if (sk.type === 'self' || sk.type === 'rally') {
          if (me.ap >= sk.cost && me.skillCd <= 0) TC.net.sendAction({ type: 'skill', unitId: me.id });
        } else {
          toggleSkill(sk);
        }
        return;
      }

      if (ev.code === 'Escape') {
        clearSkill();
      }
    });
  }

  return {
    init,
    open,
    enterBattle,
    onBattleState,
    renderLobby,
    hideResult,
    activeUnit,
    get localMode() { return localMode; }
  };
})();


/* ============================================================
 * 合并自 main.js
 * ============================================================ */

'use strict';

/* ============================================================
 * TACTIC CORE · 启动 / 游戏流程
 * ============================================================ */

TC.game = {
  newGame() {
    const s = TC.state;
    TC.save.clear();
    s.mission = 1;
    s.upgrades = [];
    s.mods = TC.modsFromUpgrades([]);
    s.ended = false;
    s.busy = false;
    TC.squad.initFull();
    TC.combat.startMission(1);
  },

  continueGame() {
    if (TC.save.load()) {
      if (!TC.state.squadHp) TC.squad.initFull();
      TC.state.ended = false;
      TC.state.busy = false;
      TC.combat.startMission(TC.state.mission);
    } else {
      this.newGame();
    }
  },

  home() {
    const s = TC.state;
    s.runId += 1;      // 让旧的敌人行动协程失效
    s.busy = false;
    s.ended = true;
    s.selectedId = null;
    s.mode = 'idle';
    s.activeSkill = null;
    TC.ui.hideOverlays();
    TC.ui.showScreen('title');
    TC.ui.refreshTitle();
  }
};

(function boot() {
  function start() {
    TC.render.init(document.getElementById('game'));
    TC.pvpRender.init(document.getElementById('pvp-canvas'));
    TC.ui.init();
    TC.pvpUI.init();

    // 首次交互解锁音频
    window.addEventListener('pointerdown', function unlock() {
      TC.audio.resume();
      window.removeEventListener('pointerdown', unlock);
    });

    function loop(t) {
      TC.render.frame(t);
      TC.pvpRender.frame(t);
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();

'use strict';

/* ============================================================
 * TACTIC CORE v1.2 · MQTT 联机网络层
 * 房间元数据 / 玩家在场 / 动作广播 / 房主快照
 * ============================================================ */

TC.net = (() => {
  const PREFIX = 'tacticcore/v12/';
  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];
  const LIB_URLS = [
    'https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js',
    'https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js',
    'https://cdn.bootcdn.net/ajax/libs/mqtt/5.10.1/mqtt.min.js'
  ];
  const HEARTBEAT_MS = 8000;

  let client = null;
  let status = 'offline';
  let room = null;
  let pid = '';
  let meta = null;
  let presences = new Map();
  let listeners = {};
  let heartbeat = null;
  let connectPromise = null;
  let brokerIndex = 0;
  let libPromise = null;

  let myName = '玩家';
  let myAgent = 'inf1';
  let myAgents = ['inf1'];
  let myReady = false;
  let myJoinedAt = 0;

  function emit(name, data) {
    const list = listeners[name];
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      try { list[i](data); } catch (e) { console.error(e); }
    }
  }

  function on(name, fn) {
    (listeners[name] = listeners[name] || []).push(fn);
  }

  /* ---------------- 依赖加载 ---------------- */

  function loadLib() {
    if (window.mqtt && window.mqtt.connect) return Promise.resolve();
    if (libPromise) return libPromise;

    libPromise = new Promise((resolve, reject) => {
      let index = 0;
      function next() {
        if (index >= LIB_URLS.length) {
          libPromise = null;
          reject(new Error('MQTT 组件加载失败，请检查网络'));
          return;
        }
        const url = LIB_URLS[index++];
        const tag = document.createElement('script');
        let done = false;
        const timer = setTimeout(() => {
          if (done) return;
          done = true;
          tag.remove();
          next();
        }, 7000);

        tag.src = url;
        tag.async = true;
        tag.onload = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (window.mqtt && window.mqtt.connect) resolve();
          else next();
        };
        tag.onerror = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          tag.remove();
          next();
        };
        document.head.appendChild(tag);
      }
      next();
    });

    return libPromise;
  }

  /* ---------------- 连接 ---------------- */

  function connect() {
    if (status === 'online' && client) return Promise.resolve();
    if (connectPromise) return connectPromise;

    status = 'connecting';
    emit('status', { state: 'connecting', text: '连接中…' });

    connectPromise = loadLib()
      .then(() => new Promise((resolve, reject) => {
        const url = BROKERS[brokerIndex % BROKERS.length];
        let c;
        try {
          c = window.mqtt.connect(url, {
            clientId: 'tc12_' + Math.random().toString(36).slice(2, 10),
            clean: true,
            keepalive: 30,
            reconnectPeriod: 3500,
            connectTimeout: 12000
          });
        } catch (e) {
          reject(e);
          return;
        }

        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          try { c.end(true); } catch (e) { /* 忽略 */ }
          reject(new Error('连接超时'));
        }, 14000);

        function ok() {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(c);
        }

        function fail(err) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try { c.end(true); } catch (e) { /* 忽略 */ }
          reject(err || new Error('连接失败'));
        }

        c.on('connect', () => {
          client = c;
          status = 'online';
          clearTimeout(timer);
          emit('status', { state: 'online', text: '已连接' });
          if (room) {
            subscribeRoom();
            publishPresence();
          }
          startHeartbeat();
          ok();
        });

        c.on('message', onMessage);
        c.on('error', err => { if (!settled) fail(err); });
        c.on('close', () => {
          if (status === 'online') {
            status = 'connecting';
            emit('status', { state: 'connecting', text: '连接断开，重连中…' });
          }
        });
        c.on('offline', () => {
          status = 'connecting';
          emit('status', { state: 'connecting', text: '离线，重连中…' });
        });
        c.on('reconnect', () => {
          emit('status', { state: 'connecting', text: '重连中…' });
        });
      }))
      .then(c => {
        client = c;
        status = 'online';
        brokerIndex = 0;
        connectPromise = null;
        emit('status', { state: 'online', text: '已连接' });
        return c;
      })
      .catch(err => {
        brokerIndex += 1;
        status = 'offline';
        connectPromise = null;
        emit('status', { state: 'offline', text: err && err.message ? err.message : '连接失败' });
        throw err;
      });

    return connectPromise;
  }

  /* ---------------- 主题 ---------------- */

  function base() { return PREFIX + room; }

  function subscribeRoom() {
    if (!client || !room) return;
    client.subscribe(base() + '/#', { qos: 0 }, () => { /* 忽略 */ });
  }

  function onMessage(topic, payload) {
    if (!room) return;
    const prefix = base() + '/';
    if (topic.indexOf(prefix) !== 0) return;
    const rest = topic.slice(prefix.length);

    const text = payload ? payload.toString() : '';
    let body = null;
    if (text) {
      try { body = JSON.parse(text); } catch (e) { return; }
    }

    if (rest === 'meta') {
      if (!body) { meta = null; emit('meta', null); return; }
      meta = body;
      emit('meta', meta);
      return;
    }

    if (rest === 'state') {
      if (!body) return;
      emit('state', body);
      return;
    }

    if (rest === 'sys') {
      if (body) emit('sys', body);
      return;
    }

    if (rest === 'act') {
      if (body) emit('act', body);
      return;
    }

    if (rest.indexOf('p/') === 0) {
      const key = rest.slice(2);
      if (!body || !key) {
        presences.delete(key);
      } else {
        presences.set(key, body);
      }
      emit('presence');
    }
  }

  /* ---------------- 在场状态 ---------------- */

  function makePresence() {
    return {
      v: 12,
      pid,
      name: myName,
      agent: myAgent,
      agents: myAgents.slice(),
      ready: myReady,
      ts: Date.now(),
      joinedAt: myJoinedAt || Date.now()
    };
  }

  function publishPresence() {
    if (!client || !room || !pid) return;
    const data = makePresence();
    presences.set(pid, data);
    try {
      client.publish(base() + '/p/' + pid, JSON.stringify(data), { retain: true, qos: 0 });
    } catch (e) { /* 忽略 */ }
  }

  function startHeartbeat() {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = setInterval(() => {
      if (!room || !client) return;
      publishPresence();
      emit('presence');
    }, HEARTBEAT_MS);
  }

  function stopHeartbeat() {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
  }

  function publishMeta() {
    if (!client || !room || !meta) return;
    try {
      client.publish(base() + '/meta', JSON.stringify(meta), { retain: true, qos: 0 });
    } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 房间 API ---------------- */

  function ensurePid() {
    if (!pid) {
      pid = 'u' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
    }
  }

  function genCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return code;
  }

  function setIdentity(opts) {
    if (opts && opts.name) myName = String(opts.name).slice(0, 10);
    if (opts && opts.agents && opts.agents.length) {
      myAgents = opts.agents.slice();
      myAgent = myAgents[0] || myAgent;
    } else if (opts && opts.agent) {
      myAgent = opts.agent;
      myAgents = [myAgent];
    }
  }

  function createRoom(opts) {
    ensurePid();
    setIdentity(opts);
    return connect().then(() => {
      if (room) leaveRoom();
      room = genCode();
      myReady = false;
      myJoinedAt = Date.now();
      presences.clear();
      meta = {
        v: 12,
        host: pid,
        hostName: myName,
        mode: (opts && opts.mode) || '1v1',
        teams: {},
        createdAt: Date.now(),
        ts: Date.now()
      };
      subscribeRoom();
      publishPresence();
      publishMeta();
      startHeartbeat();
      emit('meta', meta);
      emit('presence');
      return room;
    });
  }

  function joinRoom(code, opts) {
    ensurePid();
    setIdentity(opts);
    return connect().then(() => {
      if (room) leaveRoom();
      room = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      myReady = false;
      myJoinedAt = Date.now();
      presences.clear();
      subscribeRoom();
      publishPresence();
      startHeartbeat();
      emit('presence');
      return room;
    });
  }

  function leaveRoom() {
    if (!room) return;
    const wasHost = !!meta && meta.host === pid;
    if (client) {
      try {
        client.publish(base() + '/p/' + pid, '', { retain: true, qos: 0 });
        if (wasHost) {
          client.publish(base() + '/sys', JSON.stringify({ event: 'hostLeft', pid, ts: Date.now() }), { qos: 0 });
          client.publish(base() + '/meta', '', { retain: true, qos: 0 });
          client.publish(base() + '/state', '', { retain: true, qos: 0 });
        }
        client.unsubscribe(base() + '/#', () => { /* 忽略 */ });
      } catch (e) { /* 忽略 */ }
    }
    detachRoom();
  }

  function detachRoom() {
    room = null;
    meta = null;
    presences.clear();
    myReady = false;
    stopHeartbeat();
    emit('meta', null);
    emit('presence');
  }

  function updateMeta(patch) {
    if (!isHost()) return;
    meta = Object.assign({}, meta || {}, patch, { host: pid, ts: Date.now() });
    publishMeta();
    emit('meta', meta);
  }

  function setMode(mode) {
    updateMeta({ mode: mode });
  }

  function setAgent(agent) {
    myAgent = agent || myAgent;
    if (myAgents[0] !== myAgent) myAgents[0] = myAgent;
    if (room) {
      publishPresence();
      emit('presence');
    }
  }

  function setAgents(list) {
    const ids = (list && list.length) ? list.slice() : [myAgent];
    myAgents = ids;
    myAgent = ids[0] || myAgent;
    if (room) {
      publishPresence();
      emit('presence');
    }
  }

  function setName(name) {
    if (name) myName = String(name).slice(0, 10);
    if (room) {
      publishPresence();
      emit('presence');
    }
  }

  function setReady(ready) {
    myReady = !!ready;
    if (room) {
      publishPresence();
      emit('presence');
    }
  }

  function sendAction(action) {
    if (!room || !client) return;
    if (isHost()) {
      if (TC.pvp && TC.pvp.handleLocalAction) TC.pvp.handleLocalAction(action);
      return;
    }
    try {
      client.publish(base() + '/act', JSON.stringify({
        v: 12,
        pid: pid,
        action: action,
        ts: Date.now()
      }), { qos: 0 });
    } catch (e) { /* 忽略 */ }
  }

  function publishState(state) {
    if (!client || !room || !isHost()) return;
    try {
      client.publish(base() + '/state', JSON.stringify(state), { retain: true, qos: 0 });
    } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 查询 ---------------- */

  function isHost() {
    return !!meta && meta.host === pid;
  }

  function presenceOf(id) {
    return presences.get(id) || null;
  }

  function presenceList() {
    const list = [];
    presences.forEach(p => {
      if (p && p.pid) list.push(p);
    });
    list.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
    return list;
  }

  function currentPresence() {
    return presences.get(pid) || null;
  }

  // 回到前台时立即刷新在场时间，避免被误判为掉线
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && room) publishPresence();
    });
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('focus', () => {
      if (room) publishPresence();
    });
  }

  return {
    connect,
    on,
    createRoom,
    joinRoom,
    leaveRoom,
    detachRoom,
    updateMeta,
    setMode,
    setAgent,
    setAgents,
    setName,
    setReady,
    sendAction,
    publishState,
    presenceOf,
    presences: presenceList,
    currentPresence,
    isHost,
    get pid() { return pid; },
    get room() { return room; },
    get meta() { return meta; },
    get status() { return status; }
  };
})();

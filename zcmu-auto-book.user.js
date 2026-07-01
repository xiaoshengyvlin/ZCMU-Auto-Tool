// ==UserScript==
// @name         杂鱼的图书馆神奇妙妙小工具
// @namespace    https://libic.zcmu.edu.cn
// @version      3.4.0
// @description  自动预约座位
// @author       by zako
// @homepage     https://github.com/xiaoshengyvlin/ZCMU-Auto-Tool
// @updateURL    https://raw.githubusercontent.com/xiaoshengyvlin/ZCMU-Auto-Tool/main/zcmu-auto-book.user.js
// @downloadURL  https://raw.githubusercontent.com/xiaoshengyvlin/ZCMU-Auto-Tool/main/zcmu-auto-book.user.js
// @match        https://libic.zcmu.edu.cn/h5/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  console.log('[抢座] v3.4.0 启动');

  var running = false, retryTimer = null, retryCount = 0, startTime = 0;
  var cachedAreas = [], cachedDates = [];

  // ========== 工具 ==========
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()); }

  // ========== 日志 ==========
  function pLog(msg, cls) {
    var t = new Date().toLocaleTimeString();
    console.log('[抢座][' + t + '] ' + msg);
    var lb = document.getElementById('zlb');
    if (!lb) return;
    var d = document.createElement('div');
    d.className = 'zl-' + (cls || '');
    d.textContent = '[' + t + '] ' + msg;
    lb.appendChild(d);
    while (lb.children.length > 500) lb.removeChild(lb.firstChild);
    lb.scrollTop = lb.scrollHeight;
  }

  // ========== 网络 ==========
  function post(url, data) {
    if (url.indexOf('http') !== 0) url = 'https://libic.zcmu.edu.cn' + (url[0] === '/' ? '' : '/') + url;
    var tok = sessionStorage.getItem('token') || '', lang = localStorage.getItem('lang') || 'zh';
    var body = {};
    if (data && typeof data === 'object')
      for (var k in data) { if (data.hasOwnProperty(k)) body[k] = data[k]; }
    if (tok) body.authorization = 'bearer' + tok;
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('POST', url, true);
      x.setRequestHeader('Content-Type', 'application/json');
      x.setRequestHeader('Authorization', 'bearer' + tok);
      x.setRequestHeader('lang', lang);
      x.setRequestHeader('Accept', 'application/json, text/plain, */*');
      x.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
      x.withCredentials = true; x.timeout = 15000;
      x.onload = function () {
        try { resolve(JSON.parse(x.responseText)); }
        catch (e) { resolve({ _r: x.responseText.slice(0, 300), _s: x.status }); }
      };
      x.onerror = function () { reject(new Error('网络错误')); };
      x.ontimeout = function () { reject(new Error('超时')); };
      x.send(JSON.stringify(body));
    });
  }

  // ========== AES ==========
  function aesEncrypt(pt) {
    var enc = new TextEncoder();
    var d = today().replace(/-/g, ''), k = d + d.split('').reverse().join('');
    return crypto.subtle.importKey('raw', enc.encode(k), { name: 'AES-CBC' }, false, ['encrypt'])
      .then(function (key) { return crypto.subtle.encrypt({ name: 'AES-CBC', iv: enc.encode('ZZWBKJ_ZHIHUAWEI') }, key, enc.encode(pt)); })
      .then(function (b) { var u = new Uint8Array(b), s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); });
  }
  function postE(url, data) {
    if (url.indexOf('/api/Seat/confirm') !== -1)
      return aesEncrypt(JSON.stringify(data)).then(function (e) { return post(url, { aesjson: e }); });
    return post(url, data);
  }

  // ========== 嗅探 ==========
  var sniffOn = false, sniffed = [];
  (function () {
    var _o = XMLHttpRequest.prototype.open, _s = XMLHttpRequest.prototype.send, _h = XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.open = function (m, u) { this._t = { m: m, u: u, h: {} }; return _o.apply(this, arguments); };
    XMLHttpRequest.prototype.setRequestHeader = function (n, v) { if (this._t) this._t.h[n] = v; return _h.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) {
      var self = this, t = this._t; if (t) t.b = b;
      this.addEventListener('load', function () {
        if (!sniffOn || !t) return;
        var u = t.u;
        if (u.indexOf('/api/Seat/') === -1 && u.indexOf('/api/seat/') === -1 && u.indexOf('/reserve/') === -1) return;
        pLog('嗅: ' + t.m + ' ' + u + ' → ' + self.status, 'debug');
        if (t.b) pLog('  B: ' + (typeof t.b === 'string' ? t.b.slice(0, 300) : t.b), 'debug');
        try { pLog('  R: ' + self.responseText.slice(0, 250), 'debug'); } catch (e) {}
        sniffed.push({ u: u, b: t.b, s: self.status, r: self.responseText.slice(0, 500) });
      });
      return _s.apply(this, arguments);
    };
  })();

  // ========== UI ==========
  var D = document;

  function h(tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
  function inp(type, id, val) { var i = D.createElement('input'); i.type = type; i.id = id; if (val) i.value = val; return i; }
  function btn(id, txt, cls) { var b = D.createElement('button'); b.id = id; b.textContent = txt; b.className = 'zbtn ' + cls; return b; }

  function buildUI() {
    // CSS
    var css = D.createElement('style');
    css.textContent = [
      '#zp {position:fixed;right:0;top:0;width:340px;z-index:99990;background:#fff;box-shadow:-2px 0 16px rgba(0,0,0,.12);font:13px/1.4 system-ui,sans-serif;display:flex;flex-direction:column;max-height:100vh;}',
      '#zp.zp-hide {display:none;}',
      '#zp .zph {flex:none;padding:10px 14px;background:#FF6F00;color:#fff;display:flex;justify-content:space-between;align-items:center;}',
      '#zp .zph .zpt {font-size:14px;font-weight:600;}',
      '#zp .zph .zpv {font-size:9px;background:rgba(0,0,0,.25);padding:1px 5px;border-radius:3px;margin-left:6px;}',
      '#zp .zph .zpx {background:none;border:none;color:#fff;font-size:16px;cursor:pointer;opacity:.7;padding:0 0 0 12px;}',
      '#zp .zph .zpx:hover {opacity:1;}',
      '#zp .zpbx {flex:1;overflow-y:auto;padding:10px 14px 14px;}',
      '#zp .zpbx::-webkit-scrollbar {width:4px;}',
      '#zp .zpbx::-webkit-scrollbar-thumb {background:#ddd;border-radius:2px;}',
      '#zp .zsec {margin-bottom:10px;}',
      '#zp .zsl {font-size:9px;color:#999;text-transform:uppercase;letter-spacing:.5px;margin-bottom:2px;}',
      '#zp input,#zp select {width:100%;padding:6px 8px;border:1px solid #e0e0e0;border-radius:4px;font-size:12px;box-sizing:border-box;background:#fafafa;transition:border-color .2s;}',
      '#zp input:focus,#zp select:focus {border-color:#FF6F00;outline:none;background:#fff;}',
      '#zp .zr {display:flex;gap:6px;}',
      '#zp .zr>* {flex:1;}',
      '#zp .zbtn {display:block;width:100%;padding:8px 0;border:none;border-radius:4px;font-size:13px;font-weight:600;cursor:pointer;text-align:center;transition:opacity .15s;}',
      '#zp .zbtn:active {opacity:.75;}',
      '#zp .zbtn1 {background:#FF6F00;color:#fff;}',
      '#zp .zbtn2 {background:#E53935;color:#fff;}',
      '#zp .zbtn3 {background:#4CAF50;color:#fff;}',
      '#zp .zbtn4 {background:#e0e0e0;color:#555;font-size:11px;padding:5px 0;}',
      '#zp .zbtn+.zbtn {margin-top:6px;}',
      '#zp .zchk {display:flex;align-items:center;margin:6px 0;}',
      '#zp .zchk input {width:auto;flex:none;margin-right:6px;}',
      '#zp .zchk .zred {font-size:11px;color:#E53935;font-weight:600;}',
      '#zp .zinfo {font-size:10px;text-align:center;min-height:14px;margin-top:4px;}',
      '#ztoggle {position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:99989;background:#FF6F00;color:#fff;border:none;padding:10px 5px;border-radius:6px 0 0 6px;cursor:pointer;font-size:12px;writing-mode:vertical-lr;letter-spacing:2px;}',
      '#ztoggle:hover {background:#F57C00;}',
      '#zlogwin {position:fixed;left:8px;bottom:8px;width:480px;max-height:300px;z-index:99991;background:rgba(0,0,0,.9);border-radius:6px;display:none;flex-direction:column;overflow:hidden;}',
      '#zlogwin.zl-show {display:flex;}',
      '#zlogwin .zlh {flex:none;display:flex;justify-content:space-between;align-items:center;padding:4px 10px;background:rgba(255,255,255,.06);}',
      '#zlogwin .zlh span {color:#69F0AE;font:10px Consolas,monospace;font-weight:600;}',
      '#zlogwin .zlh button {background:none;border:none;color:#888;cursor:pointer;font-size:13px;padding:0 0 0 12px;}',
      '#zlogwin .zlh button:hover {color:#fff;}',
      '#zlogwin .zlb {flex:1;overflow-y:auto;padding:4px 10px;font:11px/1.45 Consolas,monospace;color:#B2FF59;}',
      '#zlogwin .zlb::-webkit-scrollbar {width:4px;}',
      '#zlogwin .zlb::-webkit-scrollbar-thumb {background:#555;border-radius:2px;}',
      '#zlogwin .zlb .zl-err {color:#FF5252;}',
      '#zlogwin .zlb .zl-ok {color:#69F0AE;}',
      '#zlogwin .zlb .zl-warn {color:#FFD740;}',
      '#zlogwin .zlb .zl-debug {color:#80CBC4;}',
      '#zlogwin .zlb .zl-info {color:#B2FF59;}',
      '#zlogbtn {position:fixed;left:8px;bottom:8px;z-index:99991;background:#1B5E20;color:#69F0AE;border:none;padding:5px 10px;border-radius:4px;cursor:pointer;font:10px Consolas,monospace;font-weight:600;}',
      '#zlogbtn:hover {background:#2E7D32;}',
      '.zseat-row {display:flex;gap:6px;align-items:center;margin-top:3px;}',
      '.zseat-row span {flex:none;width:56px;font-size:11px;font-weight:600;color:#555;}',
      '.zseat-row select {flex:1;}',
    ].join('\n');

    // ── 日志窗 ──
    var lw = D.createElement('div'); lw.id = 'zlogwin';
    var lh = D.createElement('div'); lh.className = 'zlh';
    lh.appendChild(h('span', '', '日志'));
    var lx = D.createElement('button'); lx.textContent = '×';
    lh.appendChild(lx);
    lw.appendChild(lh);
    var lb = D.createElement('div'); lb.className = 'zlb'; lb.id = 'zlb';
    lw.appendChild(lb);
    var lgBtn = D.createElement('button'); lgBtn.id = 'zlogbtn'; lgBtn.textContent = '日志';
    var toggleLog = function () { var s = lw.classList.toggle('zl-show'); lgBtn.style.display = s ? 'none' : 'block'; };
    lx.onclick = toggleLog; lgBtn.onclick = toggleLog;

    // ── 面板 ──
    var pn = D.createElement('div'); pn.id = 'zp'; pn.className = 'zp-hide';
    var hd = D.createElement('div'); hd.className = 'zph';
    hd.appendChild(h('span', 'zpt', 'zcmu 抢座 v3.4'));
    var cb = D.createElement('button'); cb.className = 'zpx'; cb.textContent = '×'; cb.id = 'zclose';
    hd.appendChild(cb);
    var bx = D.createElement('div'); bx.className = 'zpbx';

    function sec(title) {
      var d = D.createElement('div'); d.className = 'zsec';
      if (title) { var l = D.createElement('div'); l.className = 'zsl'; l.textContent = title; d.appendChild(l); }
      return d;
    }

    // 区域
    var s1 = sec('区域');
    var areaSel = D.createElement('select'); areaSel.id = 'zarea';
    areaSel.innerHTML = '<option value="">加载中…</option>';
    areaSel.onchange = onAreaChange;
    s1.appendChild(areaSel);
    var rBtn = btn('zrefresh', '刷新区域', 'zbtn4'); rBtn.onclick = loadAreas;
    s1.appendChild(rBtn); bx.appendChild(s1);

    // 日期
    var s2 = sec('日期');
    var dSel = D.createElement('select'); dSel.id = 'zdate';
    dSel.innerHTML = '<option value="">先选区域</option>';
    s2.appendChild(dSel); bx.appendChild(s2);

    // 开抢时间
    var s3 = sec('几点开抢（留空 = 立即，填了 = 定时）');
    var r3 = D.createElement('div'); r3.className = 'zr';
    var c1 = D.createElement('div');
    var ti = inp('time', 'ztime', ''); ti.placeholder = '例 07:00'; ti.style.textAlign = 'center';
    c1.appendChild(ti);
    var c2 = D.createElement('div');
    var av = inp('number', 'zadv', '200'); av.min = '0'; av.max = '5000'; av.step = '100'; av.style.textAlign = 'center';
    c2.appendChild(av);
    r3.appendChild(c1); r3.appendChild(c2);
    s3.appendChild(r3);
    var t3 = D.createElement('div');
    t3.style.cssText = 'font-size:9px;color:#bbb;text-align:center;margin:2px 0 0;';
    t3.textContent = '时间 — 提前(ms)';
    s3.appendChild(t3); bx.appendChild(s3);

    // 获取座位
    var s4 = sec('');
    s4.appendChild(btn('zfetch', '获取可用座位', 'zbtn1'));

    // 座位选择
    ['zseat1', 'zseat2', 'zseat3'].forEach(function (sid, i) {
      var row = D.createElement('div'); row.className = 'zseat-row';
      row.appendChild(h('span', '', ['【首选】', '【次选】', '【备选】'][i]));
      var sel = D.createElement('select'); sel.id = sid;
      sel.innerHTML = '<option value="">-</option>';
      row.appendChild(sel); s4.appendChild(row);
    });
    bx.appendChild(s4);

    // 安全锁 + 开始
    var s5 = sec('');
    var sr = D.createElement('div'); sr.className = 'zchk';
    var sc = D.createElement('input'); sc.type = 'checkbox'; sc.id = 'zsafe';
    sr.appendChild(sc);
    var sl = D.createElement('span'); sl.className = 'zred'; sl.textContent = '允许自动预约';
    sr.appendChild(sl); s5.appendChild(sr);
    s5.appendChild(btn('zgo', '开始抢座', 'zbtn3'));

    // 嗅探
    var sn = btn('zsniff', '嗅探', 'zbtn4');
    sn.onclick = function () {
      sniffOn = !sniffOn;
      if (sniffOn) { sniffed = []; sn.textContent = '停止嗅探'; sn.style.background = '#FFCDD2'; pLog('嗅探开启', 'ok'); }
      else { sn.textContent = '嗅探(' + sniffed.length + ')'; sn.style.background = '#e0e0e0';
        pLog('嗅探停止: ' + sniffed.length + '条', 'ok');
        sniffed.forEach(function (r, i) { pLog('#' + (i + 1) + ': ' + r.u, 'debug'); }); }
    };
    s5.appendChild(sn);
    var info = D.createElement('div'); info.className = 'zinfo'; info.id = 'zinfo';
    s5.appendChild(info);
    // by zako + GitHub 同行
    var foot = D.createElement('div');
    foot.style.cssText = 'text-align:center;margin-top:6px;';
    foot.innerHTML = '<a href="https://github.com/xiaoshengyvlin" target="_blank" style="color:#DAA520;vertical-align:middle;margin-right:4px;display:inline-block;">' +
      '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg></a>' +
      '<span style="font-size:13px;color:#DAA520;font-weight:600;">by zako</span>';
    s5.appendChild(foot);
    bx.appendChild(s5);

    pn.appendChild(hd); pn.appendChild(bx);
    var tg = D.createElement('button'); tg.id = 'ztoggle'; tg.textContent = '抢座';

    D.body.appendChild(css);
    D.body.appendChild(lw);
    D.body.appendChild(lgBtn);
    D.body.appendChild(pn);
    D.body.appendChild(tg);

    // 事件
    tg.onclick = function () { var h = pn.classList.toggle('zp-hide'); tg.style.right = h ? '0' : '340px'; };
    cb.onclick = function () { pn.classList.add('zp-hide'); tg.style.right = '0'; };
    document.getElementById('zfetch').onclick = function () { fetchSeats(); };
    document.getElementById('zgo').onclick = function () { if (running) stop('手动停止'); else startIt(); };

    // 初始
    setTimeout(loadAreas, 600);
    pLog('面板就绪 v3.4.0', 'ok');
    var lt = sessionStorage.getItem('token') || '';
    if (lt) pLog('已检测到Token', 'ok'); else pLog('等待登录…', 'warn');
    setInterval(function () {
      var t = sessionStorage.getItem('token') || '';
      if (t && t !== lt) { lt = t; pLog('检测到登录Token', 'ok'); }
      else if (!t && lt) { lt = ''; pLog('Token已失效', 'warn'); }
    }, 2000);
  }

  // ========== 区域 ==========
  function loadAreas() {
    var sel = document.getElementById('zarea');
    sel.innerHTML = '<option value="">加载中…</option>';
    post('/api/Seat/tree', {}).then(function (r) {
      if (r.code !== 1 || !r.data) { sel.innerHTML = '<option value="">加载失败</option>'; return; }
      var rooms = [];
      (function w(ns, campus, floor) {
        if (!ns || !Array.isArray(ns)) return;
        ns.slice().sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); }).forEach(function (n) {
          if (n.levels == 1) w(n.children, n.name, '');
          else if (n.children && n.children.length > 0) w(n.children, campus, n.name);
          else if (n.type == 1 && n.id) { n._c = campus; n._f = floor; rooms.push(n); }
        });
      })(r.data, '', '');
      // 富春优先
      rooms.sort(function (a, b) {
        var o = function (n) { return n.indexOf('富春') !== -1 ? 0 : n.indexOf('滨文') !== -1 ? 1 : 2; };
        var ca = o(a._c), cb = o(b._c);
        if (ca !== cb) return ca - cb;
        return (a.sort || 0) - (b.sort || 0);
      });
      cachedAreas = rooms;
      sel.innerHTML = '';
      rooms.forEach(function (rm) {
        var o = D.createElement('option'); o.value = rm.id;
        var cn = rm._c || ''; cn = cn.indexOf('富春') !== -1 ? '富春' : cn.indexOf('滨文') !== -1 ? '滨文' : cn.slice(0, 4);
        o.textContent = '【' + cn + '】' + rm.name + '  (' + rm.TotalCount + '座)';
        sel.appendChild(o);
      });
      if (rooms.length) { sel.value = rooms[0].id; onAreaChange(); }
      pLog('已加载 ' + rooms.length + ' 个区域', 'ok');
    }).catch(function () { sel.innerHTML = '<option value="">加载失败</option>'; });
  }

  // ========== 防封：随机延迟 ==========
  function jitter(base, range) { return base + Math.floor(Math.random() * range * 2) - range; }

  var _areaTimer = 0, _fetchTimer = 0;
  function onAreaChange() {
    clearTimeout(_areaTimer);
    clearTimeout(_fetchTimer);
    _areaTimer = setTimeout(_onAreaChange, 150);
  }
  function _onAreaChange() {
    var aid = document.getElementById('zarea').value;
    var ds = document.getElementById('zdate');
    if (!aid) { ds.innerHTML = '<option value="">先选区域</option>'; return; }
    ds.innerHTML = '<option value="">加载日期…</option>';
    post('/api/Seat/date', { build_id: String(aid) }).then(function (r) {
      if (r.code !== 1 || !r.data || !r.data.length) { ds.innerHTML = '<option value="">无可用日期</option>'; return; }
      cachedDates = r.data;
      ds.innerHTML = '';
      r.data.forEach(function (d) {
        var o = D.createElement('option'); o.value = d.day;
        o.textContent = d.day + '  [' + (d.times || []).length + '段]';
        ds.appendChild(o);
      });
      var td = today();
      for (var i = 0; i < ds.options.length; i++)
        if (ds.options[i].value === td) { ds.selectedIndex = i; break; }
      clearTimeout(_fetchTimer);
      _fetchTimer = setTimeout(fetchSeats, 300);
    }).catch(function () { ds.innerHTML = '<option value="">加载失败</option>'; });
  }

  function getConfig() {
    var zt = document.getElementById('ztime').value;
    return { targetDate: document.getElementById('zdate').value, targetTime: zt || null, advanced: parseInt(document.getElementById('zadv').value) || 200, startTime: '08:30', endTime: '22:00' };
  }

  // ========== 座位 ==========
  function fetchSeats() {
    var aid = document.getElementById('zarea').value;
    var day = document.getElementById('zdate').value;
    if (!aid || !day) { pLog('请先选择区域和日期', 'err'); return; }
    if (!cachedDates.length || !cachedDates.find(function (d) { return d.day === day; })) {
      pLog('重新拉取日期…', 'debug');
      return post('/api/Seat/date', { build_id: String(aid) }).then(function (r) {
        if (r.code !== 1) return;
        cachedDates = r.data || [];
        doFetch(aid, day);
      });
    }
    doFetch(aid, day);
  }

  function doFetch(aid, day) {
    var dd = cachedDates.find(function (d) { return d.day === day; });
    if (!dd || !dd.times || !dd.times.length) { pLog('该日期无时段', 'err'); return; }
    var seg = dd.times[0];
    pLog('请求座位: ' + day + ' ' + seg.start + '~' + seg.end, 'warn');
    post('/api/Seat/seat', { area: String(aid), segment: String(seg.id), day: day, startTime: seg.start, endTime: seg.end })
      .then(function (r) {
        if (r.code !== 1) { pLog('座位请求失败 code=' + r.code, 'err'); return; }
        showSeats(r.data);
      }).catch(function (e) { pLog('异常: ' + e.message, 'err'); });
  }

  function showSeats(data) {
    var list;
    if (Array.isArray(data)) list = data;
    else if (data && data.list) list = data.list;
    else if (data && data.seats) list = data.seats;
    else { pLog('未识别座位格式', 'err'); return; }

    // 全部按号排序
    list.sort(function (a, b) { return (parseInt(a.no) || 0) - (parseInt(b.no) || 0); });

    var sm = {};
    list.forEach(function (s) { var k = s.status_name || s.status || '?'; sm[k] = (sm[k] || 0) + 1; });
    var free = list.filter(function (s) { return (s.status_name || '') === '空闲' || (s.in_label || '') === '空闲'; });
    pLog('共' + list.length + '座 空闲' + free.length + ' ' + JSON.stringify(sm), free.length ? 'ok' : 'warn');

    // 全部座位都列出来，标上空闲/占用
    ['zseat1', 'zseat2', 'zseat3'].forEach(function (sid) {
      var ss = document.getElementById(sid); if (!ss) return;
      var cur = ss.value;
      ss.innerHTML = '<option value="">-</option>';
      list.forEach(function (s) {
        var o = D.createElement('option'); o.value = s.id;
        var isFree = (s.status_name || '') === '空闲' || (s.in_label || '') === '空闲';
        o.textContent = (s.name || s.no) + (isFree ? ' ✓' : ' ✗');
        o.style.color = isFree ? '#2E7D32' : '#C62828';
        ss.appendChild(o);
      });
      if (cur) ss.value = cur;
    });
    if (free.length) pLog('可约: ' + free.slice(0, 6).map(function (s) { return s.name || s.no; }).join(' '), 'ok');
  }

  // ========== 抢座 ==========
  function startIt() {
    if (!document.getElementById('zsafe').checked) { pLog('请勾选安全锁', 'err'); return; }
    var aid = document.getElementById('zarea').value;
    if (!aid) { pLog('请选区域', 'err'); return; }
    var day = document.getElementById('zdate').value;
    if (!day) { pLog('请选日期', 'err'); return; }
    if (!document.getElementById('zseat1').value) { pLog('请先选择首选座位', 'err'); return; }
    var cfg = getConfig();
    // ★ 防封：提前量加 ±300ms 随机偏移，但不允许低于 0
    var adv = Math.max(0, cfg.advanced + Math.floor(Math.random() * 600) - 300);
    if (!cfg.targetTime) { running = true; retryCount = 0; pLog('立即模式', 'warn'); doAttempt(); upBtn(); return; }
    startTime = new Date(day + 'T' + cfg.targetTime + ':00').getTime() - adv;
    if (startTime <= Date.now()) { running = true; pLog('时间已过，立即开始', 'warn'); doAttempt(); upBtn(); return; }
    pLog('定时: ' + day + ' ' + cfg.targetTime + ' (提前' + adv + 'ms)', 'ok'); running = true; upBtn(); tick();
  }

  var _lastHadTarget = true;
  function nextAttempt(delay) {
    if (!running) return;
    var ms = delay || (_lastHadTarget ? jitter(800, 150) : jitter(4000, 1000));
    retryTimer = setTimeout(function () { doAttempt(); }, ms);
  }

  function tick() {
    if (!running) return;
    var r = startTime - Date.now(), el = document.getElementById('zinfo');
    if (r > 0) { var m = Math.floor(r / 60000), s = Math.floor((r % 60000) / 1000); if (el) el.textContent = '倒计时 ' + pad(m) + ':' + pad(s); setTimeout(tick, 200); }
    else { if (el) { el.textContent = '开抢中…'; el.style.color = '#4CAF50'; } doAttempt(); }
  }

  function doAttempt() {
    if (!document.getElementById('zsafe').checked) { stop('安全锁已关闭'); return; }
    retryCount++;
    var cfg = getConfig(), day = cfg.targetDate || today(), st = cfg.startTime, et = cfg.endTime;
    var aid = document.getElementById('zarea').value;
    pLog('第' + retryCount + '次尝试', 'warn');
    post('/api/Seat/date', { build_id: String(aid) }).then(function (dr) {
      if (dr.code !== 1) { pLog('日期API失败', 'debug'); nextAttempt(); return; }
      var dd = (dr.data || []).find(function (d) { return d.day === day; }) || (dr.data || [])[0];
      if (!dd || !dd.times || !dd.times.length) { nextAttempt(); return; }
      var seg = dd.times.find(function (t) { return t.start <= st && t.end >= et; }) || dd.times[0];
      if (!seg) { nextAttempt(); return; }
      return post('/api/Seat/seat', { area: String(aid), segment: String(seg.id), day: dd.day, startTime: seg.start, endTime: seg.end }).then(function (sr) {
        if (sr.code !== 1) { nextAttempt(); return; }
        var list;
        if (Array.isArray(sr.data)) list = sr.data;
        else if (sr.data && sr.data.list) list = sr.data.list;
        else if (sr.data && sr.data.seats) list = sr.data.seats;
        else { nextAttempt(); return; }
        var free = list.filter(function (s) { return (s.status_name || '') === '空闲' || (s.in_label || '') === '空闲'; });
        free.sort(function (a, b) { return (parseInt(a.no) || 0) - (parseInt(b.no) || 0); });
        if (!free.length) { pLog('当前无空位', 'debug'); _lastHadTarget = false; nextAttempt(); return; }
        // 按首选→次选→备选匹配
        var seat = null, lb = '';
        ['zseat1', 'zseat2', 'zseat3'].forEach(function (sid, i) {
          if (seat) return;
          var vid = document.getElementById(sid).value;
          if (!vid) return;
          var m = free.find(function (s) { return String(s.id) === String(vid); });
          if (m) { seat = m; lb = ['首选', '次选', '备选'][i]; }
        });
        if (!seat) { pLog('目标座位均被占用，等待…', 'debug'); _lastHadTarget = false; nextAttempt(); return; }
        _lastHadTarget = true;
        var sid = seat.id || seat.no;
        pLog('有空位！预约: ' + (seat.name || seat.no) + ' (' + lb + ')', 'warn');
        return postE('/api/Seat/confirm', { seat_id: String(sid), area: String(aid), segment: String(seg.id), day: dd.day, startTime: seg.start, endTime: seg.end }).then(function (cr) {
          if (cr.code === 1) { pLog('预约成功！！！', 'ok'); stop('成功'); alert('抢座成功！'); }
          else { pLog('预约失败: code=' + cr.code + ' ' + (cr.msg || ''), 'err'); nextAttempt(); }
        });
      });
    }).catch(function (e) { pLog('错误: ' + e.message, 'err'); nextAttempt(); });
  }

  function stop(msg) { running = false; if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; } pLog(msg || '已停止', 'warn'); var el = document.getElementById('zinfo'); if (el) el.textContent = ''; upBtn(); }
  function upBtn() { var b = document.getElementById('zgo'); if (b) { b.textContent = running ? '停止' : '开始抢座'; b.className = 'zbtn ' + (running ? 'zbtn2' : 'zbtn3'); } }

  // ========== 启动 ==========
  (function wait() { if (D.body) buildUI(); else setTimeout(wait, 200); })();
})();

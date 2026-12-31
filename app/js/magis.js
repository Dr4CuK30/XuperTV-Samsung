(function () {
  'use strict';

  var KEY_HEX = 'db5ddfdb869cff5e1beffe1cd37fdadb4f7fdfcdde69dd5b';
  var HOSTS = [
    'edastu.udigkkrc.com', 'brkhzs.udigkkrc.com', 'mptec.dhkrxuzcy.com',
    'ftmrmy.jdfey0cd.com', 'fuxok.nguvmqhpk.com', 'eajmnp.hcgv1dt8.com',
    'hinumz.a878kkoyc.com', 'krdwvd.swcaw7qx.com', 'osuhk.m3x8o50te.com',
    'oogoy.f30c96w8.com'
  ];
  var PORTAL_CODE = 'masnew';
  var APP_ID = 'com.android.msandroid';
  var APK_VERSION = '49920';
  var APK_VER_HEADER = '49920';
  var SPKG_VER = '2024-12-06 10:43:45_33_13_';
  var CLIENT_META_SALT = '213f24ac-14b7-4c03-a209-383ead1b014f';
  var USER_AGENT = 'okhttp/3.12.12';
  var SNTOKEN_SALT = 'ntFT65w6itH!lHCPw7D=@qnsFC5adD28';
  var FIXED_MAC = '02:00:00:00:00:00';
  var FIXED_RESERVE1 = '583442714b345572434a4d5769637461545a735936413d3d';
  var FIXED_DRM_ID = '0iSGEyv2EqiS/nqI/I3hqdu12irw5Q3/uqrWvRFx9bM=';
  var UA_CDN = 'Ranger/4.9.4-17294ac0';
  var SHARED_EMAIL = 'kinoplayer@outlook.es';
  var SHARED_PASSWORD_SALT = 'cloudstream';
  var SHARED_PASSWORD_RAW = 'Cris2337677';
  var SEED_URL = 'https://raw.githubusercontent.com/cristianco7/XUPER-HYDRA-PORT-WEBOS/seeds/seeds.json';
  var KINO_SEED_URL = 'https://x.xkplugins.site/seed';
  var KINO_BEARER = 'UPdTgzYTsjit9K1MvT_KbCMnXOLOXeeWn3fYzluESfY';

  var ROOT_CODES = { featured: 'masnew_featured', movies: 'masnew_movies', series: 'masnew_series', anime: 'masnew_anime', kids: 'masnew_kids', free: 'masnew_free' };
  var ROOT_CATEGORY = { featured: 'destacado', movies: 'pelicula', series: 'serie', anime: 'anime', kids: 'infantil', free: 'gratis' };
  var DEVICE_FIXED = { loginType: '2', appLanguage: 'en', hardwareInfo: 'ranchu', model: 'sdk_gphone64_arm64', product: 'sdk_gphone64_arm64', cpu: 'arm64-v8a', B29: '', reserve1: FIXED_RESERVE1, deviceToken: '', drmId: FIXED_DRM_ID, sdkVer: 33 };
  var FINGERPRINT_FIXED = { board: 'goldfish_arm64', brand: 'google', cpuAbi: 'arm64-v8a', device: 'emu64a', diskInfo: '8GB', display: 'sdk_gphone64_arm64', fingerprint: 'google/sdk_gphone64_arm64/emu64a:14/UE1A.230829.036/11228894:user/release-keys', hardware: 'ranchu', host: 'abfarm', manufacturer: 'Google', ramSize: '4GB', romSize: '8GB', tags: 'release-keys', verId: '' };
  var SESSION_DEAD = { aaa100027: 1, aaa100028: 1, aaa100080: 1, aaa100082: 1, aaa100083: 1, portal200001: 1 };
  var GEO_BLOCKED = 'portal100024';
  var SESSION_KEY = 'faro.magis.session';
  var SEEDS_KEY = 'faro.magis.seeds';
  var SESSION_MAX_AGE = 216e5;

  function dbg(msg) { console.log('[magis] ' + msg); }

  var session = { sn: '', userId: '', userToken: '', snToken: '', ready: false, usesSeed: false, isShared: false, at: 0 };
  var seedPool = [];
  var seedsAt = 0;
  var preferredHost = '';
  var hostIdx = 0;
  var callQueue = [];
  var busy = false;
  var lastCallAt = 0;
  var RATE_MS = 500;
  var itemCache = {};
  var typeCache = {};

  function trim(v) { return v == null ? '' : String(v).replace(/^\s+|\s+$/g, ''); }
  function text(v) { return v == null ? '' : String(v); }
  function randomHex(n) {
    var h = '';
    for (var i = 0; i < n; i++) h += ('0' + Math.floor(Math.random() * 256).toString(16)).slice(-2);
    return h;
  }
  function uuidV4() {
    var hex = randomHex(16).split('');
    hex[12] = '4'; hex[16] = '89ab'[Math.floor(Math.random() * 4)];
    var s = hex.join('');
    return s.slice(0,8) + '-' + s.slice(8,12) + '-' + s.slice(12,16) + '-' + s.slice(16,20) + '-' + s.slice(20,32);
  }

  function encrypt(json) { return window.CryptoDES.encryptBody(JSON.stringify(json), KEY_HEX); }
  function decrypt(hexStr) { return JSON.parse(window.CryptoDES.decryptBlob(hexStr, KEY_HEX)); }

  function deviceDict() {
    var d = {};
    for (var k in DEVICE_FIXED) d[k] = DEVICE_FIXED[k];
    d.apkVersion = APK_VERSION; d.sysVersion = SPKG_VER; d.appId = APP_ID; d.sn = session.sn;
    return d;
  }

  function resolveDoH(hostname, cb) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', 'https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(hostname) + '&type=A', true);
    xhr.setRequestHeader('Accept', 'application/dns-json');
    xhr.timeout = 5000;
    xhr.onload = function () {
      try {
        var r = JSON.parse(xhr.responseText);
        var answers = r.Answer || [];
        for (var i = 0; i < answers.length; i++) {
          if (answers[i].type === 1) return cb(null, answers[i].data);
        }
        cb(new Error('no A record'));
      } catch (e) { cb(e); }
    };
    xhr.onerror = function () { cb(new Error('DoH failed')); };
    xhr.ontimeout = function () { cb(new Error('DoH timeout')); };
    xhr.send();
  }

  var dohCache = {};
  var DOH_TTL = 300000;

  function resolveHost(hostname, cb) {
    var cached = dohCache[hostname];
    if (cached && Date.now() - cached.at < DOH_TTL) return cb(null, cached.ip);
    resolveDoH(hostname, function (err, ip) {
      if (err) return cb(err);
      dohCache[hostname] = { ip: ip, at: Date.now() };
      cb(null, ip);
    });
  }

  // En browser/webview no se puede setear User-Agent (es forbidden header) y el
  // portal lo valida: responde portal200001 si no es 'okhttp/3.12.12'. Por eso
  // reencaminamos las requests por un proxy que inyecta el User-Agent correcto.
  //   - Si la página se sirve desde localhost, usamos /magis-proxy del dev-server.
  //   - En TV: localStorage 'faro.magis.proxy' = 'http://<host-en-lan>:8123'
  //     (apunta a un server Node.js corriendo dev-server.js en la LAN).
  function proxyBase() {
    try {
      // En el TV (Tizen) se habla directo con el portal: <access origin="*"> lo permite.
      if (window.tizen || (window.webapis && window.webapis.avplay)) { return null; }
      // En navegador (PC) todo pasa por el proxy del dev-server.
      var custom = localStorage.getItem('faro.magis.proxy');
      if (custom && /^https?:\/\//.test(custom)) { return custom.replace(/\/+$/, ''); }
      // Abierto como archivo (file://) no admite rutas relativas: usa el dev-server por defecto.
      return location.protocol === 'file:' ? 'http://localhost:8123' : '';
    } catch (e) { return null; }
  }

  function postPortal(action, body, cb) {
    var bodyStr;
    try { bodyStr = encrypt(body); } catch (e) { return cb(e); }

    var hosts = HOSTS.slice();
    if (preferredHost) {
      var pi = hosts.indexOf(preferredHost);
      if (pi > 0) { hosts.splice(pi, 1); hosts.unshift(preferredHost); }
    }

    var idx = 0;
    var done = false;
    var lastErr = null;
    var proxyPrefix = proxyBase();
    var proxyMode = proxyPrefix !== null;

    function sendRequest(target, host, proto, onFail) {
      if (done) return;
      var traceId = uuidV4();
      var clientMeta = window.MD5(traceId + CLIENT_META_SALT);
      var portalPath = '/api/portalCore/' + action;
      var url;
      if (proxyMode) {
        url = proxyPrefix + '/magis-proxy?host=' + encodeURIComponent(host) + '&path=' + encodeURIComponent(portalPath);
        dbg('POST [proxy] ' + host.substring(0, 20) + '... /' + action);
      } else {
        url = proto + '://' + target + portalPath;
        dbg('POST ' + proto + '://' + target.substring(0, 20) + '... /' + action);
      }
      var xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.setRequestHeader('apk', APP_ID);
      xhr.setRequestHeader('apkVer', APK_VER_HEADER);
      xhr.setRequestHeader('spkgVer', SPKG_VER);
      xhr.setRequestHeader('X-Request-Trace', traceId);
      xhr.setRequestHeader('X-Client-Meta', clientMeta);
      xhr.setRequestHeader('Content-Type', 'application/json;charset=utf-8');
      if (!proxyMode && target !== host) xhr.setRequestHeader('Host', host);
      xhr.timeout = 8000;
      xhr.onload = function () {
        if (done) return;
        try {
          var resp = JSON.parse(xhr.responseText);
          var rc = resp.returnCode == null ? '' : String(resp.returnCode);
          if (rc !== '' && rc !== '0') {
            var err = new Error(action + ' -> ' + rc + ' ' + text(resp.errorMessage));
            err.portalCode = rc;
            // El host respondió correctamente: un returnCode de negocio (p. ej.
            // portal100008 "节目不存在") es idéntico en cualquier host, así que
            // rotar por los demás solo añade viajes de red inútiles. Devolvemos ya.
            done = true;
            preferredHost = host;
            return cb(err);
          }
          done = true;
          preferredHost = host;
          if (typeof resp.data === 'string' && resp.data !== '') {
            try { return cb(null, decrypt(resp.data)); } catch (de) { lastErr = de; return onFail(); }
          }
          cb(null, resp.data != null ? resp.data : resp);
        } catch (pe) { lastErr = pe; onFail(); }
      };
      xhr.onerror = function () { if (!done) { dbg('ERR net ' + target.substring(0,20)); lastErr = new Error('network error on ' + host); onFail(); } };
      xhr.ontimeout = function () { if (!done) { dbg('ERR timeout ' + target.substring(0,20)); lastErr = new Error('timeout on ' + host); onFail(); } };
      xhr.send(bodyStr);
    }

    function tryHost() {
      if (done || idx >= hosts.length) { if (!done) { done = true; dbg('FAIL todos los hosts agotados'); cb(lastErr || new Error('portal no respondió')); } return; }
      var host = hosts[idx++];

      if (proxyMode) {
        sendRequest(host, host, 'https', tryHost);
        return;
      }

      var directFail = function () {
        dbg('DoH resolviendo ' + host.substring(0,20) + '...');
        resolveHost(host, function (dohErr, ip) {
          if (dohErr || !ip) { dbg('DoH falló: ' + (dohErr ? dohErr.message : 'sin IP')); return tryHost(); }
          dbg('DoH OK -> ' + ip);
          sendRequest(ip, host, 'https', function () {
            sendRequest(ip, host, 'http', tryHost);
          });
        });
      };

      sendRequest(host, host, 'https', function () {
        sendRequest(host, host, 'http', directFail);
      });
    }

    tryHost();
  }

  function call(action, params, opts, cb) {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    opts = opts || {};
    callQueue.push(function (release) {
      var body = {};
      if (opts.baseFields !== false) {
        body.portalCode = PORTAL_CODE;
        body.userId = session.userId;
        body.userToken = session.userToken;
      }
      var dev = deviceDict();
      for (var k in dev) body[k] = dev[k];
      for (var p in params) body[p] = params[p];

      postPortal(action, body, function (err, data) {
        release();
        if (err) dbg('call ' + action + ' err: ' + (err.portalCode || '') + ' ' + err.message);
        if (data) dbg('call ' + action + ' OK');
        var isVerRefused = err && err.portalCode && ('portal200001' === err.portalCode || /200001|版本已停止使用/i.test(err.message || ''));
        if (err && err.portalCode && (SESSION_DEAD[err.portalCode]) && !isVerRefused && !opts._retried && opts.baseFields !== false) {
          dbg('sesión muerta, reintentando...');
          session.ready = false; session.userId = ''; session.userToken = '';
          return ensureSession(function (sErr) {
            if (sErr) return cb(err);
            opts._retried = true;
            call(action, params, opts, cb);
          });
        }
        cb(err, data);
      });
    });
    drainQueue();
  }

  function drainQueue() {
    if (busy || !callQueue.length) return;
    var wait = lastCallAt + RATE_MS - Date.now();
    if (wait > 0) return setTimeout(drainQueue, wait);
    busy = true;
    lastCallAt = Date.now();
    var job = callQueue.shift();
    job(function () { busy = false; drainQueue(); });
  }

  function saveSession() {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ sn: session.sn, userId: session.userId, userToken: session.userToken, snToken: session.snToken, isShared: session.isShared, at: session.at })); } catch (e) {}
  }
  function loadSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SESSION_KEY));
      if (!s || !s.userId || !s.userToken) return false;
      if (Date.now() - s.at > SESSION_MAX_AGE) return false;
      session.sn = s.sn; session.userId = s.userId; session.userToken = s.userToken; session.snToken = s.snToken || '';
      session.isShared = !!s.isShared; session.at = s.at; session.ready = true;
      return true;
    } catch (e) { return false; }
  }

  function fetchSeeds(cb) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', SEED_URL + '?_t=' + Date.now(), true);
    xhr.timeout = 8000;
    xhr.onload = function () {
      try {
        var r = JSON.parse(xhr.responseText);
        var seeds = r.seeds || r;
        if (seeds && seeds.length) { seedPool = seeds; seedsAt = Date.now(); try { localStorage.setItem(SEEDS_KEY, JSON.stringify({ at: seedsAt, seeds: seedPool })); } catch (e) {} }
        cb(null);
      } catch (e) { cb(e); }
    };
    xhr.onerror = function () { cb(new Error('seeds fetch failed')); };
    xhr.ontimeout = function () { cb(new Error('seeds timeout')); };
    xhr.send();
  }

  function fetchKinoSeed(cb) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', KINO_SEED_URL, true);
    xhr.setRequestHeader('Authorization', 'Bearer ' + KINO_BEARER);
    xhr.setRequestHeader('X-Plugin-Version', '3.1.1');
    xhr.timeout = 6000;
    xhr.onload = function () {
      try {
        var r = JSON.parse(xhr.responseText);
        var s = r && r.seed;
        if (!s || !s.userId || !s.userToken) return cb(new Error('invalid kino seed'));
        var exp = r.expires_at ? Math.floor(r.expires_at / 1000) : Math.floor(Date.now() / 1000 + 28800);
        cb(null, { userId: trim(s.userId), userToken: trim(s.userToken), sn: trim(s.sn || '').toLowerCase(), exp: exp });
      } catch (e) { cb(e); }
    };
    xhr.onerror = function () { cb(new Error('kino failed')); };
    xhr.ontimeout = function () { cb(new Error('kino timeout')); };
    xhr.send();
  }

  function pickSeed() {
    for (var i = 0; i < seedPool.length; i++) {
      var s = seedPool[i];
      if (s && trim(s.userId) && trim(s.userToken)) {
        if (s.exp && (s.exp * 1000 - Date.now() < 3e5)) continue;
        return s;
      }
    }
    return null;
  }

  function adoptSeed(s) {
    session.userId = trim(s.userId); session.userToken = trim(s.userToken);
    session.sn = trim(s.sn || '').toLowerCase(); session.snToken = '';
    session.ready = true; session.usesSeed = true; session.at = Date.now();
  }

  function loginShared(cb) {
    var passHash = window.MD5(SHARED_PASSWORD_RAW + SHARED_PASSWORD_SALT);
    call('v8/login', {
      accountType: '2', userName: SHARED_EMAIL, password: passHash,
      type: '1', macAddr: FIXED_MAC, areaCode: '', verificationCode: '',
      verificationToken: '', matadata: '', signdata: '', channel: 'default'
    }, { baseFields: false }, function (err, res) {
      if (err) return cb(err);
      var uid = trim(res && res.userId), tok = trim(res && res.userToken);
      if (!uid || !tok) return cb(new Error('login sin credenciales'));
      session.userId = uid; session.userToken = tok;
      session.sn = trim(res && res.sn || '').toLowerCase();
      session.ready = true; session.usesSeed = false; session.isShared = true;
      session.at = Date.now(); saveSession();
      dbg('sesión compartida activa');
      cb(null);
    });
  }

  var sessionStarting = false;
  var sessionWaiters = [];

  function ensureSession(cb) {
    dbg('ensureSession ready=' + session.ready + ' userId=' + (session.userId ? session.userId.substring(0,8) + '...' : 'none'));
    if (session.ready && session.userId && session.userToken) {
      if (Date.now() - session.at < SESSION_MAX_AGE) { dbg('sesión vigente'); return cb(null, session); }
      dbg('sesión expirada'); session.ready = false;
    }
    sessionWaiters.push(cb);
    if (sessionStarting) return;
    sessionStarting = true;

    var finish = function (err) {
      sessionStarting = false;
      var w = sessionWaiters.slice(); sessionWaiters = [];
      for (var i = 0; i < w.length; i++) w[i](err, err ? null : session);
    };

    var fp = {};
    for (var k in FINGERPRINT_FIXED) fp[k] = FINGERPRINT_FIXED[k];
    fp.androidId = randomHex(8); fp.cpuId = randomHex(8); fp.serialNumber = randomHex(8);
    fp.etheMac = randomHex(6).replace(/(..)(?=.)/g, '$1:');
    fp.gatewayMac = randomHex(6).replace(/(..)(?=.)/g, '$1:');
    fp.wifiMac = randomHex(6).replace(/(..)(?=.)/g, '$1:');

    var tryActivation = function () {
      dbg('tryActivation iniciando...');
      call('v3/snToken', fp, { baseFields: false }, function (err, res) {
        if (err) { dbg('snToken error: ' + err.message); return rescue(err); }
        dbg('snToken resp: ' + JSON.stringify(res).substring(0, 120));
        var snt = trim(res && res.snToken);
        if (!snt) { dbg('snToken vacío en respuesta'); return rescue(new Error('no snToken')); }
        var sn = trim(res && res.sn) || window.MD5(snt + SNTOKEN_SALT);
        session.snToken = snt; session.sn = sn.toLowerCase();
        dbg('snToken OK, llamando v8/active...');
        call('v8/active', { snToken: snt, authVersion: '', authCode: '', preCode: '' },
          { baseFields: false }, function (aErr, aRes) {
            if (aErr) { dbg('active error: ' + aErr.message); return rescue(aErr); }
            dbg('active resp: ' + JSON.stringify(aRes).substring(0, 120));
            var uid = trim(aRes && aRes.userId), tok = trim(aRes && aRes.userToken);
            if (!uid || !tok) { dbg('active sin credenciales'); return rescue(new Error('activación sin credenciales')); }
            session.userId = uid; session.userToken = tok; session.ready = true;
            session.usesSeed = false; session.isShared = false; session.at = Date.now();
            dbg('sesión activa uid=' + uid.substring(0, 8) + '...');
            saveSession(); finish(null);
          });
      });
    };

    var rescue = function (origErr) {
      dbg('activación falló: ' + (origErr.message || origErr) + '. Intentando semillas...');
      fetchKinoSeed(function (kErr, kSeed) {
        if (!kErr && kSeed) { adoptSeed(kSeed); dbg('semilla Kino activa'); return finish(null); }
        dbg('Kino falló: ' + (kErr ? kErr.message : 'sin seed') + '. Intentando GitHub...');
        fetchSeeds(function () {
          var s = pickSeed();
          if (s) { adoptSeed(s); dbg('semilla GitHub activa (userId=' + s.userId.substring(0,8) + '...)'); return finish(null); }
          dbg('Sin semillas válidas. Intentando login compartido...');
          loginShared(function (lErr) {
            if (lErr) { dbg('login compartido falló: ' + lErr.message); return finish(origErr); }
            finish(null);
          });
        });
      });
    };

    tryActivation();
  }

  function imageOf(e, type) {
    var list = e && e.posterList;
    if (list && list.length) {
      for (var i = 0; i < list.length; i++)
        if (list[i] && list[i].fileType === type && trim(list[i].fileUrl)) return trim(list[i].fileUrl);
    }
    if (type === 'poster') return trim(e.posterUrl || e.poster || e.coverUrl || e.cover || e.iconUrl || e.icon || e.imageUrl || e.image || '');
    if (type === 'stage') return trim(e.backdropUrl || e.backdrop || e.landscapeUrl || e.landscape || e.wideImage || e.bannerImage || '');
    return trim(e.iconUrl || e.icon || e.posterUrl || e.poster || '');
  }

  function genresOf(e) {
    var t = text(e && e.tags); if (!t) return [];
    return t.split(',').map(function (g) { return trim(g); }).filter(Boolean);
  }

  function itemFromAsset(e, cat, row) {
    if (!e) return null;
    var id = trim(e.contentId || e.vodId || e.programId || e.id);
    if (!id) return null;
    return {
      id: id, title: text(e.name || e.title || e.programName),
      poster: imageOf(e, 'poster'), backdrop: imageOf(e, 'stage'), icon: imageOf(e, 'icon'),
      kind: /系列|teleplay|serie/i.test(text(e.columnType || e.vodType || '')) ? 'serie' : 'película',
      type: /系列|teleplay|serie/i.test(text(e.columnType || e.vodType || '')) ? 'teleplay' : 'movie',
      category: cat || '', row: row || '',
      score: text(e.score || e.rate || ''), year: text(e.year || ''),
      duration: text(e.duration || ''), genres: genresOf(e),
      director: text(e.director || ''), actors: text(e.actor || e.actors || ''),
      synopsis: text(e.introduce || e.description || e.synopsis || e.shortDescription || ''),
      streamUrl: text(e.streamUrl || e.stream_url || '')
    };
  }

  function itemsFromTree(data, root) {
    var out = [], seen = {};
    var cols = (data && (data.recommendList || data.columnList)) || [];
    for (var c = 0; c < cols.length; c++) {
      var col = cols[c];
      var rowName = trim(col && col.name);
      var assets = (col && (col.assetList || col.itemList)) || [];
      // Algunas columnas vienen con un solo item (el columna misma como asset).
      if ((!assets || !assets.length) && col && col.id) {
        var single = itemFromAsset(col, ROOT_CATEGORY[root] || '', rowName);
        if (single && !seen[single.id]) { seen[single.id] = true; itemCache[single.id] = single; out.push(single); }
        continue;
      }
      for (var a = 0; a < assets.length; a++) {
        var item = itemFromAsset(assets[a], ROOT_CATEGORY[root] || '', rowName);
        if (item && !seen[item.id]) { seen[item.id] = true; itemCache[item.id] = item; out.push(item); }
      }
    }
    return out;
  }

  /* ---- Public API ---- */

  function home(root, page, cb) {
    if (typeof root === 'function') { cb = root; root = 'movies'; page = 1; }
    if (typeof page === 'function') { cb = page; page = 1; }
    root = ROOT_CODES[root] ? root : 'movies';
    page = Math.max(1, parseInt(page, 10) || 1);
    ensureSession(function (err) {
      if (err) return cb(err);
      call('getNextColumns', { columnCode: ROOT_CODES[root], pageNum: page, pageSize: 60, version: '' }, function (cErr, data) {
        if (cErr) return cb(cErr);
        var items = itemsFromTree(data, root);
        var cols = (data && (data.recommendList || data.columnList)) || [];
        var columns = cols.map(function (c) {
          return { id: c.columnId || c.id, name: trim(c.name), total: parseInt(c.assetListTotalSize, 10) || 0 };
        });
        cb(null, { root: root, pageNum: page, items: items, columns: columns });
      });
    });
  }

  function search(query, page, cb) {
    if (typeof page === 'function') { cb = page; page = 1; }
    var q = trim(query); if (!q) return cb(null, { items: [] });
    ensureSession(function (err) {
      if (err) return cb(err);
      call('v3/searchByName', { value: q, type: '1', columnId: '', filter: '', pageNum: page, pageSize: 50 }, function (sErr, res) {
        if (sErr) return cb(sErr);
        var items = [], seen = {};
        var searchItems = (res && res.searchItemList) || [];
        for (var i = 0; i < searchItems.length; i++) {
          var list = (searchItems[i] && searchItems[i].itemList) || [];
          for (var j = 0; j < list.length; j++) {
            var item = itemFromAsset(list[j], '', '');
            if (item && !seen[item.id]) { seen[item.id] = true; itemCache[item.id] = item; items.push(item); }
          }
        }
        cb(null, { items: items, total: res && res.totalSize });
      });
    });
  }

  function detail(contentId, cb, opts) {
    opts = opts || {};
    var id = trim(contentId); if (!id) return cb(new Error('no contentId'));
    var cached = itemCache[id] || null;
    // type "0" = series, "1" = películas. Orden de preferencia: el que ya funcionó
    // para este id, luego la pista de quien llama (p. ej. temporadas de una serie),
    // luego el tipo del catálogo. Si falla, se prueba el otro. Así evitamos gastar
    // el primer intento cuando ya sabemos que es una serie.
    var primaryType = typeCache[id] || opts.type ||
      ((cached && (cached.kind === 'serie' || cached.type === 'teleplay')) ? '0' : '1');
    ensureSession(function (err) {
      if (err) return cb(err);
      var tryCall = function (callType, isRetry) {
        call('v4/getItemData', { contentId: id, type: callType, sortType: '0', language: 'en', macAddr: FIXED_MAC }, function (dErr, res) {
          if (dErr && !isRetry) { return tryCall(callType === '1' ? '0' : '1', true); }
          if (!dErr) { typeCache[id] = callType; }
          var fallbackItem = itemCache[id] || cached;
          if (dErr) { return fallbackItem ? cb(null, { item: fallbackItem, episodes: [], seasons: [] }) : cb(dErr); }
          var asset = res && res.assetData;
          if (!asset) { return fallbackItem ? cb(null, { item: fallbackItem, episodes: [], seasons: [] }) : cb(new Error('sin datos')); }
          var item = itemFromAsset(asset, (itemCache[id] || {}).category || '', (itemCache[id] || {}).row || '');
          if (item) itemCache[item.id] = item;
          var episodes = [], progs = asset.simpleProgramList || [];
          for (var i = 0; i < progs.length; i++) {
            var p = progs[i]; if (!p || !trim(p.contentId)) continue;
            episodes.push({
              id: trim(p.contentId), title: text(p.name),
              number: (p.seriesNumber == null) ? i + 1 : p.seriesNumber,
              duration: text(p.duration), quality: text(p.quality),
              picture: text(p.picture || p.pic || p.image || p.cover || p.posterUrl || p.poster),
              synopsis: text(p.description || p.desc || p.synopsis || p.shortDescription || p.introduce)
            });
          }
          var seasons = [], sameSeason = asset.sameSeasonSeriesList || [];
          for (var s = 0; s < sameSeason.length; s++) {
            if (sameSeason[s] && trim(sameSeason[s].contentId))
              seasons.push({ id: trim(sameSeason[s].contentId), number: sameSeason[s].seasonNumber });
          }
          cb(null, { item: item, episodes: episodes, seasons: seasons });
        });
      };
      tryCall(primaryType, false);
    });
  }

  function resolve(contentId, seriesContentId, cb) {
    ensureSession(function (err) {
      if (err) return cb(err);
      call('v10/startPlayVOD', {
        contentId: trim(contentId), seriesContentId: trim(seriesContentId || ''),
        startTime: 0, type: '1', columnId: 0, authType: ''
      }, { urgent: true }, function (pErr, pRes) {
        if (pErr) return cb(pErr);
        var ep = pRes && pRes.episodeList && pRes.episodeList[0];
        if (!ep) return cb(new Error('sin episodio'));
        var tracks = [], all = (ep.totalMovieList || []);
        for (var t = 0; t < all.length; t++) {
          var ml = (all[t] && all[t].movieList) || [];
          for (var m = 0; m < ml.length; m++) if (ml[m] && trim(ml[m].contentId)) tracks.push(ml[m]);
        }
        if (!tracks.length) return cb(new Error('sin pistas'));
        tracks.sort(function (a, b) { return mediaScore(a) - mediaScore(b); });
        call('v15/getSlbInfo', {
          hasPay: '0', userIdentity: '1', type: 'merge', appVer: APK_VERSION, lang: 'es',
          encMediaSupported: 1, liveCodeList: ['masnew_live'], appParams: '', reserve1: FIXED_RESERVE1, pipFlag: '0'
        }, function (slbErr, slbRes) {
          if (slbErr) return cb(slbErr);
          // Dos filtros:
          // 1) sign_type=cfl: los CDN con sign_type=cs rechazan con 403 porque
          //    el token de la app solo lo acepta cfl (XUPER lo documenta).
          // 2) Cert TLS válido: muchos hosts cfl apuntan a CacheFly, que sirve
          //    *.cachefly.net — AVPlay rechaza con PLAYER_ERROR_CONNECTION_FAILED
          //    porque no coincide con el hostname apuntado. Preferir hosts con
          //    cdn_id que apunte a infraestructura con cert válido (Google
          //    Media, etc.) antes que CacheFly.
          var cdnList = (slbRes && slbRes.cdn_list) || [];
          function certLikelyValid(entry) {
            var id = trim(entry && entry.cdn_id).toLowerCase();
            // CacheFly: cert *.cachefly.net no matchea hostnames custom.
            if (/cachefly|cyx_vod_mgs/.test(id)) return false;
            return true;
          }
          var cflCert = null, cflAny = null, csAny = null;
          for (var c = 0; c < cdnList.length; c++) {
            var entry = cdnList[c];
            if (!entry || entry.tag !== 'vod') continue;
            var urls = entry.url_list || [];
            for (var u = 0; u < urls.length; u++) {
              if (!urls[u] || trim(urls[u].tag) !== 'free') continue;
              var authStr = trim(urls[u].url);
              var isCfl = (trim(urls[u].sign_type) === 'cfl') || /(?:^|&)sign_type=cfl(?:&|$)/.test(authStr);
              // Usar HTTP plano: muchos hosts cfl apuntan a CacheFly cuyo cert
              // es *.cachefly.net y no coincide con el hostname apuntado. Por
              // HTTPS AVPlay rechaza (PLAYER_ERROR_CONNECTION_FAILED); por HTTP
              // el CDN sirve el TS igual, sin validación de cert. El contenido
              // no es sensible (ya va firmado en la URL/headers).
              var addr = trim(entry.main_addr).replace(/^https?:\/\//, '');
              var slot = { base: 'http://' + addr, auth: authStr };
              if (isCfl && certLikelyValid(entry) && !cflCert) cflCert = slot;
              else if (isCfl && !cflAny) cflAny = slot;
              else if (!csAny) csAny = slot;
            }
          }
          var vodCdn = cflCert || cflAny || csAny;
          if (!vodCdn) return cb(new Error('sin CDN de vod'));
          var base = vodCdn.base; if (!/^https?:\/\//.test(base)) base = 'http://' + base;
          function toStream(track) {
            var fmt = trim(track.videoFormat).toLowerCase() === 'ts' ? 'ts' : 'mp4';
            var license = trim((track.licenseList && track.licenseList[0] && track.licenseList[0].license) || '');
            return {
              url: base.replace(/\/+$/, '') + '/vod/' + trim(track.contentId) + '_media.' + fmt,
              headers: { 'Content-Auth': vodCdn.auth, 'Content-License': license, 'User-Agent': UA_CDN, App: APP_ID, 'App-Version': APK_VERSION },
              mime: fmt === 'ts' ? 'video/mp2t' : 'video/mp4',
              quality: trim(track.quality),
              audio: trim(track.audioInfo).split(',').map(trim).filter(Boolean)
            };
          }
          var byQuality = {};
          var qualities = tracks.map(toStream).filter(function (q) {
            if (byQuality[q.quality]) return false;
            byQuality[q.quality] = true;
            return true;
          });
          var best = qualities[0];
          cb(null, {
            url: best.url, headers: best.headers, mime: best.mime, quality: best.quality, audio: best.audio,
            qualities: qualities.sort(function (a, b) { return (parseInt(b.quality, 10) || 0) - (parseInt(a.quality, 10) || 0); }),
            subtitles: (ep.subtitleList || []).filter(function (s) { return s && s.file && s.file[0]; }).map(function (s) {
              return { lang: trim(s.language), url: trim(s.file[0].url), format: trim(s.file[0].fileType) || 'srt' };
            })
          });
        });
      });
    });
  }

  function mediaScore(e) {
    var codec = trim(e && e.encodeFormat).toLowerCase();
    var fmt = trim(e && e.videoFormat).toLowerCase();
    var score = 0;
    if (codec.indexOf('h264') !== -1 || codec.indexOf('avc') !== -1) score += 0;
    else if (codec.indexOf('h265') !== -1 || codec.indexOf('hevc') !== -1) score += 80;
    else score += 160;
    if (/av1|vp9|10bit|hdr/.test(codec)) score += 500;
    if (fmt !== 'mp4') score += 2000;
    return score;
  }

  /* ---------- TV en vivo ----------
     Distinta a VOD: el stream es un HLS (.m3u8) y el Content-Auth lleva una
     firma (sign2) que caduca a los ~30-70 s. Hay que re-firmar cada segmento,
     cosa que AVPlay no puede hacer solo: por eso la TV en vivo pasa por el
     proxy, que re-firma en cada petición (igual que el servicio de XUPER). */
  var LIVE_SALT = [115, 97, 108, 116, 51, 51, 51, 51, 61, 52, 152, 13, 10, 21, 50, 201, 195, 130, 23, 8, 192];
  var LIVE_COLUMN = '76182';
  var liveCategoriesCache = null;
  var liveChannelCache = {};

  function bareHost(u) {
    var r = typeof u === 'string' ? u : '';
    r = r.replace(/^https?:\/\//, '');
    var i = r.indexOf('/');
    return i >= 0 ? r.slice(0, i) : r;
  }

  // sign2 = MD5( "token=…&sign2_method=sign_o3&instance=0&start_moment=<ms>" + LIVE_SALT )
  function signO3(token, moment) {
    var C = window.CryptoJS;
    var prefix = C.enc.Utf8.parse('token=' + token + '&sign2_method=sign_o3&instance=0&start_moment=' + moment);
    var salt = C.lib.WordArray.create(new Uint8Array(LIVE_SALT));
    return C.MD5(prefix.concat(salt)).toString();
  }

  function liveCdnsOf(slb) {
    var list = (slb && slb.cdn_list) || [], out = [], seen = {};
    function add(addr, authBase) { var h = bareHost(addr); if (h && !seen[h]) { seen[h] = true; out.push({ host: h, authBase: authBase }); } }
    for (var pass = 0; pass < 2; pass++) {
      for (var c = 0; c < list.length; c++) {
        var cdn = list[c];
        if (!cdn || cdn.tag !== 'live') continue;
        var urls = cdn.url_list || [];
        for (var u = 0; u < urls.length; u++) {
          var auth = (urls[u] && urls[u].url) || '';
          var isCfl = trim(urls[u].sign_type) === 'cfl' || /(?:^|&)sign_type=cfl(?:&|$)/.test(auth);
          // Primera pasada: solo cfl (los demás responden 403). Segunda: lo que haya con token.
          if ((pass === 0 && isCfl) || (pass === 1 && auth.indexOf('token=') !== -1)) {
            add(cdn.main_addr, auth); if (cdn.spared_addr) add(cdn.spared_addr, auth);
          }
        }
      }
      if (out.length) return out;
    }
    return out;
  }

  // Devuelve un Content-Auth recién firmado para un CDN de vivo.
  function liveContentAuth(authBase) {
    var m = authBase.match(/token=([0-9a-fA-F]{32})/);
    var token = m ? m[1] : '';
    var moment = Date.now();
    return authBase + '&sign2_method=sign_o3&instance=0&start_moment=' + moment + '&sign2=' + signO3(token, moment);
  }

  function getLiveCategories(cb) {
    if (liveCategoriesCache) return cb(null, liveCategoriesCache);
    ensureSession(function (err) {
      if (err) return cb(err);
      call('getNextColumns', { columnCode: 'masnew_live', pageNum: 1, pageSize: 200, version: '' }, function (cErr, data) {
        if (cErr) return cb(cErr);
        var cols = (data && (data.recommendList || data.columnList)) || [], out = [];
        for (var i = 0; i < cols.length; i++) {
          var col = cols[i];
          if (col && col.columnId) out.push({ id: col.columnId, name: text(col.name || col.title || col.alias || 'Categoría ' + (i + 1)) });
        }
        liveCategoriesCache = out;
        cb(null, out);
      });
    });
  }

  function getLiveChannels(columnId, page, cb) {
    if (typeof columnId === 'function') { cb = columnId; columnId = LIVE_COLUMN; page = 1; }
    if (typeof page === 'function') { cb = page; page = 1; }
    ensureSession(function (err) {
      if (err) return cb(err);
      call('v6/getLiveData', { columnId: columnId || LIVE_COLUMN, dataVersion: '', pageSize: 200, pageNum: Math.max(1, page || 1), expireTimeStr: '' }, function (cErr, data) {
        if (cErr) return cb(cErr);
        var raw = (data && data.channelList) || [], out = [], seen = {};
        for (var i = 0; i < raw.length; i++) {
          var c = raw[i];
          if (!c || !c.channelCode || seen[c.channelCode]) continue;
          seen[c.channelCode] = true;
          var logo = text(c.posterUrl) || (c.posterList && c.posterList[0] && text(c.posterList[0].fileUrl)) || '';
          var ch = { channelCode: c.channelCode, index: c.channelNumber || out.length + 1, title: text(c.name || c.alias || 'Canal ' + (out.length + 1)), logo: logo };
          liveChannelCache[c.channelCode] = ch;
          out.push(ch);
        }
        cb(null, { channels: out });
      });
    });
  }

  function resolveLive(channelCode, cb) {
    ensureSession(function (err) {
      if (err) return cb(err);
      var beans = [
        { channelCode: channelCode, type: '1' },
        { channelCode: channelCode, columnId: LIVE_COLUMN, type: '1' },
        { channelCode: channelCode, columnId: 0, type: '1' }
      ];
      var bi = 0;
      (function tryBean() {
        call('v4/startPlayLive', beans[bi++], { urgent: true }, function (pErr, pRes) {
          if (pErr) { if (bi < beans.length && pErr.portalCode !== 'portal200001') return tryBean(); return cb(pErr); }
          var addrs = (pRes && pRes.liveAddressList) || [], play = null;
          for (var i = 0; i < addrs.length; i++) if (addrs[i] && addrs[i].playCode && addrs[i].license) { play = addrs[i]; break; }
          if (!play) play = addrs[0];
          if (!play || !play.license) return cb(new Error('el portal no devolvió licencia para el canal'));
          var slb = slbBean();
          var apis = ['v15/getSlbInfo', 'v14/getSlbInfo'], ai = 0;
          (function trySlb() {
            if (ai >= apis.length) return cb(new Error('el portal no expuso CDN de vivo'));
            call(apis[ai++], slb, { urgent: true }, function (sErr, sRes) {
              if (sErr) return trySlb();
              var cdns = liveCdnsOf(sRes);
              if (!cdns.length) return trySlb();
              var code = play.playCode || channelCode;
              var ch = liveChannelCache[channelCode] || {};
              cb(null, {
                live: true, channelCode: channelCode, playCode: code,
                title: text(play.name || ch.title || channelCode),
                license: trim(play.license),
                cdns: cdns.map(function (c) { return { host: c.host, authBase: c.authBase }; }),
                mime: 'application/x-mpegurl'
              });
            });
          })();
        });
      })();
    });
  }

  // Refresca solo los CDN de vivo (token nuevo), sin re-pedir el playCode. El token
  // del authBase caduca a los pocos minutos; esto permite renovarlo sin cortar.
  function refreshLiveCdns(cb) {
    ensureSession(function (err) {
      if (err) return cb(err);
      var apis = ['v15/getSlbInfo', 'v14/getSlbInfo'], ai = 0;
      (function trySlb() {
        if (ai >= apis.length) return cb(new Error('sin CDN de vivo'));
        call(apis[ai++], slbBean(), { urgent: true }, function (sErr, sRes) {
          if (sErr) return trySlb();
          var cdns = liveCdnsOf(sRes);
          if (!cdns.length) return trySlb();
          cb(null, cdns.map(function (c) { return { host: c.host, authBase: c.authBase }; }));
        });
      })();
    });
  }

  function slbBean() {
    return { hasPay: '0', userIdentity: '1', type: 'merge', appVer: APK_VERSION, lang: 'es', encMediaSupported: 1, liveCodeList: ['masnew_live'], appParams: '', reserve1: FIXED_RESERVE1, pipFlag: '0' };
  }

  /* Init: load cached session and seeds */
  (function () {
    try { var sd = JSON.parse(localStorage.getItem(SEEDS_KEY)); if (sd && sd.seeds) { seedPool = sd.seeds; seedsAt = sd.at || 0; } } catch (e) {}
    loadSession();
    setTimeout(function () { fetchSeeds(function () {}); }, 3000);
  })();

  window.Magis = {
    home: home, search: search, detail: detail, resolve: resolve,
    liveCategories: getLiveCategories, liveChannels: getLiveChannels, resolveLive: resolveLive,
    refreshLiveCdns: refreshLiveCdns,
    liveContentAuth: liveContentAuth,
    ensureSession: ensureSession,
    session: session, ROOT_CODES: ROOT_CODES, ROOT_CATEGORY: ROOT_CATEGORY,
    ROOTS: ['featured', 'movies', 'series', 'anime', 'kids', 'free'],
    ROOT_LABELS: { featured: 'Destacado', movies: 'Películas', series: 'Series', anime: 'Anime', kids: 'Infantil', free: 'Gratis' },
    itemCache: itemCache
  };
})();

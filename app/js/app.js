(function () {
  'use strict';
  var PAGE = 60;
  var FONT_KEY = 'faro.fontsize';
  var $ = function (id) { return document.getElementById(id); };
  var items = [];
  var groups = {};
  var groupNames = [];
  var tab = 'tv';
  var fullscreen = false;
  var queue = [];
  var playing = -1;
  var playContext = 'home';
  var currentUrl = null;
  var tvFilter = 'all';
  var tvChannels = [];
  var tvRendered = 0;
  var returnFocus = null;
  var osdTimer = null;
  var liveRefreshTimer = null;   // renueva el token del canal antes de que caduque
  var liveWatchdog = null;       // recupera si el vivo se queda en "Cargando"
  var liveRecovering = false;    // evita re-resoluciones solapadas
  var liveStarted = false;       // el canal actual llegó a reproducir (no es el prebuffer inicial)
  var LIVE_REFRESH_MS = 60000;   // el token del CDN caduca a los ~2-3 min; se renueva antes
  var LIVE_STALL_MS = 10000;     // si sigue en "Cargando" este tiempo, se fuerza recuperación
  var ALL_TABS = ['catalog', 'tv', 'favs', 'settings', 'search'];
  var FONT_SIZES = ['normal', 'grande', 'extra-grande'];
  var catalogRoot = 'featured';
  var catalogCache = {};
  var catalogLoading = {};
  var CATALOG_KEY = 'faro.catalog.';
  var CATALOG_MAX_AGE = 3 * 24 * 3600 * 1000;
  var CATALOG_FRESH = 6 * 3600 * 1000;
  var detailItem = null;
  var detailSeasons = [];
  var episodeCache = {};
  var seasonLoading = {};
  var currentSeasonId = null;
  var detailLoading = false;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text) { n.textContent = text; }
    return n;
  }

  function tabButton(name) { return document.querySelector('.topnav-item[data-tab="' + name + '"]'); }
  function rootButton(root) { return document.querySelector('.topnav-item[data-root="' + root + '"]'); }

  /* ---------- Tama\u00f1o de texto ---------- */
  function currentFontSize() { return localStorage.getItem(FONT_KEY) || 'normal'; }

  function applyFontSize(size) {
    localStorage.setItem(FONT_KEY, size);
    document.documentElement.classList.remove('text-large', 'text-xlarge');
    if (size === 'grande') { document.documentElement.classList.add('text-large'); }
    if (size === 'extra-grande') { document.documentElement.classList.add('text-xlarge'); }
    var labels = { normal: 'Normal', grande: 'Grande', 'extra-grande': 'Extra grande' };
    var desc = $('fontsize-desc');
    if (desc) { desc.textContent = labels[size] || size; }
  }

  function cycleFontSize() {
    var i = FONT_SIZES.indexOf(currentFontSize());
    applyFontSize(FONT_SIZES[(i + 1) % FONT_SIZES.length]);
  }

  /* ---------- Navegación (barra superior) ---------- */
  function updateNavActive() {
    var btns = document.querySelectorAll('.topnav-item');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      var active = (b.getAttribute('data-tab') === tab) ||
        (tab === 'catalog' && b.getAttribute('data-root') === catalogRoot);
      b.classList.toggle('active', active);
    }
  }

  function setTab(name) {
    if (tab === 'tv' && name !== 'tv' && currentUrl && !fullscreen) { stopPlayback(); }
    tab = name;
    ALL_TABS.forEach(function (id) {
      var screen = $(id);
      if (screen) { screen.classList.toggle('hidden', id !== name); }
    });
    updateNavActive();
    if (name === 'catalog') { initCatalog(); window.Navigation.focus($('catalog-rows').querySelector('.poster-open') || rootButton(catalogRoot)); }
    else if (name === 'tv') { initLive(); window.Navigation.focus($('tv-channels').querySelector('.ch-main') || $('tv-preview')); }
    else if (name === 'favs') { renderFavs(); window.Navigation.focus($('favs-grid').firstChild || tabButton('favs')); }
    else if (name === 'settings') { window.Navigation.focus($('setting-fontsize') || $('btn-settings')); }
    else if (name === 'search') { window.Navigation.focus($('search-input')); }
  }

  // Abre una categoría del portal desde la barra superior.
  function openCategory(root) {
    catalogRoot = root;
    initCatalog();
    setTab('catalog');
    loadCatalog(root);
  }

  /* ---------- TV en vivo: canales del portal ---------- */
  var liveCats = [];          // categorías del portal
  var liveCache = {};         // canales por filtro: 'all' o 'live:<id>'
  var liveInited = false;
  var liveLoading = {};

  function portalItem(ch) {
    return { title: ch.title, logo: ch.logo, url: 'magis:' + ch.channelCode, channelCode: ch.channelCode, portal: true };
  }

  function loadLiveFilter(key, cb) {
    if (liveCache[key]) { return cb(liveCache[key]); }
    if (liveLoading[key]) { return; }
    liveLoading[key] = true;
    var columnId = key === 'all' ? null : key.slice(5);
    window.Magis.liveChannels(columnId, 1, function (err, data) {
      liveLoading[key] = false;
      if (err) { if (key === tvFilter) { $('tv-channels').innerHTML = ''; $('tv-channels').appendChild(el('div', 'empty', 'No se pudieron cargar los canales: ' + (err.message || err))); } return; }
      liveCache[key] = (data.channels || []).map(portalItem);
      cb(liveCache[key]);
    });
  }

  function initLive() {
    if (liveInited) { return; }
    liveInited = true;
    window.Magis.liveCategories(function (err, cats) {
      if (!err && cats) { liveCats = cats; renderFilters(); }
    });
    loadLiveFilter('all', function () { if (tvFilter === 'all') { renderChannels(); } });
  }

  function filterPill(label, value) {
    var pill = el('button', 'pill focusable', label);
    pill.setAttribute('data-filter', value);
    if (tvFilter === value) { pill.classList.add('active'); }
    pill.onclick = function () {
      tvFilter = value;
      var pills = $('tv-filters').children;
      for (var j = 0; j < pills.length; j++) {
        pills[j].classList.toggle('active', pills[j].getAttribute('data-filter') === value);
      }
      renderChannels();
    };
    return pill;
  }

  function renderFilters() {
    $('tv-filters').innerHTML = '';
    $('tv-filters').appendChild(filterPill('Todos', 'all'));
    $('tv-filters').appendChild(filterPill('\u2605 Favoritos', 'fav'));
    liveCats.forEach(function (c) { if (String(c.id) !== '76182') { $('tv-filters').appendChild(filterPill(c.name, 'live:' + c.id)); } });
    groupNames.forEach(function (name) { $('tv-filters').appendChild(filterPill(name, name)); });
  }

  function channelRow(item, index) {
    var row = el('div', 'ch');
    var main = el('button', 'ch-main focusable');
    main.appendChild(el('span', 'ch-dot', '\u25CF'));
    var logo = el('span', 'ch-logo', item.logo ? '' : item.title.charAt(0).toUpperCase());
    if (item.logo) {
      var img = el('img');
      img.alt = '';
      img.onerror = function () { if (img.parentNode) { logo.removeChild(img); logo.textContent = item.title.charAt(0).toUpperCase(); } };
      img.src = item.logo;
      logo.appendChild(img);
    }
    main.appendChild(logo);
    main.appendChild(el('span', 'ch-name', item.title));
    main.onclick = function () { returnFocus = main; playFrom(tvChannels, index, 'tv'); };
    main.onfocus = function () { if (index >= tvRendered - 10) { renderMoreChannels(); } };
    var fav = el('button', 'ch-fav focusable', window.Sources.isFav(item) ? '\u2605' : '\u2606');
    if (window.Sources.isFav(item)) { fav.classList.add('on'); }
    fav.setAttribute('aria-label', 'Favorito');
    fav.onclick = function () {
      var on = window.Sources.toggleFav(item);
      fav.textContent = on ? '\u2605' : '\u2606';
      fav.classList.toggle('on', on);
      if (tvFilter === 'fav' && !on) { renderChannels(); window.Navigation.focus($('tv-channels').querySelector('.ch-main') || $('tv-preview')); }
    };
    if (item.url === currentUrl) { row.classList.add('now'); }
    row.appendChild(main);
    row.appendChild(fav);
    return row;
  }

  function renderMoreChannels() {
    var frag = document.createDocumentFragment();
    var end = Math.min(tvRendered + PAGE, tvChannels.length);
    for (; tvRendered < end; tvRendered++) { frag.appendChild(channelRow(tvChannels[tvRendered], tvRendered)); }
    $('tv-channels').appendChild(frag);
  }

  function renderChannels() {
    if (tvFilter === 'all') { tvChannels = (liveCache.all || []).slice(); }
    else if (tvFilter === 'fav') {
      // Canales favoritos guardados (sirven aunque no estén en el pool cargado).
      tvChannels = window.Sources.favs().filter(function (f) { return f.favType === 'channel'; });
    } else if (tvFilter.indexOf('live:') === 0) { tvChannels = (liveCache[tvFilter] || []).slice(); }
    else { tvChannels = (groups[tvFilter] || []).slice(); }
    tvRendered = 0;
    $('tv-channels').innerHTML = '';
    $('tv-channels').scrollTop = 0;
    // Los canales del portal se piden al vuelo la primera vez.
    if ((tvFilter === 'all' || tvFilter.indexOf('live:') === 0) && !liveCache[tvFilter]) {
      $('tv-channels').appendChild(el('div', 'empty', 'Cargando canales\u2026'));
      loadLiveFilter(tvFilter, function () { if (tvFilter === 'all' || tvFilter.indexOf('live:') === 0) { renderChannels(); } });
      return;
    }
    if (!tvChannels.length) {
      var msg = tvFilter === 'fav'
        ? 'A\u00fan no hay favoritos. Marca un canal con la estrella.'
        : 'No hay canales en esta categor\u00eda.';
      $('tv-channels').appendChild(el('div', 'empty', msg));
      return;
    }
    renderMoreChannels();
  }

  function markNowPlaying() {
    var rows = $('tv-channels').querySelectorAll('.ch');
    for (var i = 0; i < rows.length; i++) {
      rows[i].classList.toggle('now', tvChannels[i] && tvChannels[i].url === currentUrl);
    }
  }

  function previewRect() {
    var box = $('tv-preview').getBoundingClientRect();
    return { x: Math.round(box.left) + 4, y: Math.round(box.top) + 4, w: Math.round(box.width) - 8, h: Math.round(box.height) - 8 };
  }

  function setPreviewUi(live, message) {
    $('tv-preview').classList.toggle('live', live);
    $('tv-preview-msg').textContent = message || '';
    $('tv-preview-msg').classList.toggle('hidden', !message);
    $('tv-live-badge').classList.toggle('hidden', !live);
    $('tv-fs-hint').classList.toggle('hidden', !live);
    $('tv-now-title').textContent = live && playing >= 0 ? queue[playing].title : '';
  }

  /* ---------- Reproducci\u00f3n ---------- */
  function currentOpts() {
    var it = queue[playing];
    return it ? { headers: it.headers, mime: it.mime, live: it.live, stream: it.stream } : {};
  }

  function playUrlOf(it) { return it.playUrl || it.url; }

  // Un canal del portal se resuelve (firma + CDN) justo antes de reproducir.
  function resolveAndPlayLive(list, index) {
    var it = list[index];
    returnFocus = document.activeElement;
    if (!fullscreen) { setPreviewUi(true, 'Conectando\u2026'); }
    window.Magis.resolveLive(it.channelCode, function (err, stream) {
      if (err) {
        if (!fullscreen) { setPreviewUi(false, 'No se pudo abrir el canal: ' + (err.message || err)); }
        else { $('player-message').textContent = 'No se pudo abrir el canal: ' + (err.message || err); }
        return;
      }
      it.stream = stream;
      it.live = true;
      it.playUrl = 'http://' + stream.cdns[0].host + '/live/' + stream.playCode + '.m3u8';
      liveStarted = false;
      playFrom(list, index, 'tv');
      scheduleLiveRefresh();
    });
  }

  /* ---------- TV en vivo: renovación del token ----------
     El authBase del CDN trae un token= que caduca a los ~2-3 min. Si no se renueva,
     el .m3u8 empieza a dar error y el vivo se queda en "Cargando". Se renueva solo el
     token (getSlbInfo) de forma periódica, sin cortar; si eso no basta, se re-resuelve
     el canal entero y se reabre. */
  function currentLiveItem() {
    var it = queue[playing];
    return (it && it.portal && it.channelCode && it.stream && playContext === 'tv') ? it : null;
  }

  function stopLiveRefresh() {
    clearTimeout(liveRefreshTimer); liveRefreshTimer = null;
    clearTimeout(liveWatchdog); liveWatchdog = null;
    liveStarted = false;
  }

  function scheduleLiveRefresh() {
    clearTimeout(liveRefreshTimer);
    liveRefreshTimer = setTimeout(function () { refreshLiveAuth(false); }, LIVE_REFRESH_MS);
  }

  // Copia el token nuevo sobre el stream en uso (mismo host y playCode). Devuelve true
  // si se renovó el host de la URL actual (entonces el refresco es sin cortes).
  function applyFreshCdns(stream, cdns) {
    var primaryHost = stream.cdns[0] && stream.cdns[0].host, primaryOk = false;
    cdns.forEach(function (nc) {
      for (var i = 0; i < stream.cdns.length; i++) {
        if (stream.cdns[i].host === nc.host) { stream.cdns[i].authBase = nc.authBase; if (nc.host === primaryHost) { primaryOk = true; } }
      }
    });
    return primaryOk;
  }

  // force = true: el vivo ya está atascado, hay que recargar ahora mismo.
  function refreshLiveAuth(force) {
    var it = currentLiveItem();
    if (!it || liveRecovering) { return; }
    liveRecovering = true;
    window.Magis.refreshLiveCdns(function (err, cdns) {
      var cur = currentLiveItem();
      if (!cur || cur !== it) { liveRecovering = false; return; }
      if (!err && cdns && applyFreshCdns(it.stream, cdns)) {
        liveRecovering = false;
        if (force) { liveStarted = false; window.Player.open(playUrlOf(it), currentOpts()); } // recarga con token fresco
        scheduleLiveRefresh();
        return;
      }
      // El token no bastó (o el CDN cambió): re-resolver el canal completo y reabrir.
      window.Magis.resolveLive(it.channelCode, function (e2, fresh) {
        liveRecovering = false;
        var c2 = currentLiveItem();
        if (e2 || !fresh || !c2 || c2 !== it) { if (c2 === it) { scheduleLiveRefresh(); } return; }
        it.stream.playCode = fresh.playCode;
        it.stream.cdns = fresh.cdns.slice();
        it.stream.license = fresh.license;
        it.playUrl = 'http://' + fresh.cdns[0].host + '/live/' + fresh.playCode + '.m3u8';
        liveStarted = false;
        window.Player.open(playUrlOf(it), currentOpts());
        scheduleLiveRefresh();
      });
    });
  }

  function playFrom(list, index, context) {
    if (index < 0 || index >= list.length) { return; }
    var it = list[index];
    if (it.portal && !it.stream) { queue = list; return resolveAndPlayLive(list, index); }
    queue = list;
    playing = index;
    playContext = context;
    currentUrl = it.url;
    if (context === 'tv' && !fullscreen) {
      var r = previewRect();
      window.Player.setRect(r.x, r.y, r.w, r.h);
      setPreviewUi(true, 'Cargando\u2026');
      markNowPlaying();
      window.Player.open(playUrlOf(it), currentOpts());
      return;
    }
    enterFullscreen(true);
  }

  function enterFullscreen(reopen) {
    fullscreen = true;
    window.Posters.pause(true);
    $('app').classList.add('hidden');
    $('player').classList.remove('hidden');
    if (document.activeElement) { document.activeElement.blur(); }
    window.Player.setRect(0, 0, 1920, 1080);
    if (queue[playing].movie) { window.Movie.start(queue[playing], exitFullscreen); return; }
    $('osd-title').textContent = queue[playing].title;
    $('osd-time').textContent = '';
    $('osd-progress').style.width = '0';
    $('player-message').textContent = '';
    if (reopen) { window.Player.open(playUrlOf(queue[playing]), currentOpts()); }
    showOsd();
  }

  function exitFullscreen() {
    fullscreen = false;
    window.Posters.pause(false);
    clearTimeout(osdTimer);
    $('player').classList.add('hidden');
    $('app').classList.remove('hidden');
    if (playContext === 'tv') {
      var r = previewRect();
      window.Player.setRect(r.x, r.y, r.w, r.h);
      setPreviewUi(true, '');
      markNowPlaying();
      window.Navigation.focus($('tv-preview'));
      return;
    }
    stopPlayback();
    window.Navigation.focus(returnFocus || tabButton('tv'));
  }

  function stopPlayback() {
    stopLiveRefresh();
    window.Movie.stop();
    window.Player.close();
    clearTimeout(osdTimer);
    currentUrl = null;
    playing = -1;
    setPreviewUi(false, 'Elige un canal de la lista');
    markNowPlaying();
  }

  function stopAll() {
    if (fullscreen) {
      fullscreen = false;
      window.Posters.pause(false);
      $('player').classList.add('hidden');
      $('app').classList.remove('hidden');
    }
    stopPlayback();
    if (tab === 'tv') { window.Navigation.focus(returnFocus || $('tv-preview')); }
  }

  function step(delta) {
    var next = playing + delta;
    if (next < 0 || next >= queue.length) { return; }
    if (queue[next].portal && !queue[next].stream) {
      $('osd-title').textContent = queue[next].title;
      $('player-message').textContent = 'Conectando\u2026';
      return resolveAndPlayLive(queue, next);
    }
    playing = next;
    currentUrl = queue[next].url;
    $('osd-title').textContent = queue[next].title;
    $('osd-time').textContent = '';
    $('osd-progress').style.width = '0';
    window.Player.open(playUrlOf(queue[next]), currentOpts());
    if (playContext === 'tv') { markNowPlaying(); }
  }

  /* ---------- OSD ---------- */
  function clock(ms) {
    var t = Math.floor(ms / 1000);
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return Math.floor(t / 3600) + ':' + pad(Math.floor(t / 60) % 60) + ':' + pad(t % 60);
  }

  function showOsd() {
    $('osd').classList.remove('hidden');
    clearTimeout(osdTimer);
    osdTimer = setTimeout(function () {
      if (window.Player.isPlaying()) { $('osd').classList.add('hidden'); }
    }, 4000);
  }

  // Vigila el estado del vivo: si tras haber arrancado se queda en "Cargando"
  // más de LIVE_STALL_MS (p. ej. token caducado), fuerza la recuperación.
  function updateLiveWatchdog(state) {
    if (state === 'playing') {
      liveStarted = true;
      clearTimeout(liveWatchdog); liveWatchdog = null;
    } else if (state === 'loading') {
      if (liveStarted && !liveWatchdog && !liveRecovering) {
        liveWatchdog = setTimeout(function () { liveWatchdog = null; refreshLiveAuth(true); }, LIVE_STALL_MS);
      }
    } else {
      clearTimeout(liveWatchdog); liveWatchdog = null;
    }
  }

  window.Player.on({
    onState: function (state) {
      if (state === 'ended') {
        if (fullscreen) { exitFullscreen(); if (playContext === 'tv') { stopPlayback(); } }
        else { stopPlayback(); }
        return;
      }
      if (window.Movie.active()) { window.Movie.onState(state); return; }
      if (playContext === 'tv') { updateLiveWatchdog(state); }
      var labels = { loading: 'Cargando\u2026', playing: 'Reproduciendo', paused: 'En pausa' };
      if (fullscreen) {
        $('osd-state').textContent = labels[state];
        $('player-message').textContent = state === 'loading' ? labels.loading : '';
        showOsd();
        return;
      }
      if (playContext === 'tv') { setPreviewUi(true, state === 'loading' ? 'Cargando\u2026' : ''); }
    },
    onError: function (message) {
      if (fullscreen) {
        $('player-message').textContent = 'No se pudo reproducir: ' + message;
        $('osd-state').textContent = 'Error';
        $('osd').classList.remove('hidden');
        return;
      }
      window.Player.close();
      setPreviewUi(false, 'No se pudo reproducir: ' + message);
    },
    onNotice: function (message) { if (window.Movie.active()) { window.Movie.notice(message); } },
    onTime: function (now, total) {
      if (window.Movie.active()) { window.Movie.onTime(now, total); return; }
      if (!fullscreen) { return; }
      $('osd-time').textContent = total ? clock(now) + ' / ' + clock(total) : 'En vivo';
      $('osd-progress').style.width = total ? Math.min(100, now / total * 100) + '%' : '100%';
    }
  });

  /* ---------- Cat\u00e1logo ---------- */
  function reload(done) {
    window.Sources.loadAll(function (loaded, errors) {
      items = loaded;
      groups = Object.create(null);
      groupNames = [];
      items.forEach(function (it) {
        if (!groups[it.group]) { groups[it.group] = []; groupNames.push(it.group); }
        groups[it.group].push(it);
      });
      if (tvFilter !== 'all' && tvFilter !== 'fav' && !groups[tvFilter]) { tvFilter = 'all'; }
      renderFilters();
      renderChannels();
      done(errors);
    });
  }

  /* ---------- Favoritos ---------- */
  function renderFavs() {
    var grid = $('favs-grid');
    if (!grid) { return; }
    grid.innerHTML = '';
    var favs = window.Sources.favs();
    if (!favs.length) {
      grid.appendChild(el('div', 'empty', 'A\u00fan no hay favoritos. Marca canales con la estrella en TV, o pel\u00edculas y series con \u2606 Favorito en su ficha.'));
      return;
    }
    var channels = favs.filter(function (f) { return f.favType === 'channel'; });
    favs.forEach(function (f) {
      var card = el('button', 'fav-card focusable');
      if (f.favType === 'program') {
        var art = window.Posters.urlOf(f);
        var pl = el('div', 'fav-logo', art ? '' : (f.title || '?').charAt(0).toUpperCase());
        if (art) { var pi = el('img'); pi.alt = ''; pi.onerror = function () { if (pi.parentNode) { pl.removeChild(pi); pl.textContent = (f.title || '?').charAt(0).toUpperCase(); } }; pi.src = art; pl.appendChild(pi); }
        card.appendChild(pl);
        card.appendChild(el('div', 'fav-name', f.title));
        card.appendChild(el('div', 'fav-group', f.kind === 'serie' ? 'Serie' : 'Pel\u00edcula'));
        card.onclick = function () { returnFocus = card; showDetail(f); };
      } else {
        var logo = el('div', 'fav-logo', f.logo ? '' : (f.title || '?').charAt(0).toUpperCase());
        if (f.logo) { var img = el('img'); img.alt = ''; img.onerror = function () { if (img.parentNode) { logo.removeChild(img); logo.textContent = (f.title || '?').charAt(0).toUpperCase(); } }; img.src = f.logo; logo.appendChild(img); }
        card.appendChild(logo);
        card.appendChild(el('div', 'fav-name', f.title));
        card.appendChild(el('div', 'fav-group', 'Canal'));
        var idx = channels.indexOf(f);
        card.onclick = function () { returnFocus = card; playFrom(channels, idx, 'favs'); };
      }
      grid.appendChild(card);
    });
  }

  /* ---------- Cat\u00e1logo Magis ---------- */
  function posterCard(item) {
    var card = el('div', 'poster-card');
    var open = el('button', 'poster-open focusable');
    var imgWrap = el('div', 'poster-img-wrap');
    if (window.Posters.urlOf(item)) { imgWrap.appendChild(window.Posters.create(item)); }
    open.appendChild(imgWrap);
    var info = el('div', 'poster-info');
    info.appendChild(el('div', 'poster-title', item.title));
    if (item.score && item.score !== '\u2014') info.appendChild(el('div', 'poster-score', '\u2605 ' + item.score));
    open.appendChild(info);
    open.onclick = function () { returnFocus = open; showDetail(item); };
    card.appendChild(open);
    // Estrella rápida: marca el título como favorito sin abrir la ficha (▲ para enfocarla).
    var fav = el('button', 'poster-fav focusable', window.Sources.isFav(item) ? '\u2605' : '\u2606');
    if (window.Sources.isFav(item)) { card.classList.add('fav'); }
    fav.setAttribute('aria-label', 'Favorito');
    fav.onclick = function () {
      var on = window.Sources.toggleFav(item);
      fav.textContent = on ? '\u2605' : '\u2606';
      card.classList.toggle('fav', on);
    };
    card.appendChild(fav);
    return card;
  }

  function savedCatalog(root) {
    try {
      var s = JSON.parse(localStorage.getItem(CATALOG_KEY + root));
      return s && Date.now() - s.at < CATALOG_MAX_AGE ? s : null;
    } catch (e) { return null; }
  }

  function saveCatalog(root, data) {
    try { localStorage.setItem(CATALOG_KEY + root, JSON.stringify({ at: Date.now(), data: data })); } catch (e) { /* sin espacio */ }
  }

  function loadCatalog(root) {
    if (catalogCache[root]) { $('catalog-status').textContent = ''; renderCatalogRows(catalogCache[root]); return; }
    // El guardado se muestra al instante y se renueva por detrás para la próxima vez.
    var saved = savedCatalog(root);
    if (saved) {
      $('catalog-status').textContent = '';
      renderCatalogRows(saved.data);
      if (Date.now() - saved.at < CATALOG_FRESH) { catalogCache[root] = saved.data; return; }
    } else {
      $('catalog-status').textContent = 'Cargando cat\u00e1logo\u2026';
      $('catalog-rows').innerHTML = '';
    }
    if (catalogLoading[root]) return;
    catalogLoading[root] = true;
    window.Magis.home(root, 1, function (err, data) {
      catalogLoading[root] = false;
      if (!err && data.items.length) { catalogCache[root] = data; saveCatalog(root, data); }
      if (saved || root !== catalogRoot) { return; }
      if (err) {
        $('catalog-status').textContent = 'Error: ' + (err.message || err);
        console.error('[catalog]', err);
        return;
      }
      $('catalog-status').textContent = '';
      renderCatalogRows(data);
    });
  }

  // Los pósters que caben en la primera pantalla: siete de cada una de las dos primeras filas.
  function firstVisible(data) {
    var count = {};
    return ((data && data.items) || []).filter(function (item) {
      count[item.row] = (count[item.row] || 0) + 1;
      return count[item.row] <= 7 && Object.keys(count).length <= 2;
    });
  }

  function posterGrid(list) {
    var grid = el('div', 'catalog-poster-grid');
    list.forEach(function (item) {
      var card = posterCard(item);
      grid.appendChild(card);
      window.Posters.watch(card);
    });
    return grid;
  }

  function renderCatalogRows(data) {
    window.Posters.reset();
    if (tab !== 'catalog') { window.Posters.preload(firstVisible(data)); }
    $('catalog-rows').innerHTML = '';
    if (!data || !data.items || !data.items.length) {
      $('catalog-rows').appendChild(el('div', 'empty', 'No hay t\u00edtulos disponibles.'));
      return;
    }
    var byRow = {};
    var rowOrder = [];
    data.items.forEach(function (item) {
      var row = item.row || 'General';
      if (!byRow[row]) { byRow[row] = []; rowOrder.push(row); }
      byRow[row].push(item);
    });
    if (rowOrder.length <= 1) {
      $('catalog-rows').appendChild(posterGrid(data.items));
      return;
    }
    rowOrder.forEach(function (name) {
      var items = byRow[name];
      var title = el('h3', 'shelf-title catalog-row-title', name);
      title.appendChild(el('small', '', ' (' + items.length + ')'));
      $('catalog-rows').appendChild(title);
      var row = el('div', 'row-items scroll-x catalog-poster-row');
      items.forEach(function (item) { row.appendChild(posterCard(item)); });
      $('catalog-rows').appendChild(row);
      window.Posters.watch(row);
    });
  }

  function catalogSearch() {
    var q = $('search-input').value.trim();
    if (!q) return;
    $('search-status').textContent = 'Buscando "' + q + '"\u2026';
    $('search-results').innerHTML = '';
    window.Magis.search(q, 1, function (err, data) {
      $('search-status').textContent = '';
      if (err) { $('search-status').textContent = 'Error: ' + (err.message || err); return; }
      if (!data.items || !data.items.length) { $('search-status').textContent = 'Sin resultados para "' + q + '".'; return; }
      window.Posters.reset();
      $('search-results').innerHTML = '';
      $('search-results').appendChild(posterGrid(data.items));
      var first = $('search-results').querySelector('.poster-open');
      if (first) { window.Navigation.focus(first); }
    });
  }

  function showDetail(item) {
    detailItem = item;
    var overlay = $('detail-overlay');
    overlay.classList.remove('hidden');
    $('detail-title').textContent = item.title;
    var meta = [];
    if (item.kind) meta.push(item.kind === 'serie' ? 'Serie' : 'Pel\u00edcula');
    if (item.year && item.year !== '\u2014') meta.push(item.year);
    if (item.duration && item.duration !== '\u2014') meta.push(item.duration);
    if (item.score && item.score !== '\u2014') meta.push('\u2605 ' + item.score);
    if (item.genres && item.genres.length) meta.push(item.genres.join(', '));
    $('detail-meta').textContent = meta.join(' \u00b7 ');
    $('detail-synopsis').textContent = item.synopsis || 'Sin sinopsis disponible.';
    var poster = $('detail-poster');
    poster.onerror = function () { poster.style.display = 'none'; };
    var art = window.Posters.urlOf(item);
    poster.src = art;
    poster.style.display = art ? '' : 'none';
    var bd = $('detail-backdrop');
    bd.style.backgroundImage = art ? 'url(' + art + ')' : 'none';
    $('detail-series').classList.add('hidden');
    $('season-tabs').innerHTML = '';
    $('episode-list').innerHTML = '';
    detailSeasons = [];
    episodeCache = {};
    seasonLoading = {};
    currentSeasonId = null;
    setDetailLoading(true);
    updateDetailFav();
    window.Navigation.focus($('detail-play'));

    window.Magis.detail(item.id, function (err, data) {
      if (detailItem !== item) { return; }
      setDetailLoading(false);
      if (err || !data) { return; }
      if (data.item && data.item.synopsis) { $('detail-synopsis').textContent = data.item.synopsis; }
      var eps = data.episodes || [], segs = data.seasons || [];
      // Es serie solo si hay varios episodios o varias temporadas; una película
      // a veces trae un único "episodio" (ella misma) y no debe mostrar el selector.
      if (eps.length > 1 || segs.length > 1) {
        episodeCache[item.id] = eps;
        detailSeasons = segs.length ? segs : [{ id: item.id, number: 1 }];
        renderSeasons(item.id);
        selectSeason(item.id);
        $('detail-series').classList.remove('hidden');
        // Precarga en paralelo el resto de temporadas para que cambiar sea instantáneo.
        detailSeasons.forEach(function (s) { if (s.id !== item.id) { loadSeason(s.id); } });
      }
    });
  }

  // Carga los episodios de una temporada una sola vez; las llamadas simultáneas
  // a la misma temporada comparten la misma petición (dedupe).
  function loadSeason(seasonId, cb) {
    if (episodeCache[seasonId]) { if (cb) { cb(episodeCache[seasonId], null); } return; }
    if (seasonLoading[seasonId]) { if (cb) { seasonLoading[seasonId].push(cb); } return; }
    seasonLoading[seasonId] = cb ? [cb] : [];
    // Son temporadas de una serie: se consultan con type "0" directamente.
    window.Magis.detail(seasonId, function (err, data) {
      var eps = (!err && data && data.episodes) ? data.episodes : [];
      if (!err && data) { episodeCache[seasonId] = eps; }
      var cbs = seasonLoading[seasonId] || []; delete seasonLoading[seasonId];
      for (var i = 0; i < cbs.length; i++) { cbs[i](eps, err); }
    }, { type: '0' });
  }

  // Refleja en el botón de la ficha si el programa está en favoritos.
  function updateDetailFav() {
    var btn = $('detail-fav'); if (!btn) { return; }
    var on = detailItem && window.Sources.isFav(detailItem);
    btn.textContent = (on ? '\u2605' : '\u2606') + ' Favorito';
    btn.classList.toggle('fav-on', !!on);
  }

  // Mientras se cargan los datos/episodios, Reproducir queda bloqueado con un indicador.
  function setDetailLoading(on) {
    detailLoading = on;
    var play = $('detail-play');
    play.classList.toggle('loading', on);
    play.setAttribute('aria-busy', on ? 'true' : 'false');
    play.textContent = on ? 'Cargando\u2026' : '\u25B6 Reproducir';
  }

  // Serie: pestañas de temporada + lista de episodios (clona el navegador del proyecto base).
  function renderSeasons(activeId) {
    $('season-tabs').innerHTML = '';
    if (detailSeasons.length <= 1) { return; }
    detailSeasons.forEach(function (s) {
      var pill = el('button', 'pill focusable' + (s.id === activeId ? ' active' : ''), 'T' + s.number);
      pill.onclick = function () { selectSeason(s.id); };
      $('season-tabs').appendChild(pill);
    });
  }

  function selectSeason(seasonId) {
    currentSeasonId = seasonId;
    var tabs = $('season-tabs').children;
    for (var i = 0; i < tabs.length; i++) {
      var s = detailSeasons[i];
      tabs[i].classList.toggle('active', s && s.id === seasonId);
    }
    if (episodeCache[seasonId]) { renderEpisodes(seasonId, episodeCache[seasonId]); return; }
    $('episode-list').innerHTML = '';
    $('episode-list').appendChild(el('div', 'empty', 'Cargando episodios\u2026'));
    loadSeason(seasonId, function (eps, err) {
      if (currentSeasonId !== seasonId) { return; } // el usuario ya cambió de temporada
      if (err) { $('episode-list').innerHTML = ''; $('episode-list').appendChild(el('div', 'empty', 'No se pudieron cargar los episodios.')); return; }
      renderEpisodes(seasonId, eps);
    });
  }

  function seasonNumberOf(seasonId) {
    for (var i = 0; i < detailSeasons.length; i++) { if (detailSeasons[i].id === seasonId) { return detailSeasons[i].number; } }
    return null;
  }

  // Título para el reproductor, sin la temporada que a veces trae el nombre ("Serie T1").
  function seriesLabel(seasonNumber, epNumber) {
    var base = (detailItem.title || '').replace(/\s*[-·]?\s*T\d+\s*$/i, '');
    return base + (seasonNumber ? ' · T' + seasonNumber : '') + ' E' + epNumber;
  }

  function renderEpisodes(seasonId, episodes) {
    $('episode-list').innerHTML = '';
    if (!episodes.length) { $('episode-list').appendChild(el('div', 'empty', 'Sin episodios.')); return; }
    var sn = seasonNumberOf(seasonId);
    episodes.forEach(function (ep) {
      var row = el('button', 'episode-row focusable');
      row.appendChild(el('span', 'episode-num', 'E' + ep.number));
      var body = el('div', 'episode-body');
      body.appendChild(el('div', 'episode-name', 'Episodio ' + ep.number));
      if (ep.synopsis) { body.appendChild(el('div', 'episode-desc', ep.synopsis)); }
      row.appendChild(body);
      if (ep.duration) { row.appendChild(el('span', 'episode-dur', ep.duration)); }
      var label = seriesLabel(sn, ep.number);
      row.onclick = function () { resolveAndPlay(ep.id, seasonId, label); };
      $('episode-list').appendChild(row);
    });
  }

  // El botón Reproducir de una serie abre el primer episodio de la temporada activa.
  function playCurrentSeries() {
    var active = $('season-tabs').querySelector('.pill.active');
    var seasonId = detailItem.id;
    if (active) { var idx = Array.prototype.indexOf.call($('season-tabs').children, active); if (detailSeasons[idx]) { seasonId = detailSeasons[idx].id; } }
    var eps = episodeCache[seasonId];
    if (!eps || !eps.length) { return false; }
    resolveAndPlay(eps[0].id, seasonId, seriesLabel(seasonNumberOf(seasonId), eps[0].number));
    return true;
  }

  function hideDetail() {
    $('detail-overlay').classList.add('hidden');
    detailItem = null;
    window.Navigation.focus(returnFocus || $('catalog-rows').querySelector('.poster-open') || rootButton(catalogRoot));
  }

  function resolveAndPlay(contentId, seriesContentId, title) {
    $('detail-play').textContent = 'Resolviendo\u2026';
    window.Magis.resolve(contentId, seriesContentId, function (err, stream) {
      $('detail-play').textContent = '\u25B6 Reproducir';
      if (err) {
        $('detail-synopsis').textContent = 'Error al resolver: ' + (err.message || err);
        return;
      }
      hideDetail();
      stream.title = title;
      stream.movie = true;
      queue = [stream];
      playing = 0;
      playContext = 'catalog';
      currentUrl = stream.url;
      enterFullscreen(true);
    });
  }

  var catalogInited = false;
  function initCatalog() {
    if (catalogInited) {
      if (!catalogCache[catalogRoot] && !$('catalog-rows').firstChild) { loadCatalog(catalogRoot); }
      return;
    }
    catalogInited = true;
    $('detail-play').onclick = function () {
      if (!detailItem || detailLoading) return;
      // Serie: reproduce el primer episodio de la temporada activa. Película: el título.
      if (!$('detail-series').classList.contains('hidden') && playCurrentSeries()) { return; }
      resolveAndPlay(detailItem.id, '', detailItem.title);
    };
    $('detail-fav').onclick = function () {
      if (!detailItem) { return; }
      window.Sources.toggleFav(detailItem);
      updateDetailFav();
    };
    $('detail-close').onclick = hideDetail;
    loadCatalog(catalogRoot);
  }

  /* ---------- Control remoto ---------- */
  function playerKey(key) {
    if (key === 'back') { exitFullscreen(); return; }
    if (key === 'stop') { stopAll(); return; }
    if (key === 'ok' || key === 'playpause') { window.Player.toggle(); }
    if (key === 'play' && !window.Player.isPlaying()) { window.Player.toggle(); }
    if (key === 'pause' && window.Player.isPlaying()) { window.Player.toggle(); }
    if (key === 'left' || key === 'rewind') { window.Player.seek(-10000); }
    if (key === 'right' || key === 'forward') { window.Player.seek(10000); }
    if (key === 'up' || key === 'prev') { step(-1); }
    if (key === 'down' || key === 'next') { step(1); }
    showOsd();
  }

  document.addEventListener('keydown', function (e) {
    var key = window.Platform.keyName(e);
    if (!key) { return; }
    if (fullscreen) {
      e.preventDefault();
      if (window.Movie.active()) { window.Movie.key(key); } else { playerKey(key); }
      return;
    }
    var typing = document.activeElement === $('search-input');
    if (typing && (key === 'imeDone' || key === 'imeCancel')) {
      window.Navigation.focus($('search-btn'));
      return;
    }
    if (typing && (key === 'left' || key === 'right')) { return; }
    if (key === 'back') {
      e.preventDefault();
      if (!$('detail-overlay').classList.contains('hidden')) { hideDetail(); }
      else if (tab !== 'tv') { setTab('tv'); } else { window.Platform.exit(); }
    } else if (key === 'left' || key === 'right' || key === 'up' || key === 'down') {
      e.preventDefault();
      // Con la ficha abierta, la navegación se queda dentro de ella.
      var scope = $('detail-overlay').classList.contains('hidden') ? $('app') : $('detail-overlay');
      window.Navigation.move(scope, key);
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (!currentUrl) { return; }
    if (document.hidden) { window.Player.suspend(); } else { window.Player.restore(); }
  });

  /* ---------- Barra superior ---------- */
  var navBtns = document.querySelectorAll('.topnav-item');
  for (var i = 0; i < navBtns.length; i++) {
    (function (btn) {
      var root = btn.getAttribute('data-root');
      btn.onclick = root ? function () { openCategory(root); } : function () { setTab(btn.getAttribute('data-tab')); };
    })(navBtns[i]);
  }
  $('btn-search').onclick = function () { setTab('search'); };
  $('btn-settings').onclick = function () { setTab('settings'); };
  $('search-btn').onclick = catalogSearch;
  $('search-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || window.Platform.keyName(e) === 'ok') { catalogSearch(); }
  });

  $('tv-preview').onclick = function () { if (currentUrl) { enterFullscreen(false); } };

  /* ---------- Reloj y conexión ---------- */
  function updateClock() {
    var now = new Date();
    var h = now.getHours(), m = now.getMinutes();
    var ampm = h < 12 ? 'AM' : 'PM';
    h = h % 12; if (h === 0) { h = 12; }
    $('clock').textContent = h + ':' + (m < 10 ? '0' : '') + m + ' ' + ampm;
  }
  function updateConn() {
    var online = typeof navigator.onLine === 'boolean' ? navigator.onLine : true;
    $('conn-icon').classList.toggle('offline', !online);
    $('conn-icon').title = online ? 'Conectado' : 'Sin conexión';
  }
  window.addEventListener('online', updateConn);
  window.addEventListener('offline', updateConn);

  /* ---------- Ajustes ---------- */
  if ($('setting-fontsize')) { $('setting-fontsize').onclick = cycleFontSize; }
  if ($('setting-clear-favs')) {
    $('setting-clear-favs').onclick = function () {
      window.Sources.clearFavs();
      if (tab === 'favs') { renderFavs(); }
    };
  }

  /* ---------- Init ---------- */
  window.Platform.init();
  applyFontSize(currentFontSize());
  updateClock();
  setInterval(updateClock, 15000);
  updateConn();
  reload(function () {
    setTab('tv');
    setTimeout(initCatalog, 1500);
  });
}());

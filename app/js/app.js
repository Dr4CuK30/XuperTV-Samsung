(function () {
  'use strict';
  var PAGE = 60;
  var SHELF_MAX = 40;
  var FONT_KEY = 'faro.fontsize';
  var $ = function (id) { return document.getElementById(id); };
  var items = [];
  var groups = {};
  var groupNames = [];
  var tab = 'home';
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
  var ALL_TABS = ['home', 'catalog', 'tv', 'lists', 'favs', 'settings'];
  var FONT_SIZES = ['normal', 'grande', 'extra-grande'];
  var catalogRoot = 'featured';
  var catalogCache = {};
  var catalogLoading = false;
  var detailItem = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text) { n.textContent = text; }
    return n;
  }

  function tabButton(name) { return document.querySelector('.sidebar-tab[data-tab="' + name + '"]'); }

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

  /* ---------- Pesta\u00f1as ---------- */
  function setTab(name) {
    if (tab === 'tv' && name !== 'tv' && currentUrl && !fullscreen) { stopPlayback(); }
    tab = name;
    ALL_TABS.forEach(function (id) {
      var screen = $(id);
      if (screen) { screen.classList.toggle('hidden', id !== name); }
    });
    var btns = document.querySelectorAll('.sidebar-tab');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-tab') === name);
    }
    if (name === 'home') { window.Navigation.focus($('hero').firstChild || tabButton('home')); }
    else if (name === 'catalog') { initCatalog(); window.Navigation.focus($('catalog-search') || tabButton('catalog')); }
    else if (name === 'tv') { window.Navigation.focus($('tv-channels').querySelector('.ch-main') || $('tv-preview')); }
    else if (name === 'lists') { renderLists(); window.Navigation.focus($('list-url') || tabButton('lists')); }
    else if (name === 'favs') { renderFavs(); window.Navigation.focus($('favs-grid').firstChild || tabButton('favs')); }
    else if (name === 'settings') { window.Navigation.focus($('setting-fontsize') || tabButton('settings')); }
  }

  /* ---------- Destacados ---------- */
  function artFor(item, cls) {
    var art = el('div', cls, item.title.charAt(0).toUpperCase());
    if (item.logo) {
      var img = el('img');
      img.alt = '';
      img.onerror = function () { if (img.parentNode) { art.removeChild(img); } };
      img.src = item.logo;
      art.appendChild(img);
    }
    return art;
  }

  function heroCard(item, q, idx) {
    var card = el('button', 'hero-card focusable');
    card.appendChild(artFor(item, 'hero-letter'));
    card.appendChild(el('div', 'hero-title', item.title));
    card.onclick = function () { returnFocus = card; playFrom(q, idx, 'home'); };
    return card;
  }

  function smallCard(item, q, idx) {
    var card = el('button', 'card focusable');
    card.appendChild(artFor(item, 'card-art'));
    card.appendChild(el('div', 'card-title', item.title));
    card.onclick = function () { returnFocus = card; playFrom(q, idx, 'home'); };
    return card;
  }

  function renderHome() {
    $('hero').innerHTML = '';
    $('shelves').innerHTML = '';
    if (!items.length) {
      $('shelves').appendChild(el('div', 'empty', 'No hay contenido todav\u00eda. Agrega una lista en Listas M3U.'));
      return;
    }
    var heroItems = items.filter(function (it) { return window.OPEN_CATALOG.indexOf(it) === -1; }).slice(0, 2);
    if (heroItems.length < 2) { heroItems = items.slice(0, 2); }
    heroItems.forEach(function (it) {
      var list = groups[it.group] || items;
      $('hero').appendChild(heroCard(it, list, list.indexOf(it)));
    });
    groupNames.forEach(function (name) {
      var list = groups[name];
      var title = el('h3', 'shelf-title', name);
      var extra = list.length > SHELF_MAX ? ' \u00b7 m\u00e1s en TV' : '';
      title.appendChild(el('small', '', list.length + (list.length === 1 ? ' t\u00edtulo' : ' t\u00edtulos') + extra));
      $('shelves').appendChild(title);
      var row = el('div', 'row-items scroll-x');
      list.slice(0, SHELF_MAX).forEach(function (it, i) { row.appendChild(smallCard(it, list, i)); });
      $('shelves').appendChild(row);
    });
  }

  /* ---------- TV en vivo ---------- */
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
    var fav = el('button', 'ch-fav focusable', window.Sources.isFavorite(item.url) ? '\u2605' : '\u2606');
    if (window.Sources.isFavorite(item.url)) { fav.classList.add('on'); }
    fav.onclick = function () {
      var on = window.Sources.toggleFavorite(item.url);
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
    if (tvFilter === 'all') { tvChannels = items.slice(); }
    else if (tvFilter === 'fav') { tvChannels = items.filter(function (it) { return window.Sources.isFavorite(it.url); }); }
    else { tvChannels = (groups[tvFilter] || []).slice(); }
    tvRendered = 0;
    $('tv-channels').innerHTML = '';
    $('tv-channels').scrollTop = 0;
    if (!tvChannels.length) {
      var msg = tvFilter === 'fav'
        ? 'A\u00fan no hay favoritos. Marca un canal con la estrella.'
        : 'No hay canales. Agrega una lista en Listas M3U.';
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
    return it ? { headers: it.headers, mime: it.mime } : {};
  }

  function playFrom(list, index, context) {
    if (index < 0 || index >= list.length) { return; }
    queue = list;
    playing = index;
    playContext = context;
    currentUrl = list[index].url;
    if (context === 'tv' && !fullscreen) {
      var r = previewRect();
      window.Player.setRect(r.x, r.y, r.w, r.h);
      setPreviewUi(true, 'Cargando\u2026');
      markNowPlaying();
      window.Player.open(currentUrl, currentOpts());
      return;
    }
    enterFullscreen(true);
  }

  function enterFullscreen(reopen) {
    fullscreen = true;
    $('app').classList.add('hidden');
    $('player').classList.remove('hidden');
    if (document.activeElement) { document.activeElement.blur(); }
    window.Player.setRect(0, 0, 1920, 1080);
    if (queue[playing].movie) { window.Movie.start(queue[playing], exitFullscreen); return; }
    $('osd-title').textContent = queue[playing].title;
    $('osd-time').textContent = '';
    $('osd-progress').style.width = '0';
    $('player-message').textContent = '';
    if (reopen) { window.Player.open(currentUrl, currentOpts()); }
    showOsd();
  }

  function exitFullscreen() {
    fullscreen = false;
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
    window.Navigation.focus(returnFocus || tabButton('home'));
  }

  function stopPlayback() {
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
      $('player').classList.add('hidden');
      $('app').classList.remove('hidden');
    }
    stopPlayback();
    if (tab === 'tv') { window.Navigation.focus(returnFocus || $('tv-preview')); }
  }

  function step(delta) {
    var next = playing + delta;
    if (next < 0 || next >= queue.length) { return; }
    playing = next;
    currentUrl = queue[next].url;
    $('osd-title').textContent = queue[next].title;
    $('osd-time').textContent = '';
    $('osd-progress').style.width = '0';
    window.Player.open(currentUrl, currentOpts());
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

  window.Player.on({
    onState: function (state) {
      if (state === 'ended') {
        if (fullscreen) { exitFullscreen(); if (playContext === 'tv') { stopPlayback(); } }
        else { stopPlayback(); }
        return;
      }
      if (window.Movie.active()) { window.Movie.onState(state); return; }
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
      renderHome();
      renderFilters();
      renderChannels();
      done(errors);
    });
  }

  /* ---------- Listas / Addons ---------- */
  function renderPresets() {
    var container = $('recommended-lists');
    if (!container) { return; }
    container.innerHTML = '';
    window.Sources.PRESETS.forEach(function (preset) {
      var installed = window.Sources.isInstalled(preset.url);
      var card = el('button', 'preset-card focusable' + (installed ? ' installed' : ''));
      card.appendChild(el('span', 'preset-flag', preset.flag));
      card.appendChild(el('span', 'preset-name', preset.name));
      card.appendChild(el('span', 'preset-status', installed ? 'Instalada' : '+ Agregar'));
      if (!installed) {
        card.onclick = function () {
          card.classList.add('loading');
          var statusEl = card.querySelector('.preset-status');
          statusEl.textContent = 'Descargando\u2026';
          window.Sources.add(preset.name, preset.url, '', function (err, channels) {
            card.classList.remove('loading');
            if (err) {
              statusEl.textContent = 'Error';
              $('list-status').textContent = err;
              setTimeout(function () { statusEl.textContent = '+ Agregar'; }, 3000);
            } else {
              card.classList.add('installed');
              statusEl.textContent = 'Instalada';
              card.onclick = null;
              renderInstalledAddons();
              reload(function () {
                $('list-status').textContent = preset.name + ': ' + channels.length + ' canales agregados.';
              });
            }
          });
        };
      }
      container.appendChild(card);
    });
  }

  function renderInstalledAddons() {
    var container = $('list-items');
    if (!container) { return; }
    container.innerHTML = '';
    var addons = window.Sources.addons();
    if (!addons.length) {
      container.appendChild(el('div', 'empty-addons', 'No hay listas instaladas.'));
      return;
    }
    addons.forEach(function (addon) {
      var card = el('div', 'addon-card');
      var info = el('div', 'addon-card-info');
      info.appendChild(el('div', 'addon-card-name', addon.name));
      info.appendChild(el('div', 'addon-card-url', addon.url));
      card.appendChild(info);
      var remove = el('button', 'addon-card-remove focusable', 'Quitar');
      remove.onclick = function () {
        window.Sources.remove(addon.url);
        renderInstalledAddons();
        renderPresets();
        window.Navigation.focus($('btn-add'));
        reload(function () { $('list-status').textContent = 'Lista eliminada.'; });
      };
      card.appendChild(remove);
      container.appendChild(card);
    });
  }

  function renderLists() {
    renderPresets();
    renderInstalledAddons();
  }

  function addList() {
    var url = $('list-url').value.trim();
    if (!url) { return; }
    $('list-status').textContent = 'Descargando lista\u2026';
    window.Sources.add('Lista personalizada', url, '', function (err, channels) {
      if (err) { $('list-status').textContent = err; return; }
      $('list-url').value = '';
      renderLists();
      reload(function () { $('list-status').textContent = 'Lista agregada: ' + channels.length + ' canales.'; });
    });
  }

  /* ---------- Favoritos ---------- */
  function renderFavs() {
    var grid = $('favs-grid');
    if (!grid) { return; }
    grid.innerHTML = '';
    var favItems = items.filter(function (it) { return window.Sources.isFavorite(it.url); });
    if (!favItems.length) {
      grid.appendChild(el('div', 'empty', 'A\u00fan no hay favoritos. Marca un canal con la estrella en TV en vivo.'));
      return;
    }
    favItems.forEach(function (it, i) {
      var card = el('button', 'fav-card focusable');
      var logo = el('div', 'fav-logo', it.logo ? '' : it.title.charAt(0).toUpperCase());
      if (it.logo) {
        var img = el('img');
        img.alt = '';
        img.onerror = function () { if (img.parentNode) { logo.removeChild(img); logo.textContent = it.title.charAt(0).toUpperCase(); } };
        img.src = it.logo;
        logo.appendChild(img);
      }
      card.appendChild(logo);
      card.appendChild(el('div', 'fav-name', it.title));
      card.appendChild(el('div', 'fav-group', it.group));
      card.onclick = function () { returnFocus = card; playFrom(favItems, i, 'favs'); };
      grid.appendChild(card);
    });
  }

  /* ---------- Cat\u00e1logo Magis ---------- */
  function catalogTabPill(root) {
    var label = window.Magis.ROOT_LABELS[root] || root;
    var pill = el('button', 'pill focusable' + (catalogRoot === root ? ' active' : ''), label);
    pill.setAttribute('data-root', root);
    pill.onclick = function () {
      catalogRoot = root;
      var pills = $('catalog-tabs').children;
      for (var j = 0; j < pills.length; j++) pills[j].classList.toggle('active', pills[j].getAttribute('data-root') === root);
      loadCatalog(root);
    };
    return pill;
  }

  function renderCatalogTabs() {
    $('catalog-tabs').innerHTML = '';
    window.Magis.ROOTS.forEach(function (r) { $('catalog-tabs').appendChild(catalogTabPill(r)); });
  }

  function posterCard(item) {
    var card = el('button', 'poster-card focusable');
    var imgWrap = el('div', 'poster-img-wrap');
    var letter = el('div', 'poster-letter', (item.title || '?').charAt(0).toUpperCase());
    imgWrap.appendChild(letter);
    if (item.poster || item.backdrop || item.icon) {
      var img = el('img', 'poster-img');
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = function () { img.style.display = 'none'; };
      img.src = item.poster || item.backdrop || item.icon;
      imgWrap.appendChild(img);
    }
    card.appendChild(imgWrap);
    var info = el('div', 'poster-info');
    info.appendChild(el('div', 'poster-title', item.title));
    if (item.score && item.score !== '\u2014') info.appendChild(el('div', 'poster-score', '\u2605 ' + item.score));
    card.appendChild(info);
    card.onclick = function () { returnFocus = card; showDetail(item); };
    return card;
  }

  function loadCatalog(root) {
    if (catalogLoading) return;
    if (catalogCache[root]) { renderCatalogRows(catalogCache[root]); return; }
    catalogLoading = true;
    $('catalog-status').textContent = 'Conectando al portal Magis\u2026';
    $('catalog-rows').innerHTML = '';
    $('catalog-search-results').classList.add('hidden');
    window.Magis.home(root, 1, function (err, data) {
      catalogLoading = false;
      if (err) {
        $('catalog-status').textContent = 'Error: ' + (err.message || err);
        console.error('[catalog]', err);
        return;
      }
      $('catalog-status').textContent = '';
      catalogCache[root] = data;
      renderCatalogRows(data);
    });
  }

  function renderCatalogRows(data) {
    $('catalog-rows').innerHTML = '';
    $('catalog-search-results').classList.add('hidden');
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
      var allRow = el('div', 'catalog-poster-grid');
      data.items.forEach(function (item) { allRow.appendChild(posterCard(item)); });
      $('catalog-rows').appendChild(allRow);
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
    });
  }

  function catalogSearch() {
    var q = $('catalog-search').value.trim();
    if (!q) return;
    $('catalog-status').textContent = 'Buscando "' + q + '"\u2026';
    $('catalog-rows').innerHTML = '';
    $('catalog-search-results').classList.add('hidden');
    window.Magis.search(q, 1, function (err, data) {
      $('catalog-status').textContent = '';
      if (err) { $('catalog-status').textContent = 'Error: ' + (err.message || err); return; }
      if (!data.items || !data.items.length) { $('catalog-status').textContent = 'Sin resultados para "' + q + '".'; return; }
      $('catalog-search-results').classList.remove('hidden');
      $('catalog-search-results').innerHTML = '';
      $('catalog-search-results').appendChild(el('h3', 'shelf-title', 'Resultados: ' + q));
      var grid = el('div', 'catalog-poster-grid');
      data.items.forEach(function (item) { grid.appendChild(posterCard(item)); });
      $('catalog-search-results').appendChild(grid);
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
    poster.src = item.poster || item.backdrop || item.icon || '';
    poster.style.display = (item.poster || item.backdrop || item.icon) ? '' : 'none';
    var bd = $('detail-backdrop');
    bd.style.backgroundImage = (item.backdrop || item.poster) ? 'url(' + (item.backdrop || item.poster) + ')' : 'none';
    $('detail-episodes').classList.add('hidden');
    $('detail-episodes').innerHTML = '';
    window.Navigation.focus($('detail-play'));

    if (item.kind === 'serie' || item.type === 'teleplay') {
      window.Magis.detail(item.id, function (err, data) {
        if (err || !data) return;
        if (data.item && data.item.synopsis) $('detail-synopsis').textContent = data.item.synopsis;
        if (data.episodes && data.episodes.length) {
          $('detail-episodes').classList.remove('hidden');
          $('detail-episodes').innerHTML = '<h3>Episodios</h3>';
          data.episodes.forEach(function (ep) {
            var btn = el('button', 'episode-btn focusable', 'Ep ' + ep.number + ': ' + (ep.title || 'Sin t\u00edtulo'));
            btn.onclick = function () { resolveAndPlay(item.id, ep.id, item.title + ' · Ep ' + ep.number); };
            $('detail-episodes').appendChild(btn);
          });
        }
      });
    } else {
      window.Magis.detail(item.id, function (err, data) {
        if (!err && data && data.item && data.item.synopsis) $('detail-synopsis').textContent = data.item.synopsis;
      });
    }
  }

  function hideDetail() {
    $('detail-overlay').classList.add('hidden');
    detailItem = null;
    var focused = $('catalog-rows').querySelector('.poster-card.focusable') || tabButton('catalog');
    window.Navigation.focus(focused);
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

  /* ---------- Reloj ---------- */
  function updateClock() {
    var now = new Date();
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    $('clock').textContent = pad(now.getHours()) + ':' + pad(now.getMinutes());
  }

  var catalogInited = false;
  function initCatalog() {
    if (catalogInited) return;
    catalogInited = true;
    renderCatalogTabs();
    $('catalog-search-btn').onclick = catalogSearch;
    $('catalog-search').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || window.Platform.keyName(e) === 'ok') catalogSearch();
    });
    $('detail-play').onclick = function () {
      if (!detailItem) return;
      resolveAndPlay(detailItem.id, '', detailItem.title);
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
    var typing = document.activeElement === $('list-url') || document.activeElement === $('catalog-search');
    if (typing && (key === 'imeDone' || key === 'imeCancel')) {
      window.Navigation.focus(document.activeElement === $('catalog-search') ? $('catalog-search-btn') : $('btn-add'));
      return;
    }
    if (typing && (key === 'left' || key === 'right')) { return; }
    if (key === 'back') {
      e.preventDefault();
      if (!$('detail-overlay').classList.contains('hidden')) { hideDetail(); }
      else if (tab !== 'tv') { setTab('tv'); } else { window.Platform.exit(); }
    } else if (key === 'left' || key === 'right' || key === 'up' || key === 'down') {
      e.preventDefault();
      window.Navigation.move($('app'), key);
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (!currentUrl) { return; }
    if (document.hidden) { window.Player.suspend(); } else { window.Player.restore(); }
  });

  /* ---------- Sidebar ---------- */
  var sidebarBtns = document.querySelectorAll('.sidebar-tab');
  for (var i = 0; i < sidebarBtns.length; i++) {
    (function (btn) {
      btn.onclick = function () { setTab(btn.getAttribute('data-tab')); };
    })(sidebarBtns[i]);
  }

  $('tv-preview').onclick = function () { if (currentUrl) { enterFullscreen(false); } };
  $('btn-add').onclick = addList;

  /* ---------- Ajustes ---------- */
  if ($('setting-fontsize')) { $('setting-fontsize').onclick = cycleFontSize; }
  if ($('setting-clear-lists')) {
    $('setting-clear-lists').onclick = function () {
      window.Sources.clearLists();
      renderLists();
      reload(function () {});
    };
  }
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
  setInterval(updateClock, 30000);
  renderLists();
  reload(function (errors) {
    if (errors.length) {
      setTab('lists');
      $('list-status').textContent = 'No cargaron: ' + errors.join(' | ');
    } else {
      setTab(window.Sources.lists().length ? 'tv' : 'home');
    }
  });
}());

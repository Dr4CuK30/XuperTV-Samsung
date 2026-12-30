(function () {
  'use strict';
  var PAGE = 60;      // canales por tanda: las listas grandes no caben enteras en la memoria de la TV
  var SHELF_MAX = 40; // tarjetas por estantería en Destacados; la lista completa vive en la pestaña TV
  var $ = function (id) { return document.getElementById(id); };
  var items = [];
  var groups = {};
  var groupNames = [];
  var tab = 'home';            // pestaña visible: home | tv | lists
  var fullscreen = false;      // reproductor a pantalla completa
  var queue = [];              // cola de reproducción actual
  var playing = -1;            // índice dentro de la cola
  var playContext = 'home';    // desde dónde se abrió: 'tv' (vista previa) u otra pestaña
  var currentUrl = null;       // para marcar el canal sonando en la lista
  var tvFilter = 'all';        // all | fav | nombre de grupo
  var tvChannels = [];
  var tvRendered = 0;
  var returnFocus = null;
  var osdTimer = null;

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text) { node.textContent = text; }
    return node;
  }

  /* ---------- Pestañas ---------- */
  function setTab(name) {
    if (tab === 'tv' && name !== 'tv' && currentUrl && !fullscreen) { stopPlayback(); }
    tab = name;
    ['home', 'tv', 'lists'].forEach(function (id) { $(id).classList.toggle('hidden', id !== name); });
    ['tv', 'home', 'lists'].forEach(function (id) { $('tab-' + id).classList.toggle('active', id === name); });
    if (name === 'home') { window.Navigation.focus($('hero').firstChild || $('tab-home')); }
    if (name === 'tv') { window.Navigation.focus($('tv-channels').querySelector('.ch-main') || $('tv-preview')); }
    if (name === 'lists') { window.Navigation.focus($('list-url')); }
  }

  /* ---------- Destacados ---------- */
  function artFor(item, letterClass) {
    var art = element('div', letterClass, item.title.charAt(0).toUpperCase());
    if (item.logo) {
      var image = element('img');
      image.alt = '';
      image.onerror = function () { if (image.parentNode) { art.removeChild(image); } };
      image.src = item.logo;
      art.appendChild(image);
    }
    return art;
  }

  function heroCard(item, itemQueue, index) {
    var card = element('button', 'hero-card focusable');
    card.appendChild(artFor(item, 'hero-letter'));
    card.appendChild(element('div', 'hero-title', item.title));
    card.onclick = function () { returnFocus = card; playFrom(itemQueue, index, 'home'); };
    return card;
  }

  function smallCard(item, itemQueue, index) {
    var card = element('button', 'card focusable');
    var art = artFor(item, 'card-art');
    card.appendChild(art);
    card.appendChild(element('div', 'card-title', item.title));
    card.onclick = function () { returnFocus = card; playFrom(itemQueue, index, 'home'); };
    return card;
  }

  function renderHome() {
    $('hero').innerHTML = '';
    $('shelves').innerHTML = '';
    if (!items.length) {
      $('shelves').appendChild(element('div', 'empty', 'No hay contenido todavía. Agrega una lista en LISTAS M3U.'));
      return;
    }
    // El héroe prefiere el contenido de las listas del usuario al catálogo incluido.
    var heroItems = items.filter(function (item) { return window.OPEN_CATALOG.indexOf(item) === -1; }).slice(0, 2);
    if (heroItems.length < 2) { heroItems = items.slice(0, 2); }
    heroItems.forEach(function (item) {
      var list = groups[item.group] || items;
      $('hero').appendChild(heroCard(item, list, list.indexOf(item)));
    });
    groupNames.forEach(function (name) {
      var list = groups[name];
      var title = element('h3', 'shelf-title', name);
      var extra = list.length > SHELF_MAX ? ' · completo en TV' : '';
      title.appendChild(element('small', '', list.length + (list.length === 1 ? ' título' : ' títulos') + extra));
      $('shelves').appendChild(title);
      var row = element('div', 'row-items scroll-x');
      list.slice(0, SHELF_MAX).forEach(function (item, index) {
        row.appendChild(smallCard(item, list, index));
      });
      $('shelves').appendChild(row);
    });
  }

  /* ---------- TV en vivo ---------- */
  function filterPill(label, value) {
    var pill = element('button', 'pill focusable', label);
    pill.setAttribute('data-filter', value);
    if (tvFilter === value) { pill.classList.add('active'); }
    pill.onclick = function () {
      tvFilter = value;
      Array.prototype.forEach.call($('tv-filters').children, function (other) {
        other.classList.toggle('active', other.getAttribute('data-filter') === value);
      });
      renderChannels();
    };
    return pill;
  }

  function renderFilters() {
    $('tv-filters').innerHTML = '';
    $('tv-filters').appendChild(filterPill('Todos', 'all'));
    $('tv-filters').appendChild(filterPill('★ Favoritos', 'fav'));
    groupNames.forEach(function (name) { $('tv-filters').appendChild(filterPill(name, name)); });
  }

  function channelRow(item, index) {
    var row = element('div', 'ch');
    var main = element('button', 'ch-main focusable');
    main.appendChild(element('span', 'ch-dot', '●'));
    var logo = element('span', 'ch-logo', item.logo ? '' : item.title.charAt(0).toUpperCase());
    if (item.logo) {
      var image = element('img');
      image.alt = '';
      image.onerror = function () { if (image.parentNode) { logo.removeChild(image); logo.textContent = item.title.charAt(0).toUpperCase(); } };
      image.src = item.logo;
      logo.appendChild(image);
    }
    main.appendChild(logo);
    main.appendChild(element('span', 'ch-name', item.title));
    main.onclick = function () { returnFocus = main; playFrom(tvChannels, index, 'tv'); };
    main.onfocus = function () { if (index >= tvRendered - 10) { renderMoreChannels(); } };
    var fav = element('button', 'ch-fav focusable', window.Sources.isFavorite(item.url) ? '★' : '☆');
    if (window.Sources.isFavorite(item.url)) { fav.classList.add('on'); }
    fav.onclick = function () {
      var on = window.Sources.toggleFavorite(item.url);
      fav.textContent = on ? '★' : '☆';
      fav.classList.toggle('on', on);
      if (tvFilter === 'fav' && !on) { renderChannels(); window.Navigation.focus($('tv-channels').querySelector('.ch-main') || $('tv-preview')); }
    };
    if (item.url === currentUrl) { row.classList.add('now'); }
    row.appendChild(main);
    row.appendChild(fav);
    return row;
  }

  function renderMoreChannels() {
    var fragment = document.createDocumentFragment();
    var end = Math.min(tvRendered + PAGE, tvChannels.length);
    for (; tvRendered < end; tvRendered++) { fragment.appendChild(channelRow(tvChannels[tvRendered], tvRendered)); }
    $('tv-channels').appendChild(fragment);
  }

  function renderChannels() {
    if (tvFilter === 'all') { tvChannels = items.slice(); }
    else if (tvFilter === 'fav') { tvChannels = items.filter(function (item) { return window.Sources.isFavorite(item.url); }); }
    else { tvChannels = (groups[tvFilter] || []).slice(); }
    tvRendered = 0;
    $('tv-channels').innerHTML = '';
    $('tv-channels').scrollTop = 0;
    if (!tvChannels.length) {
      var message = tvFilter === 'fav'
        ? 'Aún no hay favoritos. Marca un canal con la estrella ☆.'
        : 'No hay canales. Agrega una lista en LISTAS M3U.';
      $('tv-channels').appendChild(element('div', 'empty', message));
      return;
    }
    renderMoreChannels();
  }

  function markNowPlaying() {
    Array.prototype.forEach.call($('tv-channels').querySelectorAll('.ch'), function (row, index) {
      row.classList.toggle('now', tvChannels[index] && tvChannels[index].url === currentUrl);
    });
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

  /* ---------- Reproducción ---------- */
  function playFrom(list, index, context) {
    if (index < 0 || index >= list.length) { return; }
    queue = list;
    playing = index;
    playContext = context;
    currentUrl = list[index].url;
    if (context === 'tv' && !fullscreen) {
      var rect = previewRect();
      window.Player.setRect(rect.x, rect.y, rect.w, rect.h);
      setPreviewUi(true, 'Cargando…');
      markNowPlaying();
      window.Player.open(currentUrl);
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
    $('osd-title').textContent = queue[playing].title;
    $('osd-time').textContent = '';
    $('osd-progress').style.width = '0';
    $('player-message').textContent = '';
    if (reopen) { window.Player.open(currentUrl); }
    showOsd();
  }

  function exitFullscreen() {
    fullscreen = false;
    clearTimeout(osdTimer);
    $('player').classList.add('hidden');
    $('app').classList.remove('hidden');
    if (playContext === 'tv') {
      // El canal sigue sonando en la vista previa.
      var rect = previewRect();
      window.Player.setRect(rect.x, rect.y, rect.w, rect.h);
      setPreviewUi(true, '');
      markNowPlaying();
      window.Navigation.focus($('tv-preview'));
      return;
    }
    stopPlayback();
    window.Navigation.focus(returnFocus || $('tab-home'));
  }

  function stopPlayback() {
    window.Player.close();
    clearTimeout(osdTimer);
    currentUrl = null;
    playing = -1;
    setPreviewUi(false, 'Elige un canal de la lista ▶');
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
    window.Player.open(currentUrl);
    if (playContext === 'tv') { markNowPlaying(); }
  }

  /* ---------- OSD ---------- */
  function clock(ms) {
    var total = Math.floor(ms / 1000);
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return Math.floor(total / 3600) + ':' + pad(Math.floor(total / 60) % 60) + ':' + pad(total % 60);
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
      var labels = { loading: 'Cargando…', playing: 'Reproduciendo', paused: 'En pausa' };
      if (fullscreen) {
        $('osd-state').textContent = labels[state];
        $('player-message').textContent = state === 'loading' ? labels.loading : '';
        showOsd();
        return;
      }
      if (playContext === 'tv') { setPreviewUi(true, state === 'loading' ? 'Cargando…' : ''); }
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
    onTime: function (now, total) {
      if (!fullscreen) { return; }
      $('osd-time').textContent = total ? clock(now) + ' / ' + clock(total) : 'En vivo';
      $('osd-progress').style.width = total ? Math.min(100, now / total * 100) + '%' : '100%';
    }
  });

  /* ---------- Catálogo ---------- */
  function reload(done) {
    window.Sources.loadAll(function (loaded, errors) {
      items = loaded;
      groups = Object.create(null);
      groupNames = [];
      items.forEach(function (item) {
        if (!groups[item.group]) { groups[item.group] = []; groupNames.push(item.group); }
        groups[item.group].push(item);
      });
      // Si el filtro apuntaba a un grupo que ya no existe, vuelve a Todos.
      if (tvFilter !== 'all' && tvFilter !== 'fav' && !groups[tvFilter]) { tvFilter = 'all'; }
      renderHome();
      renderFilters();
      renderChannels();
      done(errors);
    });
  }

  /* ---------- Listas ---------- */
  function renderLists() {
    $('list-items').innerHTML = '';
    window.Sources.lists().forEach(function (url) {
      var button = element('button', 'focusable', '✕ Quitar: ' + url);
      button.onclick = function () {
        window.Sources.remove(url);
        renderLists();
        window.Navigation.focus($('btn-add'));
        reload(function () { $('list-status').textContent = 'Lista eliminada.'; });
      };
      $('list-items').appendChild(button);
    });
  }

  function addList() {
    $('list-status').textContent = 'Descargando lista…';
    window.Sources.add($('list-url').value.trim(), function (error, added) {
      if (error) { $('list-status').textContent = error; return; }
      $('list-url').value = '';
      renderLists();
      reload(function () { $('list-status').textContent = 'Lista agregada: ' + added.length + ' streams.'; });
    });
  }

  /* ---------- Reloj de la barra ---------- */
  function updateClock() {
    var now = new Date();
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    $('clock').textContent = pad(now.getHours()) + ':' + pad(now.getMinutes());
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

  document.addEventListener('keydown', function (event) {
    var key = window.Platform.keyName(event);
    if (!key) { return; }
    if (fullscreen) { event.preventDefault(); playerKey(key); return; }
    var typing = document.activeElement === $('list-url');
    if (typing && (key === 'imeDone' || key === 'imeCancel')) { window.Navigation.focus($('btn-add')); return; }
    if (typing && (key === 'left' || key === 'right')) { return; } // mueve el cursor del texto
    if (key === 'back') {
      event.preventDefault();
      if (tab !== 'tv') { setTab('tv'); } else { window.Platform.exit(); }
    } else if (key === 'left' || key === 'right' || key === 'up' || key === 'down') {
      event.preventDefault();
      window.Navigation.move($('app'), key);
    }
    // OK activa el botón enfocado mediante el click nativo.
  });

  // La TV exige liberar el decodificador cuando la app pasa a segundo plano.
  document.addEventListener('visibilitychange', function () {
    if (!currentUrl) { return; }
    if (document.hidden) { window.Player.suspend(); } else { window.Player.restore(); }
  });

  $('tab-tv').onclick = function () { setTab('tv'); };
  $('tab-home').onclick = function () { setTab('home'); };
  $('tab-lists').onclick = function () { setTab('lists'); };
  $('tv-preview').onclick = function () { if (currentUrl) { enterFullscreen(false); } };
  $('btn-add').onclick = addList;

  window.Platform.init();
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

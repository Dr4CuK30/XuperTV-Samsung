(function () {
  'use strict';
  var PAGE = 60; // tarjetas por tanda: las listas grandes no caben enteras en la memoria de la TV
  var $ = function (id) { return document.getElementById(id); };
  var items = [];
  var groups = {};
  var visible = [];
  var rendered = 0;
  var currentGroup = null;
  var screen = 'browse';
  var playing = -1;
  var returnFocus = null;
  var osdTimer = null;

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text) { node.textContent = text; }
    return node;
  }

  function show(name) {
    screen = name;
    ['browse', 'lists', 'player'].forEach(function (id) { $(id).classList.toggle('hidden', id !== name); });
  }

  /* ---------- Catálogo ---------- */
  function createCard(item, index) {
    var card = element('button', 'card focusable');
    var art = element('div', 'card-art', item.title.charAt(0).toUpperCase());
    if (item.logo) {
      var image = element('img');
      image.alt = '';
      image.onerror = function () { art.removeChild(image); };
      image.src = item.logo;
      art.appendChild(image);
    }
    card.appendChild(art);
    card.appendChild(element('div', 'card-title', item.title));
    card.onclick = function () { returnFocus = card; play(index); };
    card.onfocus = function () { if (index >= rendered - 8) { renderMore(); } };
    return card;
  }

  function renderMore() {
    var fragment = document.createDocumentFragment();
    var end = Math.min(rendered + PAGE, visible.length);
    for (; rendered < end; rendered++) { fragment.appendChild(createCard(visible[rendered], rendered)); }
    $('grid').appendChild(fragment);
  }

  function selectGroup(name) {
    currentGroup = name;
    visible = groups[name] || [];
    rendered = 0;
    $('grid').innerHTML = '';
    $('grid').scrollTop = 0;
    $('section-title').textContent = name;
    $('section-count').textContent = visible.length + (visible.length === 1 ? ' título' : ' títulos');
    renderMore();
    Array.prototype.forEach.call($('categories').children, function (button) {
      button.classList.toggle('active', button.textContent === name);
    });
  }

  function reload(done) {
    window.Sources.loadAll(function (loaded, errors) {
      items = loaded;
      groups = Object.create(null);
      items.forEach(function (item) { (groups[item.group] = groups[item.group] || []).push(item); });
      $('categories').innerHTML = '';
      Object.keys(groups).forEach(function (name) {
        var button = element('button', 'side-btn focusable', name);
        button.onclick = function () { selectGroup(name); window.Navigation.focus($('grid').firstChild); };
        $('categories').appendChild(button);
      });
      selectGroup(groups[currentGroup] ? currentGroup : Object.keys(groups)[0]);
      done(errors);
    });
  }

  /* ---------- Listas ---------- */
  function renderLists() {
    $('list-items').innerHTML = '';
    window.Sources.lists().forEach(function (url) {
      var button = element('button', 'focusable', 'Quitar: ' + url);
      button.onclick = function () {
        window.Sources.remove(url);
        renderLists();
        window.Navigation.focus($('btn-close-lists'));
        reload(function () { $('list-status').textContent = 'Lista eliminada.'; });
      };
      $('list-items').appendChild(button);
    });
  }

  function openLists(message) {
    $('list-status').textContent = message || '';
    renderLists();
    show('lists');
    window.Navigation.focus($('list-url'));
  }

  function closeLists() {
    show('browse');
    window.Navigation.focus($('btn-lists'));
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

  /* ---------- Reproductor ---------- */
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

  function play(index) {
    if (index < 0 || index >= visible.length) { return; }
    playing = index;
    show('player');
    if (document.activeElement) { document.activeElement.blur(); }
    $('osd-title').textContent = visible[index].title;
    $('osd-time').textContent = '';
    $('osd-progress').style.width = '0';
    window.Player.open(visible[index].url);
    showOsd();
  }

  function stop() {
    window.Player.close();
    clearTimeout(osdTimer);
    show('browse');
    window.Navigation.focus($('grid').children[playing] || returnFocus);
  }

  window.Player.on({
    onState: function (state) {
      var labels = { loading: 'Cargando…', playing: 'Reproduciendo', paused: 'En pausa' };
      if (state === 'ended') { stop(); return; }
      $('osd-state').textContent = labels[state];
      $('player-message').textContent = state === 'loading' ? labels.loading : '';
      showOsd();
    },
    onError: function (message) {
      $('player-message').textContent = 'No se pudo reproducir: ' + message;
      $('osd-state').textContent = 'Error';
      $('osd').classList.remove('hidden');
    },
    onTime: function (now, total) {
      $('osd-time').textContent = total ? clock(now) + ' / ' + clock(total) : 'En vivo';
      $('osd-progress').style.width = total ? Math.min(100, now / total * 100) + '%' : '100%';
    }
  });

  /* ---------- Control remoto ---------- */
  function playerKey(key) {
    if (key === 'back' || key === 'stop') { stop(); return; }
    if (key === 'ok' || key === 'playpause') { window.Player.toggle(); }
    if (key === 'play' && !window.Player.isPlaying()) { window.Player.toggle(); }
    if (key === 'pause' && window.Player.isPlaying()) { window.Player.toggle(); }
    if (key === 'left' || key === 'rewind') { window.Player.seek(-10000); }
    if (key === 'right' || key === 'forward') { window.Player.seek(10000); }
    if (key === 'up' || key === 'prev') { play(playing - 1); }
    if (key === 'down' || key === 'next') { play(playing + 1); }
    showOsd();
  }

  document.addEventListener('keydown', function (event) {
    var key = window.Platform.keyName(event);
    if (!key) { return; }
    if (screen === 'player') { event.preventDefault(); playerKey(key); return; }
    var typing = document.activeElement === $('list-url');
    if (typing && (key === 'imeDone' || key === 'imeCancel')) { window.Navigation.focus($('btn-add')); return; }
    if (typing && (key === 'left' || key === 'right')) { return; } // mueve el cursor del texto
    if (key === 'back') {
      event.preventDefault();
      if (screen === 'lists') { closeLists(); } else { window.Platform.exit(); }
    } else if (key === 'left' || key === 'right' || key === 'up' || key === 'down') {
      event.preventDefault();
      window.Navigation.move($(screen), key);
    }
    // OK activa el botón enfocado mediante el click nativo.
  });

  // La TV exige liberar el decodificador cuando la app pasa a segundo plano.
  document.addEventListener('visibilitychange', function () {
    if (screen !== 'player') { return; }
    if (document.hidden) { window.Player.suspend(); } else { window.Player.restore(); }
  });

  $('btn-lists').onclick = function () { openLists(); };
  $('btn-add').onclick = addList;
  $('btn-close-lists').onclick = closeLists;

  window.Platform.init();
  reload(function (errors) {
    if (errors.length) { openLists('No cargaron: ' + errors.join(' | ')); }
    else { window.Navigation.focus($('grid').firstChild); }
  });
}());

/* Controles de película: barra de avance, idioma, subtítulos y resolución.
   La TV en vivo sigue usando el OSD sencillo de app.js. */
(function () {
  'use strict';
  var HIDE_MS = 6000;
  var COMMIT_MS = 700; // espera a que dejen de pulsar ◀ ▶ antes de saltar
  var AUDIO_KEY = 'faro.movie.audio';
  var SUB_KEY = 'faro.movie.subs';
  var NAMES = {
    es: 'Español', spa: 'Español', esp: 'Español', lat: 'Español latino', 'es-419': 'Español latino', cas: 'Español de España',
    en: 'Inglés', eng: 'Inglés', pt: 'Portugués', por: 'Portugués', fr: 'Francés', fra: 'Francés', fre: 'Francés',
    it: 'Italiano', ita: 'Italiano', de: 'Alemán', deu: 'Alemán', ger: 'Alemán', ja: 'Japonés', jpn: 'Japonés',
    ko: 'Coreano', kor: 'Coreano', zh: 'Chino', chi: 'Chino', zho: 'Chino'
  };
  var $ = function (id) { return document.getElementById(id); };
  var movie = null;
  var state = 'loading';
  var now = 0;
  var total = 0;
  var target = null;   // destino mientras se mueve la barra
  var presses = 0;
  var landing = null;  // salto en curso: hasta que llegue, el reproductor sigue informando el tiempo viejo
  var commitTimer = null;
  var hideTimer = null;
  var noticeTimer = null;
  var subTimer = null;
  var cues = [];
  var subIndex = -1;
  var subRequest = 0;
  var audio = [];
  var audioId = null;
  var quality = null;
  var resumeAt = 0;    // punto al que volver tras cambiar de resolución
  var tracksReady = false;
  var menuOpener = null;
  var onExit = function () {};

  function langName(code) { return NAMES[String(code || '').toLowerCase()] || (code ? String(code).toUpperCase() : 'Desconocido'); }
  function isSpanish(code) { return /^Español/.test(langName(code)); }
  function qualityName(q) { return q ? String(q) : 'Única'; }
  function visible(id) { return !$(id).classList.contains('hidden'); }

  function clock(ms) {
    var t = Math.max(0, Math.floor(ms / 1000));
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return Math.floor(t / 3600) + ':' + pad(Math.floor(t / 60) % 60) + ':' + pad(t % 60);
  }

  /* ---------- Pintado ---------- */
  function paintTime() {
    var shown = target === null ? now : target;
    var pct = total ? Math.min(100, shown / total * 100) : 0;
    $('movie-fill').style.width = pct + '%';
    $('movie-thumb').style.left = pct + '%';
    $('movie-now').textContent = clock(shown);
    $('movie-total').textContent = total ? clock(total) : '--:--:--';
    $('movie-bubble').classList.toggle('hidden', target === null);
    $('movie-bubble').textContent = clock(shown);
    $('movie-bubble').style.left = Math.max(5, Math.min(95, pct)) + '%';
  }

  function paintButtons() {
    var track = audio.filter(function (a) { return a.id === audioId; })[0];
    $('movie-audio').textContent = 'Idioma: ' + (track ? track.name : 'Original');
    $('movie-subs').textContent = 'Subtítulos: ' + (subIndex < 0 ? 'No' : langName(movie.subtitles[subIndex].lang));
    $('movie-quality').textContent = 'Resolución: ' + qualityName(quality && quality.quality);
  }

  function show() {
    $('movie-controls').classList.remove('hidden');
    $('player').classList.add('controls-on');
    if (!visible('movie-menu') && !$('movie-controls').contains(document.activeElement)) { window.Navigation.focus($('movie-bar')); }
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      if (state === 'playing' && target === null && !visible('movie-menu')) { hide(); }
    }, HIDE_MS);
  }

  function hide() {
    clearTimeout(hideTimer);
    $('movie-controls').classList.add('hidden');
    $('player').classList.remove('controls-on');
  }

  function paintMessage() {
    $('player-message').textContent = { loading: 'Cargando…', paused: '❚❚ En pausa · OK para seguir' }[state] || '';
  }

  function notice(text) {
    landing = null;
    $('player-message').textContent = text;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(paintMessage, 5000);
  }

  /* ---------- Avance ---------- */
  function scrub(direction) {
    total = total || window.Player.duration();
    if (!total) { notice('Calculando la duración de la película…'); return; }
    presses += 1;
    var stepMs = presses > 20 ? 120000 : presses > 8 ? 60000 : presses > 3 ? 30000 : 10000;
    moveTo((target === null ? now : target) + direction * stepMs);
  }

  function moveTo(ms) {
    target = Math.max(0, Math.min(total - 5000, ms));
    paintTime();
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, COMMIT_MS);
  }

  function jumpTo(ms) {
    landing = { from: window.Player.position(), to: ms, until: Date.now() + 30000 };
    now = ms;
    window.Player.seekTo(ms);
  }

  function commit() {
    clearTimeout(commitTimer);
    if (target === null) { return; }
    var ms = target;
    target = null;
    presses = 0;
    jumpTo(ms);
    paintTime();
    show();
  }

  /* ---------- Subtítulos ---------- */
  function drawSubtitle() { $('subtitle').textContent = cues.length ? window.Subtitles.textAt(cues, window.Player.position()) : ''; }

  function decode(buffer) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
    catch (e) { return new TextDecoder('windows-1252').decode(buffer); }
  }

  function setSubtitles(index) {
    var mine = ++subRequest;
    subIndex = index;
    cues = [];
    clearInterval(subTimer);
    $('subtitle').textContent = '';
    paintButtons();
    if (index < 0) { return; }
    function failed() {
      if (mine !== subRequest) { return; }
      subIndex = -1;
      paintButtons();
      notice('No se pudieron cargar los subtítulos');
    }
    window.Player.assetUrl(movie.subtitles[index].url, function (err, url) {
      if (err) { failed(); return; }
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.responseType = 'arraybuffer';
      x.timeout = 15000;
      x.onload = function () {
        if (mine !== subRequest) { return; }
        cues = x.status < 400 ? window.Subtitles.parse(decode(x.response)) : [];
        if (!cues.length) { failed(); return; }
        subTimer = setInterval(drawSubtitle, 200);
      };
      x.onerror = x.ontimeout = failed;
      x.send();
    });
  }

  function findSubtitle(test) {
    for (var i = 0; i < movie.subtitles.length; i++) { if (test(movie.subtitles[i].lang)) { return i; } }
    return -1;
  }

  function defaultSubtitles() {
    var saved = localStorage.getItem(SUB_KEY);
    if (saved === 'off') { return -1; }
    if (saved) { return findSubtitle(function (l) { return langName(l) === saved; }); }
    // Sin elección previa: subtítulos en español solo si la película no trae audio en español.
    return (movie.audio || []).some(isSpanish) ? -1 : findSubtitle(isSpanish);
  }

  /* ---------- Idioma y resolución ---------- */
  function loadAudio() {
    var declared = (quality && quality.audio) || movie.audio || [];
    audio = window.Player.audioTracks().map(function (t, i) {
      var code = NAMES[t.lang.toLowerCase()] ? t.lang : declared[i] || t.lang;
      return { id: t.id, code: code, name: code ? langName(code) : 'Pista ' + (i + 1) };
    });
    if (!audio.length) { return; }
    var saved = localStorage.getItem(AUDIO_KEY);
    var pick = audio.filter(function (a) { return a.name === saved; })[0] ||
      audio.filter(function (a) { return isSpanish(a.code); })[0] || audio[0];
    if (pick === audio[0] || window.Player.setAudio(pick.id)) { audioId = pick.id; } else { audioId = audio[0].id; }
  }

  function openQuality(q, at) {
    quality = q;
    tracksReady = false;
    landing = null;
    resumeAt = at;
    window.Player.open(q.url, { headers: q.headers, mime: q.mime, movie: true });
  }

  /* ---------- Menús ---------- */
  function option(label, selected, action) {
    var b = document.createElement('button');
    b.className = 'movie-option focusable' + (selected ? ' selected' : '');
    b.textContent = (selected ? '✓ ' : '') + label;
    b.onclick = function () { closeMenu(); if (!selected) { action(); paintButtons(); } };
    return b;
  }

  function openMenu(opener, title, options, note) {
    menuOpener = opener;
    var menu = $('movie-menu');
    menu.innerHTML = '';
    var h = document.createElement('h2');
    h.textContent = title;
    menu.appendChild(h);
    options.forEach(function (o) { menu.appendChild(o); });
    if (note) {
      var p = document.createElement('p');
      p.textContent = note;
      menu.appendChild(p);
    }
    menu.appendChild(option('Volver', false, function () {}));
    menu.classList.remove('hidden');
    window.Navigation.focus(menu.querySelector('.selected') || menu.querySelector('.movie-option'));
  }

  function closeMenu() {
    $('movie-menu').classList.add('hidden');
    window.Navigation.focus(menuOpener);
    show();
  }

  function audioMenu() {
    var note = '';
    if (!audio.length) {
      var names = (movie.audio || []).map(langName).join(', ');
      note = (names ? 'Esta película trae: ' + names + '. ' : '') + 'Aquí no se puede cambiar el idioma.';
    } else if (audio.length === 1) { note = 'Esta película solo trae un idioma.'; }
    openMenu($('movie-audio'), 'Idioma', audio.map(function (a) {
      return option(a.name, a.id === audioId, function () {
        if (!window.Player.setAudio(a.id)) { notice('No se pudo cambiar el idioma'); return; }
        audioId = a.id;
        localStorage.setItem(AUDIO_KEY, a.name);
      });
    }), note);
  }

  function subtitleMenu() {
    var list = [option('Sin subtítulos', subIndex < 0, function () { localStorage.setItem(SUB_KEY, 'off'); setSubtitles(-1); })];
    movie.subtitles.forEach(function (s, i) {
      list.push(option(langName(s.lang), i === subIndex, function () { localStorage.setItem(SUB_KEY, langName(s.lang)); setSubtitles(i); }));
    });
    openMenu($('movie-subs'), 'Subtítulos', list, movie.subtitles.length ? '' : 'Esta película no trae subtítulos.');
  }

  function qualityMenu() {
    openMenu($('movie-quality'), 'Resolución', movie.qualities.map(function (q) {
      return option(qualityName(q.quality), q === quality, function () { openQuality(q, now); });
    }), movie.qualities.length > 1 ? '' : 'Es la única disponible para esta película.');
  }

  /* ---------- Ciclo de vida ---------- */
  function start(item, exit) {
    movie = { title: item.title, audio: item.audio || [], subtitles: item.subtitles || [], qualities: item.qualities || [item] };
    onExit = exit;
    state = 'loading';
    now = total = presses = 0;
    target = landing = null;
    audio = [];
    audioId = null;
    $('movie-title').textContent = item.title;
    $('player-message').textContent = '';
    $('player').classList.add('movie-mode');
    $('movie-menu').classList.add('hidden');
    quality = movie.qualities.filter(function (q) { return q.url === item.url; })[0] || movie.qualities[0];
    setSubtitles(defaultSubtitles());
    paintTime();
    show();
    openQuality(quality, 0);
  }

  function stop() {
    if (!movie) { return; }
    [commitTimer, hideTimer, noticeTimer].forEach(clearTimeout);
    clearInterval(subTimer);
    subRequest += 1;
    cues = [];
    movie = null;
    $('subtitle').textContent = '';
    $('player-message').textContent = '';
    $('movie-menu').classList.add('hidden');
    $('movie-controls').classList.add('hidden');
    $('player').classList.remove('movie-mode', 'controls-on');
  }

  function onState(next) {
    state = next;
    clearTimeout(noticeTimer);
    paintMessage();
    paintButtons();
    show();
  }

  function onTime(ms, duration) {
    total = duration;
    if (landing && Math.abs(ms - landing.from) < Math.abs(ms - landing.to) && Date.now() < landing.until) { return; }
    landing = null;
    now = ms;
    if (!tracksReady) {
      tracksReady = true;
      loadAudio();
      paintButtons();
      if (resumeAt) { jumpTo(resumeAt); resumeAt = 0; }
    } else if (!audio.length && window.Player.audioTracks().length) {
      loadAudio();
      paintButtons();
    }
    if (target === null) { paintTime(); }
  }

  // Con la barra en movimiento, OK confirma el salto; no debe además pausar.
  function toggle() {
    if (target !== null) { commit(); return; }
    window.Player.toggle();
  }

  function setPlaying(on) {
    commit();
    if (window.Player.isPlaying() !== on) { window.Player.toggle(); }
  }

  function key(name) {
    if (visible('movie-menu')) {
      if (name === 'back') { closeMenu(); }
      else if (name === 'ok') { document.activeElement.click(); }
      else if (name === 'up' || name === 'down') { window.Navigation.move($('movie-menu'), name); }
      return;
    }
    if (name === 'back') { if (visible('movie-controls') && state === 'playing') { hide(); } else { onExit(); } return; }
    if (name === 'stop') { onExit(); return; }
    var wasVisible = visible('movie-controls');
    show();
    if (name === 'playpause') { toggle(); }
    else if (name === 'play') { setPlaying(true); }
    else if (name === 'pause') { setPlaying(false); }
    else if (name === 'rewind') { scrub(-1); }
    else if (name === 'forward') { scrub(1); }
    else if (document.activeElement === $('movie-bar')) {
      if (name === 'left') { scrub(-1); }
      else if (name === 'right') { scrub(1); }
      else if (name === 'ok') { toggle(); }
      else if (name === 'down' && wasVisible) { window.Navigation.focus($('movie-audio')); }
    } else if (name === 'up') { window.Navigation.focus($('movie-bar')); }
    else if (name === 'left' || name === 'right') { window.Navigation.move($('movie-buttons'), name); }
    else if (name === 'ok') { document.activeElement.click(); }
  }

  $('movie-restart').onclick = function () { if (total) { moveTo(0); commit(); } };
  $('movie-audio').onclick = audioMenu;
  $('movie-subs').onclick = subtitleMenu;
  $('movie-quality').onclick = qualityMenu;
  $('movie-exit').onclick = function () { onExit(); };
  $('movie-bar').onclick = function (e) {
    var box = $('movie-bar').getBoundingClientRect();
    if (total && e.clientX) { moveTo((e.clientX - box.left) / box.width * total); commit(); }
  };
  $('player').onmousemove = function () { if (movie) { show(); } };

  window.Movie = { start: start, stop: stop, key: key, onState: onState, onTime: onTime, notice: notice, active: function () { return !!movie; } };
}());

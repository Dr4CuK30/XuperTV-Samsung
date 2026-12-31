/* Una sola interfaz de reproducción: AVPlay en Samsung, <video> en el navegador.
   Eventos: onState('loading'|'playing'|'paused'|'ended'), onError(texto), onTime(actualMs, totalMs), onNotice(texto).
   setRect permite dibujar el video en una ventana (vista previa) o a pantalla completa. */
(function () {
  'use strict';
  var handlers = {};
  var root = document.documentElement;
  var rect = { x: 0, y: 0, w: 1920, h: 1080 }; // coordenadas 1920x1080, como exige AVPlay

  var known = { url: '', info: null }; // datos medidos de la película abierta (ver tsprobe.js)
  var openId = 0;

  function emit(name, a, b) { if (handlers[name]) { handlers[name](a, b); } }

  function measuredDuration() { return known.info ? known.info.durationMs : 0; }

  function isTsMovie(opts) { return !!opts && !!opts.movie && opts.mime === 'video/mp2t'; }

  function measure(url, opts) {
    if (known.url !== url) { known = { url: url, info: null }; }
    if (isTsMovie(opts)) { withInfo(function () {}); }
  }

  // Entrega los datos medidos; si la primera lectura falló, lo intenta otra vez.
  function withInfo(cb) {
    var film = known;
    if (film.info) { cb(null, film.info); return; }
    if (film.waiting) { film.waiting.push(cb); return; }
    film.waiting = [cb];
    window.TsProbe.probe(film.url, function (err, info) {
      var waiting = film.waiting;
      film.waiting = null;
      if (err) { console.warn('[player] duración desconocida: ' + err.message); } else { film.info = info; }
      waiting.forEach(function (fn) { fn(err, info); });
    });
  }

  // Base del proxy de desarrollo/LAN para reencaminar streams que necesitan
  // headers custom (Content-Auth, Content-License, User-Agent 'okhttp'…). El
  // CDN responde PLAYER_ERROR_CONNECTION_FAILED al TV cuando AVPlay va directo
  // (SSL de CacheFly no coincide con el host apuntado, y AVPlay no puede
  // sobrescribir el User-Agent de forma confiable).
  function proxyBase() {
    try {
      if (window.tizen || (window.webapis && window.webapis.avplay)) { return null; }
      var custom = localStorage.getItem('faro.magis.proxy');
      if (custom && /^https?:\/\//.test(custom)) { return custom.replace(/\/+$/, ''); }
      return location.protocol === 'file:' ? 'http://localhost:8123' : '';
    } catch (e) { return null; }
  }

  // Pide un token al proxy y devuelve la URL /stream/<token> para que el
  // reproductor hable con el proxy en vez del CDN. El proxy inyecta los
  // headers del CDN. Si no hay headers que inyectar, se usa la URL original.
  function proxiedUrl(url, headers, cb, always) {
    var base = proxyBase();
    if (base === null || (!always && (!headers || !Object.keys(headers).length))) return cb(null, url);
    try {
      var x = new XMLHttpRequest();
      x.open('POST', base + '/stream-token', true);
      x.setRequestHeader('Content-Type', 'application/json');
      x.timeout = 8000;
      x.onload = function () {
        try {
          var r = JSON.parse(x.responseText);
          cb(null, base + r.playUrl);
        } catch (e) { cb(e); }
      };
      x.onerror = function () { cb(new Error('stream-token falló')); };
      x.ontimeout = function () { cb(new Error('stream-token timeout')); };
      x.send(JSON.stringify({ url: url, headers: headers || {} }));
    } catch (e) { cb(e); }
  }

  function avplayBackend(av) {
    var session = 0; // descarta callbacks de un stream ya cerrado
    function state() { try { return av.getState(); } catch (e) { return 'NONE'; } }
    function canSeek() { var s = state(); return s === 'PLAYING' || s === 'PAUSED'; }
    function duration() { try { return av.getDuration() || measuredDuration(); } catch (e) { return measuredDuration(); } }
    function position() { try { return av.getCurrentTime() || 0; } catch (e) { return 0; } }
    var wantPlay = false; // lo que pidió la persona; el televisor puede quedar en pausa tras un salto
    var seeking = false;
    var nextSeek = null;
    var seekTimer = null;
    var lastUrl = '';
    var lastOpts = null;
    var audioIndex = 0;
    function audioInfo() {
      try { return av.getTotalTrackInfo().filter(function (t) { return t.type === 'AUDIO'; }); } catch (e) { return []; }
    }
    function settle() {
      if (seeking) { return; }
      if (wantPlay && state() === 'PAUSED') { try { av.play(); } catch (e) { /* se reintenta */ } }
      emit('onState', state() === 'PAUSED' ? 'paused' : 'playing');
    }
    function seekTo(ms) {
      if (!canSeek()) { return; }
      if (seeking) { nextSeek = ms; return; } // AVPlay no admite dos saltos a la vez
      var mine = session;
      var finished = false;
      function done() {
        if (finished || mine !== session) { return; }
        finished = true;
        seeking = false;
        clearTimeout(seekTimer);
        if (nextSeek !== null) { var next = nextSeek; nextSeek = null; seekTo(next); return; }
        settle();
        seekTimer = setTimeout(function () { if (wantPlay && state() === 'PAUSED') { settle(); } }, 1500);
      }
      // Tras un salto fallido AVPlay queda inservible: hay que volver a abrir el video.
      function failed(e) {
        if (finished || mine !== session) { return; }
        var url = lastUrl;
        close();
        start(url, lastOpts);
        emit('onNotice', 'El televisor no puede saltar en este video (' + ((e && e.name) || e) + ')');
      }
      seeking = true;
      emit('onState', 'loading');
      seekTimer = setTimeout(done, 20000);
      try { av.seekTo(ms, done, failed); } catch (e) { failed(e); }
    }
    function close() {
      session += 1;
      seeking = false;
      nextSeek = null;
      clearTimeout(seekTimer);
      try { if (canSeek()) { av.stop(); } } catch (e) { /* ya detenido */ }
      try { av.close(); } catch (e) { /* ya cerrado */ }
    }
    // finalUrl ya pasó por el proxy, si hay uno configurado.
    function start(finalUrl, opts) {
      var mine = session;
      function live(fn) { return function (value) { if (mine === session) { fn(value); } }; }
      function fail(error) { emit('onError', (error && (error.name || error.message)) || String(error)); }
      var headers = (opts && opts.headers) || null;
      lastUrl = finalUrl;
      lastOpts = opts;
      try {
        av.open(finalUrl);
        if (headers && proxyBase() === null) {
          var others = '';
          for (var k in headers) {
            try {
              if (/^user-agent$/i.test(k)) {
                av.setStreamingProperty('USER_AGENT', headers[k]);
              } else {
                others += (others ? '\r\n' : '') + k + ': ' + headers[k];
              }
            } catch (e) { /* esa property no soportada */ }
          }
          if (others) {
            try { av.setStreamingProperty('CUSTOM_MESSAGE', others); } catch (e) {}
            try { av.setStreamingProperty('COOKIE', others); } catch (e) {}
          }
        }
        av.setListener({
          onbufferingstart: live(function () { emit('onState', 'loading'); }),
          onbufferingcomplete: live(settle),
          oncurrentplaytime: live(function (ms) { emit('onTime', ms, duration()); }),
          onstreamcompleted: live(function () { emit('onState', 'ended'); }),
          onerror: live(fail)
        });
        av.setDisplayRect(rect.x, rect.y, rect.w, rect.h);
        av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
        av.prepareAsync(live(function () { wantPlay = true; av.play(); emit('onState', 'playing'); }), live(fail));
      } catch (e) { fail(e); }
    }
    return {
      name: 'avplay',
      open: function (url, opts) {
        close();
        var mine = session;
        audioIndex = 0;
        proxiedUrl(url, (opts && opts.headers) || null, function (pErr, finalUrl) {
          if (mine !== session) { return; }
          if (pErr) { emit('onError', pErr.message); return; }
          measure(finalUrl, opts);
          start(finalUrl, opts);
        });
      },
      restart: function () { close(); start(lastUrl, lastOpts); },
      audioIndex: function () { return audioIndex; },
      toggle: function () {
        wantPlay = state() !== 'PLAYING';
        if (!wantPlay) { av.pause(); emit('onState', 'paused'); }
        else if (state() === 'PAUSED') { av.play(); emit('onState', 'playing'); }
      },
      isPlaying: function () { return state() === 'PLAYING'; },
      seek: function (deltaMs) {
        if (!canSeek()) { return; }
        var total = duration();
        if (!total) { return; } // en vivo
        seekTo(Math.max(0, Math.min(total - 1000, position() + deltaMs)));
      },
      seekTo: seekTo,
      position: position,
      duration: duration,
      // Las pistas se identifican por su orden, igual en los dos reproductores.
      audioTracks: function () {
        return audioInfo().map(function (t, i) {
          var extra = {};
          try { extra = JSON.parse(t.extra_info) || {}; } catch (e) { /* pista sin datos */ }
          return { id: i, lang: String(extra.language || '').trim() };
        });
      },
      setAudio: function (id) {
        var track = audioInfo()[id];
        try { av.setSelectTrack('AUDIO', track.index); audioIndex = id; return true; } catch (e) { return false; }
      },
      close: close,
      applyRect: function () { try { av.setDisplayRect(rect.x, rect.y, rect.w, rect.h); } catch (e) { /* sin stream abierto */ } },
      suspend: function () { try { av.suspend(); } catch (e) { /* nada abierto */ } },
      restore: function () { try { av.restore(); } catch (e) { emit('onError', 'No se pudo reanudar'); } }
    };
  }

  function html5Backend(video) {
    var resume = false;
    function active(fn) { return function () { if (video.getAttribute('src')) { fn(); } }; }
    video.addEventListener('waiting', active(function () { emit('onState', 'loading'); }));
    video.addEventListener('playing', active(function () { onFail = null; clearTimeout(failTimer); emit('onState', 'playing'); }));
    video.addEventListener('pause', active(function () { if (!video.ended) { emit('onState', 'paused'); } }));
    video.addEventListener('ended', active(function () { emit('onState', 'ended'); }));
    video.addEventListener('error', active(function () { failed('formato no compatible o stream caído'); }));
    video.addEventListener('timeupdate', active(function () {
      emit('onTime', position(), duration());
    }));
    function play() {
      var promise = video.play();
      if (promise && promise.catch) { promise.catch(function () { /* el evento error informa */ }); }
    }
    var mpegtsPlayer = null;
    var baseMs = 0; // instante de la película donde empieza el tramo cargado
    var seekId = 0;
    function position() { return baseMs + video.currentTime * 1000; }
    function duration() { return isFinite(video.duration) && !mpegtsPlayer ? video.duration * 1000 : measuredDuration(); }
    function destroyMpegts() {
      if (mpegtsPlayer) {
        try { mpegtsPlayer.destroy(); } catch (e) {}
        mpegtsPlayer = null;
      }
    }
    var audioIndex = 0;
    var onFail = null; // el televisor lo usa para volver a AVPlay si este reproductor no puede
    var failTimer = null;
    var cuts = 0;      // cortes seguidos sin avanzar
    var lastCut = -1;
    function failed(message) {
      if (onFail) { var fn = onFail; onFail = null; clearTimeout(failTimer); fn(message); return; }
      var at = position();
      cuts = Math.abs(at - lastCut) < 5000 ? cuts + 1 : 1;
      lastCut = at;
      // Un corte de conexión no termina la película: se retoma donde iba.
      if (mpegtsPlayer && known.info && cuts <= 3) { reopenAt(at); return; }
      emit('onError', message);
    }
    // Abre la película desde un punto { byte, ms } con la pista de audio elegida.
    function openTs(at) {
      var info = known.info;
      var hide = info ? info.audio.filter(function (t, i) { return i !== audioIndex; }).map(function (t) { return t.pid; }) : [];
      destroyMpegts();
      baseMs = at.ms;
      mpegtsPlayer = window.mpegts.createPlayer({ type: 'mpegts', url: known.url, isLive: false }, {
        customLoader: window.TsLoader.create({ offset: at.byte, size: info ? info.size : 0, pmtPid: info ? info.pmtPid : -1, hide: hide }),
        lazyLoadMaxDuration: 90,
        autoCleanupSourceBuffer: true,
        autoCleanupMaxBackwardDuration: 60,
        autoCleanupMinBackwardDuration: 30
      });
      mpegtsPlayer.on(window.mpegts.Events.ERROR, function (type, detail) { failed(type + ' ' + (detail || '')); });
      mpegtsPlayer.attachMediaElement(video);
      mpegtsPlayer.load();
      play();
    }
    function openUrl(url, mime) {
      destroyMpegts();
      baseMs = 0;
      audioIndex = 0;
      var isTs = mime === 'video/mp2t' || /\.ts(\?|$)/i.test(url);
      if (isTs && window.mpegts && window.mpegts.isSupported()) { openTs({ byte: 0, ms: 0 }); } else { video.src = url; play(); }
    }
    function isBuffered(seconds) {
      for (var i = 0; i < video.buffered.length; i++) {
        if (seconds >= video.buffered.start(i) && seconds < video.buffered.end(i) - 1) { return true; }
      }
      return false;
    }
    function seekTo(ms) {
      seekId += 1;
      var inside = (ms - baseMs) / 1000;
      if (!mpegtsPlayer || isBuffered(inside)) { video.currentTime = Math.max(0, inside); return; }
      reopenAt(ms);
    }
    function reopenAt(ms) {
      var mine = ++seekId;
      emit('onState', 'loading');
      locate(ms, function (err, at) {
        if (mine !== seekId) { return; }
        if (err) { emit('onNotice', 'No se pudo saltar: ' + err.message); return; }
        openTs(at);
      });
    }
    return {
      name: 'html5',
      open: function (url, opts) {
        var mime = (opts && opts.mime) || '';
        var mine = openId;
        seekId += 1;
        proxiedUrl(url, (opts && opts.headers) || null, function (err, finalUrl) {
          if (mine !== openId) { return; }
          if (err || !finalUrl) { emit('onError', 'no se pudo preparar el stream'); return; }
          measure(finalUrl, opts);
          openUrl(finalUrl, mime);
        });
      },
      toggle: function () { if (video.paused) { play(); } else { video.pause(); } },
      isPlaying: function () { return !video.paused; },
      seek: function (deltaMs) {
        var total = duration();
        if (total) { seekTo(Math.max(0, Math.min(total - 1000, position() + deltaMs))); }
      },
      seekTo: seekTo,
      position: position,
      duration: duration,
      audioTracks: function () {
        return mpegtsPlayer && known.info ? known.info.audio.map(function (t, i) { return { id: i, lang: t.lang }; }) : [];
      },
      setAudio: function (id) {
        if (!mpegtsPlayer) { return false; }
        audioIndex = id;
        reopenAt(position());
        return true;
      },
      openAt: function (at, audio, fail) {
        seekId += 1;
        audioIndex = audio;
        onFail = fail;
        clearTimeout(failTimer);
        failTimer = setTimeout(function () { if (onFail) { failed('tardó demasiado'); } }, 60000);
        openTs(at);
      },
      close: function () { seekId += 1; onFail = null; clearTimeout(failTimer); destroyMpegts(); video.pause(); video.removeAttribute('src'); video.load(); },
      applyRect: function () {
        video.style.left = rect.x + 'px';
        video.style.top = rect.y + 'px';
        video.style.width = rect.w + 'px';
        video.style.height = rect.h + 'px';
      },
      suspend: function () { resume = !video.paused; video.pause(); },
      restore: function () { if (resume) { play(); } }
    };
  }

  function locate(ms, cb) {
    withInfo(function (err, info) {
      if (err || !info.size) { cb(err || new Error('tamaño desconocido')); return; }
      window.TsProbe.locate(known.url, info, ms, cb);
    });
  }

  // TV en vivo: HLS por MSE con cabeceras re-firmadas (nunca AVPlay, que no re-firma).
  function liveBackend(video) {
    var hls = null;
    var waitTimer = null;    // retrasa el aviso "Cargando" para que micro-pausas no lo muestren
    var playing = false;
    function play() { var p = video.play(); if (p && p.catch) { p.catch(function () {}); } }
    function destroy() {
      clearTimeout(waitTimer); waitTimer = null; playing = false;
      if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    }
    function goPlaying() { clearTimeout(waitTimer); waitTimer = null; playing = true; emit('onState', 'playing'); }
    // Solo se muestra "Cargando" si el corte dura más de 1,2 s.
    function maybeLoading() {
      if (waitTimer) { return; }
      waitTimer = setTimeout(function () { waitTimer = null; if (video.readyState < 3) { emit('onState', 'loading'); } }, 1200);
    }
    // Los dos reproductores comparten el mismo <video>; estos avisos solo valen
    // cuando el de vivo (hls) está activo, para no pisar al de películas.
    video.addEventListener('playing', function () { if (hls) { goPlaying(); } });
    video.addEventListener('canplay', function () { if (hls && !video.paused) { goPlaying(); } });
    video.addEventListener('waiting', function () { if (!hls) { return; } if (playing) { maybeLoading(); } else { emit('onState', 'loading'); } });
    return {
      name: 'html5',
      open: function (url, opts) {
        destroy();
        var stream = opts.stream;
        if (!window.Hls || !window.Hls.isSupported()) { emit('onError', 'Este televisor no puede reproducir TV en vivo'); return; }
        emit('onState', 'loading');
        hls = new window.Hls({
          loader: window.HlsAuth.makeLoader(stream),
          lowLatencyMode: false,
          liveDurationInfinity: true,
          // Arranca bien atrás del borde en vivo (casi toda la ventana) para
          // poder bajar rápido un colchón grande antes de empezar.
          liveSyncDurationCount: 6,
          // No perseguir el vivo: preferimos atrasarnos a cortar la imagen.
          liveMaxLatencyDurationCount: 60,
          maxBufferLength: 60,
          maxMaxBufferLength: 120,
          backBufferLength: 10,
          maxBufferHole: 1,
          nudgeMaxRetry: 20,
          manifestLoadingTimeOut: 20000,
          manifestLoadingMaxRetry: 6,
          fragLoadingTimeOut: 60000,
          fragLoadingMaxRetry: 8,
          enableWorker: false
        });
        hls.on(window.Hls.Events.ERROR, function (e, data) {
          if (!data.fatal) { return; }
          if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) { maybeLoading(); try { hls.startLoad(); return; } catch (x) {} }
          if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) { try { hls.recoverMediaError(); return; } catch (x) {} }
          emit('onError', 'TV en vivo: ' + (data.details || data.type));
        });
        // No reproducir de una: se junta un colchón de ~PREBUFFER s para que los
        // bajones no corten. Si la conexión es lenta, arranca igual a los PREBUFFER_MAX.
        var PREBUFFER = 12, PREBUFFER_MAX_MS = 25000;
        var started = false, startedAt = Date.now();
        function buffered() {
          for (var i = video.buffered.length - 1; i >= 0; i--) {
            if (video.buffered.start(i) <= (video.currentTime || 0) + 0.5) { return video.buffered.end(i) - (video.currentTime || 0); }
          }
          return 0;
        }
        function maybeStart() {
          if (started || !hls) { return; }
          if (buffered() >= PREBUFFER || Date.now() - startedAt > PREBUFFER_MAX_MS) { started = true; play(); }
        }
        hls.on(window.Hls.Events.FRAG_BUFFERED, maybeStart);
        setTimeout(maybeStart, PREBUFFER_MAX_MS + 500);
        hls.on(window.Hls.Events.MANIFEST_PARSED, function () { hls.startLoad(); });
        hls.loadSource(url);
        hls.attachMedia(video);
      },
      toggle: function () { if (video.paused) { play(); } else { video.pause(); } },
      isPlaying: function () { return !video.paused; },
      seek: function () {}, seekTo: function () {}, // en vivo no se salta
      position: function () { return 0; }, duration: function () { return 0; },
      audioTracks: function () { return []; }, setAudio: function () { return false; },
      close: function () { destroy(); video.pause(); video.removeAttribute('src'); video.load(); },
      applyRect: function () { video.style.left = rect.x + 'px'; video.style.top = rect.y + 'px'; video.style.width = rect.w + 'px'; video.style.height = rect.h + 'px'; },
      suspend: function () { video.pause(); },
      restore: function () { play(); }
    };
  }

  var web = html5Backend(document.getElementById('html5player'));
  var live = liveBackend(document.getElementById('html5player'));
  var tv = window.webapis && window.webapis.avplay ? avplayBackend(window.webapis.avplay) : null;
  var current = tv || web;
  var tsMovie = false;
  var webFails = false; // este televisor no pudo con el segundo reproductor
  var handoverId = 0;

  function use(backend) {
    root.classList.remove(current.name);
    current = backend;
    root.classList.add('playing', backend.name);
    backend.applyRect();
  }

  // AVPlay no sabe saltar dentro de un TS (PLAYER_ERROR_SEEK_FAILED) y queda inservible al intentarlo.
  // Para saltar, la película sigue en el <video> del televisor, abierta desde el punto pedido.
  function handOver(ms) {
    var mine = ++handoverId;
    var film = openId;
    function stale() { return mine !== handoverId || film !== openId; }
    if (webFails || !window.mpegts || !window.mpegts.isSupported()) {
      emit('onNotice', 'Este televisor no puede saltar en esta película');
      return;
    }
    emit('onState', 'loading');
    locate(ms, function (err, at) {
      if (stale()) { return; }
      if (err) { emit('onNotice', 'No se pudo saltar: ' + err.message); return; }
      var audio = tv.audioIndex();
      function back(message) {
        if (film !== openId || current !== web) { return; }
        console.warn('[player] el segundo reproductor falló: ' + message);
        webFails = true;
        web.close();
        use(tv);
        tv.restart();
        emit('onNotice', 'Este televisor no pudo saltar (' + message + '). La película vuelve a empezar.');
      }
      tv.close();
      use(web);
      web.openAt(at, audio, back);
    });
  }

  window.Player = {
    on: function (map) { handlers = map; },
    setRect: function (x, y, w, h) { rect = { x: x, y: y, w: w, h: h }; current.applyRect(); },
    open: function (url, opts) {
      openId += 1;
      tsMovie = isTsMovie(opts);
      var backend = (opts && opts.live) ? live : (tv || web);
      if (current !== backend) { current.close(); }
      use(backend);
      emit('onState', 'loading');
      current.open(url, opts);
    },
    close: function () { openId += 1; current.close(); root.classList.remove('playing', current.name); },
    toggle: function () { current.toggle(); },
    isPlaying: function () { return current.isPlaying(); },
    seek: function (deltaMs) { current.seek(deltaMs); },
    seekTo: function (ms) { if (tsMovie && current === tv) { handOver(ms); } else { current.seekTo(ms); } },
    position: function () { return current.position(); },
    duration: function () { return current.duration(); },
    audioTracks: function () { return current.audioTracks(); },
    setAudio: function (id) { return current.setAudio(id); },
    assetUrl: function (url, cb) { proxiedUrl(url, null, cb, true); },
    suspend: function () { current.suspend(); },
    restore: function () { current.restore(); }
  };
}());

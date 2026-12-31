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

  function measure(url, opts) {
    var mine = openId;
    known = { url: url, info: null };
    if (!opts || !opts.movie || opts.mime !== 'video/mp2t') { return; }
    window.TsProbe.probe(url, function (err, info) {
      if (mine !== openId) { return; }
      if (err) { console.warn('[player] duración desconocida: ' + err.message); return; }
      known.info = info;
    });
  }

  // Base del proxy de desarrollo/LAN para reencaminar streams que necesitan
  // headers custom (Content-Auth, Content-License, User-Agent 'okhttp'…). El
  // CDN responde PLAYER_ERROR_CONNECTION_FAILED al TV cuando AVPlay va directo
  // (SSL de CacheFly no coincide con el host apuntado, y AVPlay no puede
  // sobrescribir el User-Agent de forma confiable).
  function proxyBase() {
    try {
      var h = (location && location.hostname) || '';
      if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return '';
      var custom = localStorage.getItem('faro.magis.proxy');
      if (custom && /^https?:\/\//.test(custom)) return custom.replace(/\/+$/, '');
    } catch (e) {}
    return null;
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
    function seekTo(ms) {
      if (!canSeek()) { return; }
      var delta = ms - position();
      function done() { emit('onState', state() === 'PAUSED' ? 'paused' : 'playing'); }
      function failed(e) { done(); emit('onNotice', 'El televisor no pudo saltar en esta película (' + ((e && e.name) || e) + ')'); }
      function jump() {
        try {
          if (delta > 0) { av.jumpForward(delta, done, failed); } else { av.jumpBackward(-delta, done, failed); }
        } catch (e) { failed(e); }
      }
      emit('onState', 'loading');
      try { av.seekTo(ms, done, jump); } catch (e) { jump(); }
    }
    function close() {
      session += 1;
      try { if (canSeek()) { av.stop(); } } catch (e) { /* ya detenido */ }
      try { av.close(); } catch (e) { /* ya cerrado */ }
    }
    return {
      name: 'avplay',
      open: function (url, opts) {
        close();
        var mine = session;
        function live(fn) { return function (value) { if (mine === session) { fn(value); } }; }
        function fail(error) { emit('onError', (error && (error.name || error.message)) || String(error)); }
        var headers = (opts && opts.headers) || null;
        proxiedUrl(url, headers, function (pErr, finalUrl) {
          if (mine !== session) { return; }
          if (pErr) return fail(pErr);
          measure(finalUrl, opts);
          try {
            av.open(finalUrl);
            // Si NO se pudo reencaminar por el proxy, pasar los headers con
            // las properties correctas: USER_AGENT es propia, el resto como
            // SET_MODE_4K/ADAPTIVE_INFO no aplican — Content-Auth/License van
            // por CUSTOM_MESSAGE (alias de HTTP header en Tizen 5+), con
            // COOKIE como fallback para firmwares antiguos.
            if (finalUrl === url && headers) {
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
              onbufferingcomplete: live(function () { emit('onState', state() === 'PAUSED' ? 'paused' : 'playing'); }),
              oncurrentplaytime: live(function (ms) { emit('onTime', ms, duration()); }),
              onstreamcompleted: live(function () { emit('onState', 'ended'); }),
              onerror: live(fail)
            });
            av.setDisplayRect(rect.x, rect.y, rect.w, rect.h);
            av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
            av.prepareAsync(live(function () { av.play(); emit('onState', 'playing'); }), live(fail));
          } catch (e) { fail(e); }
        });
      },
      toggle: function () {
        if (state() === 'PLAYING') { av.pause(); emit('onState', 'paused'); }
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
      audioTracks: function () {
        try {
          return av.getTotalTrackInfo().filter(function (t) { return t.type === 'AUDIO'; }).map(function (t) {
            var extra = {};
            try { extra = JSON.parse(t.extra_info) || {}; } catch (e) { /* pista sin datos */ }
            return { id: t.index, lang: String(extra.language || '').trim() };
          });
        } catch (e) { return []; }
      },
      setAudio: function (id) {
        try { av.setSelectTrack('AUDIO', id); return true; } catch (e) { return false; }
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
    video.addEventListener('playing', active(function () { emit('onState', 'playing'); }));
    video.addEventListener('pause', active(function () { if (!video.ended) { emit('onState', 'paused'); } }));
    video.addEventListener('ended', active(function () { emit('onState', 'ended'); }));
    video.addEventListener('error', active(function () { emit('onError', 'formato no compatible o stream caído'); }));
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
    function openTs(url) {
      destroyMpegts();
      mpegtsPlayer = window.mpegts.createPlayer({ type: 'mpegts', url: url, isLive: false });
      mpegtsPlayer.on(window.mpegts.Events.ERROR, function (type, detail) {
        emit('onError', 'mpegts: ' + type + ' ' + (detail || ''));
      });
      mpegtsPlayer.attachMediaElement(video);
      mpegtsPlayer.load();
      play();
    }
    function openUrl(url, mime) {
      destroyMpegts();
      baseMs = 0;
      var isTs = mime === 'video/mp2t' || /\.ts(\?|$)/i.test(url);
      if (isTs && window.mpegts && window.mpegts.isSupported()) { openTs(url); } else { video.src = url; play(); }
    }
    function isBuffered(seconds) {
      for (var i = 0; i < video.buffered.length; i++) {
        if (seconds >= video.buffered.start(i) && seconds < video.buffered.end(i) - 1) { return true; }
      }
      return false;
    }
    function seekTo(ms) {
      var mine = ++seekId;
      var inside = (ms - baseMs) / 1000;
      if (!mpegtsPlayer || isBuffered(inside)) { video.currentTime = Math.max(0, inside); return; }
      if (!known.info || !known.info.size) { emit('onNotice', 'Todavía no se puede saltar en esta película'); return; }
      emit('onState', 'loading');
      // Un TS no tiene índice: se reabre desde el byte que corresponde al instante pedido.
      window.TsProbe.locate(known.url, known.info, ms, function (err, at) {
        if (mine !== seekId) { return; }
        if (err) { emit('onNotice', 'No se pudo saltar: ' + err.message); return; }
        baseMs = at.ms;
        openTs(known.url + '?from=' + at.byte);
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
      audioTracks: function () { return []; }, // el navegador no permite elegir pista de audio
      setAudio: function () { return false; },
      close: function () { seekId += 1; destroyMpegts(); video.pause(); video.removeAttribute('src'); video.load(); },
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

  var hasAvplay = window.webapis && window.webapis.avplay;
  var backend = hasAvplay ? avplayBackend(window.webapis.avplay) : html5Backend(document.getElementById('html5player'));

  window.Player = {
    backend: backend.name,
    on: function (map) { handlers = map; },
    setRect: function (x, y, w, h) { rect = { x: x, y: y, w: w, h: h }; backend.applyRect(); },
    open: function (url, opts) { openId += 1; root.classList.add('playing', backend.name); emit('onState', 'loading'); backend.applyRect(); backend.open(url, opts); },
    close: function () { openId += 1; backend.close(); root.classList.remove('playing', backend.name); },
    toggle: backend.toggle,
    isPlaying: backend.isPlaying,
    seek: backend.seek,
    seekTo: backend.seekTo,
    position: backend.position,
    duration: backend.duration,
    audioTracks: backend.audioTracks,
    setAudio: backend.setAudio,
    assetUrl: function (url, cb) { proxiedUrl(url, null, cb, true); },
    suspend: backend.suspend,
    restore: backend.restore
  };
}());

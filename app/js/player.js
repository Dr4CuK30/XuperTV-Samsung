/* Una sola interfaz de reproducción: AVPlay en Samsung, <video> en el navegador.
   Eventos: onState('loading'|'playing'|'paused'|'ended'), onError(texto), onTime(actualMs, totalMs).
   setRect permite dibujar el video en una ventana (vista previa) o a pantalla completa. */
(function () {
  'use strict';
  var handlers = {};
  var root = document.documentElement;
  var rect = { x: 0, y: 0, w: 1920, h: 1080 }; // coordenadas 1920x1080, como exige AVPlay

  function emit(name, a, b) { if (handlers[name]) { handlers[name](a, b); } }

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
  function proxiedUrl(url, headers, cb) {
    var base = proxyBase();
    if (base === null || !headers || !Object.keys(headers).length) return cb(null, url);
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
      x.send(JSON.stringify({ url: url, headers: headers }));
    } catch (e) { cb(e); }
  }

  function avplayBackend(av) {
    var session = 0; // descarta callbacks de un stream ya cerrado
    function state() { try { return av.getState(); } catch (e) { return 'NONE'; } }
    function canSeek() { var s = state(); return s === 'PLAYING' || s === 'PAUSED'; }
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
          if (pErr) return fail(pErr);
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
              oncurrentplaytime: live(function (ms) { emit('onTime', ms, av.getDuration()); }),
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
        var total = av.getDuration();
        if (!total) { return; } // en vivo
        var target = Math.max(0, Math.min(total - 1000, av.getCurrentTime() + deltaMs));
        try { av.seekTo(target); } catch (e) { /* el stream no admite saltos */ }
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
      emit('onTime', video.currentTime * 1000, isFinite(video.duration) ? video.duration * 1000 : 0);
    }));
    function play() {
      var promise = video.play();
      if (promise && promise.catch) { promise.catch(function () { /* el evento error informa */ }); }
    }
    var mpegtsPlayer = null;
    function destroyMpegts() {
      if (mpegtsPlayer) {
        try { mpegtsPlayer.destroy(); } catch (e) {}
        mpegtsPlayer = null;
      }
    }
    function openUrl(url, mime) {
      destroyMpegts();
      var isTs = mime === 'video/mp2t' || /\.ts(\?|$)/i.test(url);
      if (isTs && window.mpegts && window.mpegts.isSupported()) {
        mpegtsPlayer = window.mpegts.createPlayer({ type: 'mpegts', url: url, isLive: false });
        mpegtsPlayer.on(window.mpegts.Events.ERROR, function (type, detail) {
          emit('onError', 'mpegts: ' + type + ' ' + (detail || ''));
        });
        mpegtsPlayer.attachMediaElement(video);
        mpegtsPlayer.load();
        mpegtsPlayer.play();
      } else {
        video.src = url;
        play();
      }
    }
    return {
      name: 'html5',
      open: function (url, opts) {
        var mime = (opts && opts.mime) || '';
        proxiedUrl(url, (opts && opts.headers) || null, function (err, finalUrl) {
          if (err || !finalUrl) { emit('onError', 'no se pudo preparar el stream'); return; }
          openUrl(finalUrl, mime);
        });
      },
      toggle: function () { if (video.paused) { play(); } else { video.pause(); } },
      isPlaying: function () { return !video.paused; },
      seek: function (deltaMs) {
        if (isFinite(video.duration)) {
          video.currentTime = Math.max(0, Math.min(video.duration - 1, video.currentTime + deltaMs / 1000));
        }
      },
      close: function () { destroyMpegts(); video.pause(); video.removeAttribute('src'); video.load(); },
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
    open: function (url, opts) { root.classList.add('playing', backend.name); emit('onState', 'loading'); backend.applyRect(); backend.open(url, opts); },
    close: function () { backend.close(); root.classList.remove('playing', backend.name); },
    toggle: backend.toggle,
    isPlaying: backend.isPlaying,
    seek: backend.seek,
    suspend: backend.suspend,
    restore: backend.restore
  };
}());

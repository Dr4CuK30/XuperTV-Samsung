/* Una sola interfaz de reproducción: AVPlay en Samsung, <video> en el navegador.
   Eventos: onState('loading'|'playing'|'paused'|'ended'), onError(texto), onTime(actualMs, totalMs).
   setRect permite dibujar el video en una ventana (vista previa) o a pantalla completa. */
(function () {
  'use strict';
  var handlers = {};
  var root = document.documentElement;
  var rect = { x: 0, y: 0, w: 1920, h: 1080 }; // coordenadas 1920x1080, como exige AVPlay

  function emit(name, a, b) { if (handlers[name]) { handlers[name](a, b); } }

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
        try {
          av.open(url);
          // Headers custom del CDN (Content-Auth, Content-License, User-Agent, etc.)
          // AVPlay los acepta vía COOKIE/HEADER property.
          if (opts && opts.headers) {
            try {
              var header = '';
              for (var k in opts.headers) header += (header ? '\r\n' : '') + k + ': ' + opts.headers[k];
              if (header) av.setStreamingProperty('COOKIE', header);
            } catch (e) { /* no soportado en este modelo */ }
          }
          av.setListener({
            onbufferingstart: live(function () { emit('onState', 'loading'); }),
            onbufferingcomplete: live(function () { emit('onState', state() === 'PAUSED' ? 'paused' : 'playing'); }),
            oncurrentplaytime: live(function (ms) { emit('onTime', ms, av.getDuration()); }),
            onstreamcompleted: live(function () { emit('onState', 'ended'); }),
            onerror: live(fail)
          });
          // Siempre en coordenadas 1920x1080, sea cual sea la resolución de la app.
          av.setDisplayRect(rect.x, rect.y, rect.w, rect.h);
          av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
          av.prepareAsync(live(function () { av.play(); emit('onState', 'playing'); }), live(fail));
        } catch (e) { fail(e); }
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
    // En browser, si hay dev-proxy, pedimos al servidor un token y reproducimos
    // la URL /stream/<token> para que el proxy inyecte los headers del CDN.
    function openViaProxy(originalUrl, headers, cb) {
      try {
        var x = new XMLHttpRequest();
        x.open('POST', '/stream-token', true);
        x.setRequestHeader('Content-Type', 'application/json');
        x.onload = function () {
          try { var r = JSON.parse(x.responseText); cb(null, r.playUrl); } catch (e) { cb(e); }
        };
        x.onerror = function () { cb(new Error('stream-token falló')); };
        x.send(JSON.stringify({ url: originalUrl, headers: headers || {} }));
      } catch (e) { cb(e); }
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
        if (opts && opts.headers && Object.keys(opts.headers).length) {
          openViaProxy(url, opts.headers, function (err, proxied) {
            if (err || !proxied) { emit('onError', 'no se pudo preparar el stream'); return; }
            openUrl(proxied, mime);
          });
        } else { openUrl(url, mime); }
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

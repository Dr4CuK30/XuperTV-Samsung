/* Lee una película MPEG-TS desde un byte cualquiera y deja pasar una sola pista de audio.
   Es el "customLoader" de mpegts.js: así se puede saltar sin depender del reproductor del televisor. */
(function (root) {
  'use strict';
  var PACKET = 188;
  var XHR_FIRST = PACKET * 2500;  // ~0,5 MB, para arrancar pronto
  var XHR_CHUNK = PACKET * 11000; // ~2 MB
  var HIDDEN = 0x05; // tipo "sección privada": mpegts.js la ignora

  // Marca como ignoradas, en la tabla del programa (PMT), las pistas de los PID indicados.
  function hideStreams(bytes, pmtPid, hide) {
    for (var p = 0; p + PACKET <= bytes.length; p += PACKET) {
      if (bytes[p] !== 0x47 || !(bytes[p + 1] & 0x40) || (((bytes[p + 1] & 31) << 8) | bytes[p + 2]) !== pmtPid) { continue; }
      var t = p + 4 + (bytes[p + 3] & 0x20 ? bytes[p + 4] + 1 : 0);
      t += bytes[t] + 1;
      var end = Math.min(t + 3 + (((bytes[t + 1] & 15) << 8) | bytes[t + 2]) - 4, p + PACKET);
      var k = t + 12 + (((bytes[t + 10] & 15) << 8) | bytes[t + 11]);
      while (k + 5 <= end) {
        if (hide.indexOf(((bytes[k + 1] & 31) << 8) | bytes[k + 2]) >= 0) { bytes[k] = HIDDEN; }
        k += 5 + (((bytes[k + 3] & 15) << 8) | bytes[k + 4]);
      }
    }
  }

  function join(a, b) {
    var out = new Uint8Array(a.length + b.length);
    out.set(a);
    out.set(b, a.length);
    return out;
  }

  // options: { offset, size, pmtPid, hide }
  function create(options) {
    var Base = window.mpegts.BaseLoader;
    var Status = window.mpegts.LoaderStatus;
    var Errors = window.mpegts.LoaderErrors;

    function Loader() {
      Base.call(this, 'faro-ts-loader');
      this._needStash = true;
    }
    Loader.prototype = Object.create(Base.prototype);
    Loader.prototype.constructor = Loader;

    Loader.prototype.open = function (source, range) {
      this._url = source.url;
      this._first = range.from;
      this._sent = 0;
      this._rest = new Uint8Array(0);
      this._stopped = false;
      this._status = Status.kConnecting;
      this._stream();
    };

    Loader.prototype._range = function (length) {
      var from = options.offset + this._first + this._sent + this._rest.length;
      return 'bytes=' + from + '-' + (length ? from + length - 1 : '');
    };

    // Entrega solo paquetes completos, para poder revisar la PMT.
    Loader.prototype._push = function (bytes) {
      this._status = Status.kBuffering;
      var all = this._rest.length ? join(this._rest, bytes) : bytes;
      var whole = all.length - all.length % PACKET;
      this._rest = all.slice(whole);
      if (!whole) { return; }
      var chunk = all.slice(0, whole);
      if (options.hide.length) { hideStreams(chunk, options.pmtPid, options.hide); }
      var start = this._first + this._sent;
      this._sent += whole;
      this._onDataArrival(chunk.buffer, start, this._sent);
    };

    Loader.prototype._finish = function () {
      this._status = Status.kComplete;
      if (this._onComplete) { this._onComplete(this._first, this._first + this._sent - 1); }
    };

    Loader.prototype._fail = function (type, code, message) {
      if (this._stopped) { return; }
      this._status = Status.kError;
      if (this._onError) { this._onError(type, { code: code, msg: message }); }
    };

    Loader.prototype._stream = function () {
      var self = this;
      if (!window.fetch || !window.AbortController || !window.ReadableStream) { this._chunks(0); return; }
      this._abort = new AbortController();
      fetch(this._url, { headers: { Range: this._range() }, signal: this._abort.signal }).then(function (res) {
        if (self._stopped) { return null; }
        if (!res.ok) { self._fail(Errors.HTTP_STATUS_CODE_INVALID, res.status, 'HTTP ' + res.status); return null; }
        var length = parseInt(res.headers.get('Content-Length'), 10) || (options.size ? options.size - options.offset - self._first : 0);
        if (length) { self._onContentLengthKnown(length); }
        var reader = res.body.getReader();
        return (function next() {
          return reader.read().then(function (part) {
            if (self._stopped) { return null; }
            if (part.done) { self._finish(); return null; }
            self._push(part.value);
            return next();
          });
        }());
      }).catch(function (e) {
        if (self._stopped) { return; }
        if (self._sent) { self._fail(Errors.EARLY_EOF, -1, e.message); return; }
        console.warn('[tsloader] fetch no disponible (' + e.message + '), se usa XHR');
        self._chunks(0);
      });
    };

    // Respaldo por trozos: XHR es lo que ya funciona en el televisor para el resto de la app.
    Loader.prototype._chunks = function (tries) {
      var self = this;
      var length = this._sent ? XHR_CHUNK : XHR_FIRST;
      var x = this._xhr = new XMLHttpRequest();
      x.open('GET', this._url, true);
      x.responseType = 'arraybuffer';
      x.timeout = 45000;
      x.setRequestHeader('Range', this._range(length));
      function retry() {
        if (self._stopped) { return; }
        if (tries < 3) { setTimeout(function () { if (!self._stopped) { self._chunks(tries + 1); } }, 1000); }
        else { self._fail(Errors.EXCEPTION, -1, 'sin respuesta'); }
      }
      x.onload = function () {
        if (self._stopped) { return; }
        if (x.status === 416) { self._finish(); return; } // ya no queda archivo
        if (x.status !== 206) { self._fail(Errors.HTTP_STATUS_CODE_INVALID, x.status, 'HTTP ' + x.status); return; }
        var bytes = new Uint8Array(x.response);
        self._push(bytes);
        if (self._stopped) { return; }
        if (bytes.length < length) { self._finish(); } else { self._chunks(0); }
      };
      x.onerror = x.ontimeout = retry;
      x.send();
    };

    Loader.prototype.abort = function () {
      this._stopped = true;
      this._status = Status.kComplete;
      if (this._abort) { this._abort.abort(); this._abort = null; }
      if (this._xhr) { this._xhr.onload = this._xhr.onerror = this._xhr.ontimeout = null; this._xhr.abort(); this._xhr = null; }
    };

    Loader.prototype.destroy = function () { this.abort(); Base.prototype.destroy.call(this); };

    return Loader;
  }

  var api = { create: create, hideStreams: hideStreams };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.TsLoader = api; }
}(typeof window !== 'undefined' ? window : this));

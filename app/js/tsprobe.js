/* Un archivo MPEG-TS no declara su duración: se calcula con las marcas de tiempo (PTS) del inicio y del final. */
(function (root) {
  'use strict';
  var PACKET = 188;
  var AUDIO = [0x03, 0x04, 0x0F, 0x11, 0x81]; // MPEG, AAC (ADTS y LATM) y AC-3
  var WRAP = Math.pow(2, 33);
  var NEAR_MS = 3000;
  var CHUNK = PACKET * 512; // ~96 KB: alcanza para varios cuadros y el CDN es lento

  function syncOffset(b) {
    for (var i = 0; i < PACKET && i + 2 * PACKET < b.length; i++) {
      if (b[i] === 0x47 && b[i + PACKET] === 0x47 && b[i + 2 * PACKET] === 0x47) { return i; }
    }
    return -1;
  }

  // PTS (90 kHz) de los paquetes de video, en orden de aparición.
  function videoPts(b) {
    var out = [];
    var start = syncOffset(b);
    if (start < 0) { return out; }
    for (var p = start; p + PACKET <= b.length; p += PACKET) {
      if (b[p] !== 0x47 || !(b[p + 1] & 0x40) || !(b[p + 3] & 0x10)) { continue; }
      var q = p + 4 + (b[p + 3] & 0x20 ? b[p + 4] + 1 : 0);
      if (q + 14 > p + PACKET || b[q] !== 0 || b[q + 1] !== 0 || b[q + 2] !== 1) { continue; }
      if ((b[q + 3] & 0xF0) !== 0xE0 || !(b[q + 7] & 0x80)) { continue; }
      out.push(((b[q + 9] >> 1) & 7) * 1073741824 + (b[q + 10] << 22) + ((b[q + 11] >> 1) << 15) + (b[q + 12] << 7) + (b[q + 13] >> 1));
    }
    return out;
  }

  // Pistas de audio declaradas en el archivo: { pmtPid, audio: [{ pid, lang }] }
  function program(b) {
    var out = { pmtPid: -1, audio: [] };
    var start = syncOffset(b);
    for (var p = start; start >= 0 && p + PACKET <= b.length; p += PACKET) {
      if (b[p] !== 0x47 || !(b[p + 1] & 0x40)) { continue; }
      var pid = ((b[p + 1] & 31) << 8) | b[p + 2];
      if (pid !== 0 && pid !== out.pmtPid) { continue; }
      var t = p + 4 + (b[p + 3] & 0x20 ? b[p + 4] + 1 : 0);
      t += b[t] + 1;
      if (pid === 0) { out.pmtPid = ((b[t + 10] & 31) << 8) | b[t + 11]; continue; }
      var end = Math.min(t + 3 + (((b[t + 1] & 15) << 8) | b[t + 2]) - 4, p + PACKET);
      var k = t + 12 + (((b[t + 10] & 15) << 8) | b[t + 11]);
      while (k + 5 <= end) {
        var size = ((b[k + 3] & 15) << 8) | b[k + 4];
        if (AUDIO.indexOf(b[k]) >= 0) {
          var lang = '';
          for (var d = k + 5; d + 1 < k + 5 + size; d += 2 + b[d + 1]) {
            if (b[d] === 0x0A) { lang = String.fromCharCode(b[d + 2], b[d + 3], b[d + 4]); }
          }
          out.audio.push({ pid: ((b[k + 1] & 31) << 8) | b[k + 2], lang: lang });
        }
        k += 5 + size;
      }
      return out;
    }
    return out;
  }

  function elapsedMs(from, to) { return Math.round(((to - from + WRAP) % WRAP) / 90); }

  function fetchRange(url, range, cb) {
    fetchOnce(url, range, function (err, bytes, size) {
      if (err) { fetchOnce(url, range, cb); } else { cb(null, bytes, size); }
    });
  }

  function fetchOnce(url, range, cb) {
    var x = new XMLHttpRequest();
    x.open('GET', url, true);
    x.responseType = 'arraybuffer';
    x.timeout = 30000;
    x.setRequestHeader('Range', 'bytes=' + range);
    x.onreadystatechange = function () {
      // Sin soporte de Range el servidor mandaría la película entera.
      if (x.readyState === 2 && x.status !== 206) { x.onload = null; x.abort(); cb(new Error('HTTP ' + x.status)); }
    };
    x.onload = function () {
      var total = /\/(\d+)$/.exec(x.getResponseHeader('Content-Range') || '');
      cb(null, new Uint8Array(x.response), total ? +total[1] : 0);
    };
    x.onerror = x.ontimeout = function () { cb(new Error('sin respuesta')); };
    x.send();
  }

  function probe(url, cb) {
    var head = null, tail = null, size = 0, failed = false, tracks = null;
    function part(save) {
      return function (err, bytes, total) {
        if (failed) { return; }
        var pts = err ? [] : videoPts(bytes);
        if (!pts.length) { failed = true; cb(err || new Error('sin marcas de tiempo')); return; }
        size = size || total;
        save(pts, bytes);
        if (head && tail) {
          cb(null, { firstPts: head[0], durationMs: elapsedMs(head[0], Math.max.apply(null, tail)), size: size, pmtPid: tracks.pmtPid, audio: tracks.audio, points: [] });
        }
      };
    }
    fetchRange(url, '0-' + (CHUNK - 1), part(function (pts, bytes) { head = pts; tracks = program(bytes); }));
    fetchRange(url, '-' + CHUNK, part(function (pts) { tail = pts; }));
  }

  // Busca el byte donde empieza el instante pedido, acotando por interpolación.
  function locate(url, info, targetMs, cb) {
    var lo = { byte: 0, ms: 0 };
    var hi = { byte: info.size, ms: info.durationMs };
    // Los puntos ya leídos acercan la búsqueda y ahorran peticiones.
    info.points.forEach(function (p) {
      if (p.ms <= targetMs && p.ms > lo.ms) { lo = p; }
      if (p.ms > targetMs && p.ms < hi.ms) { hi = p; }
    });
    if (targetMs - lo.ms < NEAR_MS) { cb(null, lo); return; }
    var tries = 0;
    (function next() {
      var ratio = (targetMs - lo.ms) / Math.max(1, hi.ms - lo.ms);
      var at = Math.floor((lo.byte + ratio * (hi.byte - lo.byte)) / PACKET) * PACKET;
      at = Math.max(0, Math.min(at, info.size - CHUNK));
      fetchRange(url, at + '-' + (at + CHUNK - 1), function (err, bytes) {
        var pts = err ? [] : videoPts(bytes);
        if (!pts.length) { return cb(err || new Error('sin marcas de tiempo')); }
        var ms = elapsedMs(info.firstPts, pts[0]);
        tries += 1;
        info.points.push({ byte: at, ms: ms });
        if (Math.abs(ms - targetMs) < NEAR_MS || tries >= 4) { return cb(null, { byte: at, ms: ms }); }
        if (ms < targetMs) { lo = { byte: at, ms: ms }; } else { hi = { byte: at, ms: ms }; }
        next();
      });
    }());
  }

  var api = { videoPts: videoPts, program: program, elapsedMs: elapsedMs, probe: probe, locate: locate };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.TsProbe = api; }
}(typeof window !== 'undefined' ? window : this));

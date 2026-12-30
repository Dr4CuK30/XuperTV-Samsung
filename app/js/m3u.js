/* Parser de listas M3U / M3U8 extendidas. */
(function (root) {
  'use strict';

  function attribute(line, name) {
    var match = new RegExp('(?:^|\\s)' + name + '="([^"]*)"', 'i').exec(line);
    return match ? match[1].trim() : '';
  }

  // El título empieza en la primera coma que no está entre comillas.
  function titleOf(line) {
    var quoted = false;
    for (var i = 0; i < line.length; i++) {
      if (line[i] === '"') { quoted = !quoted; }
      if (line[i] === ',' && !quoted) { return line.slice(i + 1).trim(); }
    }
    return '';
  }

  function parse(text) {
    var items = [];
    var info = null;
    var lines = String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
    lines.forEach(function (raw) {
      var line = raw.trim();
      if (!line) { return; }
      if (/^#EXTINF:/i.test(line)) {
        info = {
          title: titleOf(line) || attribute(line, 'tvg-name'),
          group: attribute(line, 'group-title'),
          logo: attribute(line, 'tvg-logo')
        };
      } else if (/^#EXTGRP:/i.test(line)) {
        if (info && !info.group) { info.group = line.slice(8).trim(); }
      } else if (line[0] !== '#') {
        if (/^https?:\/\//i.test(line)) {
          items.push({
            title: (info && info.title) || line,
            group: (info && info.group) || 'Sin categoría',
            logo: (info && info.logo) || '',
            url: line
          });
        }
        info = null;
      }
    });
    return items;
  }

  // Un manifiesto HLS también es M3U, pero describe un solo video, no una lista.
  function isHlsManifest(text) {
    return /^#EXT-X-(STREAM-INF|TARGETDURATION)/m.test(text);
  }

  var api = { parse: parse, isHlsManifest: isHlsManifest };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.M3U = api; }
}(this));

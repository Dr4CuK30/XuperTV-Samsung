/* Subtítulos SRT/VTT: los dibuja la app para que respeten el tamaño de texto elegido. */
(function (root) {
  'use strict';
  var TIMING = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;

  function toMs(h, m, s, frac) {
    return ((+(h || 0)) * 3600 + (+m) * 60 + (+s)) * 1000 + Math.round(+('0.' + frac) * 1000);
  }

  function parse(text) {
    var cues = [];
    String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/).forEach(function (block) {
      var lines = block.split('\n');
      for (var i = 0; i < lines.length; i++) {
        var t = TIMING.exec(lines[i]);
        if (!t) { continue; }
        var body = lines.slice(i + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim();
        if (body) { cues.push({ start: toMs(t[1], t[2], t[3], t[4]), end: toMs(t[5], t[6], t[7], t[8]), text: body }); }
        return;
      }
    });
    return cues.sort(function (a, b) { return a.start - b.start; });
  }

  function textAt(cues, ms) {
    var lo = 0, hi = cues.length - 1, found = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (cues[mid].start <= ms) { found = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    return found >= 0 && ms < cues[found].end ? cues[found].text : '';
  }

  var api = { parse: parse, textAt: textAt };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { root.Subtitles = api; }
}(typeof window !== 'undefined' ? window : this));

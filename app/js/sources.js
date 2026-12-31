/* Fuentes de contenido: catálogo abierto, listas M3U del usuario y presets estilo XUPER. */
(function () {
  'use strict';
  var STORAGE_KEY = 'faro.lists';
  var FAV_KEY = 'faro.favoritos';

  var PRESETS = [
    { name: 'Colombia', url: 'https://iptv-org.github.io/iptv/countries/co.m3u', flag: '\uD83C\uDDE8\uD83C\uDDF4' },
    { name: 'M\u00e9xico', url: 'https://iptv-org.github.io/iptv/countries/mx.m3u', flag: '\uD83C\uDDF2\uD83C\uDDFD' },
    { name: 'Argentina', url: 'https://iptv-org.github.io/iptv/countries/ar.m3u', flag: '\uD83C\uDDE6\uD83C\uDDF7' },
    { name: 'Chile', url: 'https://iptv-org.github.io/iptv/countries/cl.m3u', flag: '\uD83C\uDDE8\uD83C\uDDF1' },
    { name: 'Per\u00fa', url: 'https://iptv-org.github.io/iptv/countries/pe.m3u', flag: '\uD83C\uDDF5\uD83C\uDDEA' },
    { name: 'Espa\u00f1a', url: 'https://iptv-org.github.io/iptv/countries/es.m3u', flag: '\uD83C\uDDEA\uD83C\uDDF8' },
    { name: 'Estados Unidos', url: 'https://iptv-org.github.io/iptv/countries/us.m3u', flag: '\uD83C\uDDFA\uD83C\uDDF8' },
    { name: 'Espa\u00f1ol (todos)', url: 'https://iptv-org.github.io/iptv/languages/spa.m3u', flag: '\uD83C\uDF0E' }
  ];

  // Favoritos: lista de snapshots { favKey, favType, ... } que persiste en
  // localStorage. Guarda lo justo para pintar la tarjeta y volver a abrir/reproducir
  // (un canal o un programa), sin depender de que el catálogo esté cargado.
  function favKey(item) {
    if (!item) { return ''; }
    if (item.favKey) { return item.favKey; }
    if (item.url) { return item.url; }             // canal
    if (item.id) { return 'vod:' + item.id; }      // película / serie
    return '';
  }

  function favSnapshot(item) {
    var key = favKey(item);
    if (item.url || item.portal || item.channelCode) {
      return { favKey: key, favType: 'channel', title: item.title || key, logo: item.logo || '',
        url: item.url, channelCode: item.channelCode, portal: true };
    }
    return { favKey: key, favType: 'program', id: item.id, title: item.title || '',
      poster: item.poster || '', backdrop: item.backdrop || '', icon: item.icon || '',
      kind: item.kind || '', type: item.type || '', year: item.year || '',
      score: item.score || '', duration: item.duration || '', genres: item.genres || [],
      synopsis: item.synopsis || '' };
  }

  function savedFavs() {
    try {
      var v = JSON.parse(localStorage.getItem(FAV_KEY));
      if (!Array.isArray(v)) { return []; }
      // Migración: el formato antiguo era una lista de URLs de canal (strings).
      if (v.length && typeof v[0] === 'string') {
        v = v.map(function (url) { return { favKey: url, favType: 'channel', title: url, logo: '', url: url, portal: true }; });
        localStorage.setItem(FAV_KEY, JSON.stringify(v));
      }
      return v.filter(function (f) { return f && f.favKey; });
    } catch (e) { return []; }
  }

  function saveFavs(list) { localStorage.setItem(FAV_KEY, JSON.stringify(list)); }

  function savedAddons() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!Array.isArray(raw)) { return []; }
      if (raw.length && typeof raw[0] === 'string') {
        var migrated = raw.map(function (url) { return { name: 'Lista personalizada', url: url, filter: '' }; });
        saveAddons(migrated);
        return migrated;
      }
      return raw;
    } catch (e) { return []; }
  }

  function saveAddons(list) { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); }

  function fetchList(url, done) {
    var xhr = new XMLHttpRequest();
    try { xhr.open('GET', url, true); } catch (e) { done('La URL no es v\u00e1lida.'); return; }
    xhr.timeout = 25000;
    xhr.onload = function () {
      if (xhr.status < 200 || xhr.status >= 300) { done('El servidor respondi\u00f3 ' + xhr.status + '.'); return; }
      if (window.M3U.isHlsManifest(xhr.responseText)) {
        done(null, [{ title: url.split('?')[0].split('/').pop() || url, group: 'Streams directos', logo: '', url: url }]);
        return;
      }
      var parsed = window.M3U.parse(xhr.responseText);
      if (parsed.length) { done(null, parsed); } else { done('La lista no contiene streams HTTP v\u00e1lidos.'); }
    };
    xhr.onerror = function () { done('No se pudo descargar la lista (red o CORS).'); };
    xhr.ontimeout = function () { done('La lista tard\u00f3 demasiado en responder.'); };
    xhr.send();
  }

  function applyFilter(channels, filter) {
    if (!filter) { return channels; }
    try {
      var re = new RegExp(filter, 'i');
      return channels.filter(function (ch) { return re.test(ch.title) || re.test(ch.group); });
    } catch (e) { return channels; }
  }

  function loadAll(done) {
    var addons = savedAddons();
    var results = [];
    var errors = [];
    var pending = addons.length;
    function finish() {
      var all = window.OPEN_CATALOG.slice();
      results.forEach(function (channels, i) {
        if (channels) { all = all.concat(applyFilter(channels, addons[i] && addons[i].filter)); }
      });
      done(all, errors);
    }
    if (!pending) { finish(); return; }
    addons.forEach(function (addon, i) {
      fetchList(addon.url, function (err, channels) {
        if (err) { errors.push(addon.name + ': ' + err); }
        results[i] = channels;
        if (--pending === 0) { finish(); }
      });
    });
  }

  window.Sources = {
    PRESETS: PRESETS,
    addons: savedAddons,
    lists: function () { return savedAddons().map(function (a) { return a.url; }); },
    loadAll: loadAll,
    add: function (name, url, filter, done) {
      if (!/^https?:\/\/\S+$/i.test(url)) { done('Escribe una URL que empiece por http:// o https://.'); return; }
      if (savedAddons().some(function (a) { return a.url === url; })) { done('Esa lista ya est\u00e1 agregada.'); return; }
      fetchList(url, function (err, channels) {
        if (!err) { saveAddons(savedAddons().concat({ name: name || 'Lista personalizada', url: url, filter: filter || '' })); }
        done(err, channels);
      });
    },
    remove: function (url) { saveAddons(savedAddons().filter(function (a) { return a.url !== url; })); },
    isInstalled: function (url) { return savedAddons().some(function (a) { return a.url === url; }); },
    // Favoritos (canales y programas), por objeto.
    favKey: favKey,
    favs: savedFavs,
    isFav: function (item) {
      var key = favKey(item);
      return savedFavs().some(function (f) { return f.favKey === key; });
    },
    toggleFav: function (item) {
      var key = favKey(item); if (!key) { return false; }
      var favs = savedFavs();
      var idx = -1;
      for (var i = 0; i < favs.length; i++) { if (favs[i].favKey === key) { idx = i; break; } }
      if (idx === -1) { favs.push(favSnapshot(item)); } else { favs.splice(idx, 1); }
      saveFavs(favs);
      return idx === -1;
    },
    clearLists: function () { localStorage.removeItem(STORAGE_KEY); },
    clearFavs: function () { localStorage.removeItem(FAV_KEY); }
  };
}());

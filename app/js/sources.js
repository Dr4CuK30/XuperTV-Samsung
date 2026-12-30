/* Fuentes de contenido: catálogo abierto incluido y listas M3U del usuario. */
(function () {
  'use strict';
  var STORAGE_KEY = 'faro.lists';
  var FAV_KEY = 'faro.favoritos';

  function savedFavs() {
    try {
      var value = JSON.parse(localStorage.getItem(FAV_KEY));
      return Array.isArray(value) ? value : [];
    } catch (e) { return []; }
  }

  function savedLists() {
    try {
      var value = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return Array.isArray(value) ? value : [];
    } catch (e) { return []; }
  }

  function save(lists) { localStorage.setItem(STORAGE_KEY, JSON.stringify(lists)); }

  function fetchList(url, done) {
    var xhr = new XMLHttpRequest();
    try { xhr.open('GET', url, true); } catch (e) { done('La URL no es válida.'); return; }
    xhr.timeout = 20000;
    xhr.onload = function () {
      if (xhr.status < 200 || xhr.status >= 300) { done('El servidor respondió ' + xhr.status + '.'); return; }
      if (window.M3U.isHlsManifest(xhr.responseText)) {
        done(null, [{ title: url.split('?')[0].split('/').pop() || url, group: 'Streams directos', logo: '', url: url }]);
        return;
      }
      var items = window.M3U.parse(xhr.responseText);
      if (items.length) { done(null, items); } else { done('La lista no contiene streams HTTP válidos.'); }
    };
    xhr.onerror = function () { done('No se pudo descargar la lista (red o CORS).'); };
    xhr.ontimeout = function () { done('La lista tardó demasiado en responder.'); };
    xhr.send();
  }

  // Entrega siempre lo que haya cargado y, aparte, los errores por lista.
  function loadAll(done) {
    var lists = savedLists();
    var results = [];
    var errors = [];
    var pending = lists.length;
    function finish() {
      done(results.reduce(function (all, items) { return all.concat(items || []); }, window.OPEN_CATALOG.slice()), errors);
    }
    if (!pending) { finish(); return; }
    lists.forEach(function (url, index) {
      fetchList(url, function (error, items) {
        if (error) { errors.push(url + ': ' + error); }
        results[index] = items;
        pending -= 1;
        if (!pending) { finish(); }
      });
    });
  }

  window.Sources = {
    lists: savedLists,
    loadAll: loadAll,
    add: function (url, done) {
      if (!/^https?:\/\/\S+$/i.test(url)) { done('Escribe una URL que empiece por http:// o https://.'); return; }
      if (savedLists().indexOf(url) !== -1) { done('Esa lista ya está agregada.'); return; }
      fetchList(url, function (error, items) {
        if (!error) { save(savedLists().concat(url)); }
        done(error, items);
      });
    },
    remove: function (url) { save(savedLists().filter(function (item) { return item !== url; })); },
    isFavorite: function (url) { return savedFavs().indexOf(url) !== -1; },
    toggleFavorite: function (url) {
      var favs = savedFavs();
      var at = favs.indexOf(url);
      if (at === -1) { favs.push(url); } else { favs.splice(at, 1); }
      localStorage.setItem(FAV_KEY, JSON.stringify(favs));
      return at === -1;
    }
  };
}());

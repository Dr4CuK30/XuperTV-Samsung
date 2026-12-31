/* Carga de pósters: el servidor es lento y cada imagen pesa hasta 240 KB, así que se piden
   pocas a la vez, primero las que están en pantalla, y se muestran ya completas. */
(function () {
  'use strict';
  var MAX = 6;
  var RETRY_MS = [1000, 3000];
  var SLOW_MS = 6000;
  var queue = [];
  var loading = [];
  var observer = null;
  var paused = false;

  // 'icon' es el póster vertical (262x370); 'poster' es una imagen horizontal de 1920x1080.
  function urlOf(item) { return item.icon || item.poster || item.backdrop || ''; }

  function drop(img) {
    clearTimeout(img.slowTimer);
    var i = loading.indexOf(img);
    if (i >= 0) { loading.splice(i, 1); }
  }

  function load(img) {
    var tries = +(img.getAttribute('data-tries') || 0);
    loading.push(img);
    img.onload = function () { img.classList.add('ready'); drop(img); pump(); };
    img.onerror = function () {
      drop(img);
      if (tries < RETRY_MS.length) {
        img.setAttribute('data-tries', tries + 1);
        setTimeout(function () { queue.push(img); pump(); }, RETRY_MS[tries]);
      }
      pump();
    };
    // Una imagen atascada sigue cargando, pero deja de frenar a las demás.
    img.slowTimer = setTimeout(function () { drop(img); pump(); }, SLOW_MS);
    img.removeAttribute('src'); // al reintentar, obliga a pedirla de nuevo con la misma dirección (la que el CDN tiene en caché)
    img.src = img.getAttribute('data-src');
  }

  // 0 si está en pantalla; si no, a cuántos píxeles queda.
  function distance(img) {
    var r = img.getBoundingClientRect();
    return Math.max(0, r.left - window.innerWidth, -r.right) + Math.max(0, r.top - window.innerHeight, -r.bottom);
  }

  function takeNearest() {
    var best = 0;
    var bestDistance = Infinity;
    for (var i = 0; i < queue.length && bestDistance > 0; i++) {
      var d = distance(queue[i]);
      if (d < bestDistance) { bestDistance = d; best = i; }
    }
    return queue.splice(best, 1)[0];
  }

  function pump() {
    if (paused) { return; }
    queue = queue.filter(function (img) { return document.contains(img); });
    while (loading.length < MAX && queue.length) { load(takeNearest()); }
  }

  // Deja en la caché del televisor las imágenes que se verán primero.
  function preload(items) {
    items.forEach(function (item) { if (urlOf(item)) { new Image().src = urlOf(item); } });
  }

  function near(entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) { return; }
      observer.unobserve(entry.target);
      queue.push.apply(queue, entry.target.querySelectorAll('img[data-src]'));
    });
    pump();
  }

  // Cada bloque (una fila, o una tarjeta en las cuadrículas) carga sus imágenes al acercarse.
  // Raíz = viewport: sirve igual para el catálogo y para la búsqueda (contenedores distintos).
  function watch(block) {
    if (!observer) { observer = new IntersectionObserver(near, { rootMargin: '600px 0px' }); }
    observer.observe(block);
  }

  // Al cambiar de categoría se cancelan las descargas que ya no se van a ver.
  function reset() {
    if (observer) { observer.disconnect(); }
    queue = [];
    loading.slice().forEach(function (img) {
      drop(img);
      img.onload = img.onerror = null;
      img.removeAttribute('src');
    });
  }

  // Mientras se ve un video, toda la conexión es para el video.
  function pause(on) { paused = on; pump(); }

  function create(item) {
    var img = document.createElement('img');
    img.className = 'poster-img';
    img.alt = '';
    img.setAttribute('data-src', urlOf(item));
    return img;
  }

  window.Posters = { urlOf: urlOf, create: create, preload: preload, watch: watch, pause: pause, reset: reset };
}());

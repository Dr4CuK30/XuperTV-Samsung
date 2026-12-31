/* Navegación espacial: mueve el foco al elemento más cercano en la dirección pulsada.
   Pensada para control remoto: prefiere el vecino que se solapa en el eje transversal
   (p. ej. ◀ desde un canal va a lo que está justo a su izquierda, no en diagonal), y
   nunca salta de lado a la barra superior (esa solo se alcanza con ▲ y se vuelve con ▼). */
(function () {
  'use strict';

  function closest(element, className) {
    var node = element;
    while (node && node !== document.body) {
      if (node.classList && node.classList.contains(className)) { return node; }
      node = node.parentNode;
    }
    return null;
  }

  function closestById(element, id) {
    var node = element;
    while (node && node !== document.body) {
      if (node.id === id) { return node; }
      node = node.parentNode;
    }
    return null;
  }

  // Desplaza los contenedores .scroll-y / .scroll-x para que el foco quede a la vista.
  function reveal(element) {
    var vertical = closest(element, 'scroll-y');
    if (vertical) {
      var outer = vertical.getBoundingClientRect();
      var inner = element.getBoundingClientRect();
      if (inner.top < outer.top + 20) { vertical.scrollTop -= outer.top + 20 - inner.top; }
      if (inner.bottom > outer.bottom - 20) { vertical.scrollTop += inner.bottom - outer.bottom + 20; }
    }
    var horizontal = closest(element, 'scroll-x');
    if (horizontal) {
      var box = horizontal.getBoundingClientRect();
      var item = element.getBoundingClientRect();
      if (item.left < box.left + 20) { horizontal.scrollLeft -= box.left + 20 - item.left; }
      if (item.right > box.right - 20) { horizontal.scrollLeft += item.right - box.right + 20; }
    }
  }

  function focus(element) {
    if (!element) { return false; }
    element.focus();
    reveal(element);
    return true;
  }

  function move(container, direction) {
    var current = document.activeElement;
    var candidates = Array.prototype.slice.call(container.querySelectorAll('.focusable'));
    candidates = candidates.filter(function (c) { return c.offsetParent !== null; });
    if (candidates.indexOf(current) === -1) { return focus(candidates[0]); }

    var from = current.getBoundingClientRect();
    var horizontal = direction === 'left' || direction === 'right';
    var sign = direction === 'right' || direction === 'down' ? 1 : -1;
    var curRow = closest(current, 'row-items');
    var curColumn = closest(current, 'nav-column');
    var curInTopbar = !!closestById(current, 'topbar');
    var curIsStar = current.classList.contains('poster-fav');

    var cx = from.left + from.width / 2, cy = from.top + from.height / 2;

    // Busca el mejor candidato. opts: aligned (solo los que se solapan en el eje
    // transversal), free (ignora el límite de fila/columna para poder salir).
    function pick(opts) {
      var best = null, bestScore = Infinity;
      for (var i = 0; i < candidates.length; i++) {
        var candidate = candidates[i];
        if (candidate === current) { continue; }
        // Moverse de lado nunca entra a la barra superior (solo se llega con ▲).
        if (horizontal && !curInTopbar && closestById(candidate, 'topbar')) { continue; }
        // La estrella de cada póster es una "capa" aparte: ◀ ▶ navegan entre pósters
        // (o entre estrellas si ya estás en una), ▼ baja de póster a póster saltando
        // estrellas, y ▲ enfoca la estrella del póster (y desde ella sube al de arriba).
        var candIsStar = candidate.classList.contains('poster-fav');
        if (horizontal && candIsStar !== curIsStar) { continue; }
        if (!horizontal && direction === 'down' && candIsStar && !curIsStar) { continue; }
        if (!horizontal && direction === 'up' && candIsStar && curIsStar) { continue; }
        // En horizontal, ◀ ▶ no salen de la fila; en vertical, ▲ ▼ no salen de la
        // columna. opts.free levanta ese límite (para alcanzar el borde/otra zona).
        if (!opts.free) {
          if (horizontal && curRow && closest(candidate, 'row-items') !== curRow) { continue; }
          if (!horizontal && curColumn && closest(candidate, 'nav-column') !== curColumn) { continue; }
        }
        var to = candidate.getBoundingClientRect();
        var tcx = to.left + to.width / 2, tcy = to.top + to.height / 2;
        var main = (horizontal ? tcx - cx : tcy - cy) * sign;
        if (main < 5) { continue; } // debe estar en la dirección pulsada
        var overlap = horizontal
          ? (to.bottom > from.top + 4 && to.top < from.bottom - 4)
          : (to.right > from.left + 4 && to.left < from.right - 4);
        if (opts.aligned && !overlap) { continue; }
        var cross = Math.abs(horizontal ? tcy - cy : tcx - cx);
        // Alineados: casi solo cuenta la distancia principal. En diagonal: el
        // desalineamiento pesa mucho, para no elegir algo lejano en diagonal.
        var score = main + cross * (opts.aligned ? 0.3 : 4);
        if (score < bestScore) { bestScore = score; best = candidate; }
      }
      return best;
    }

    // Orden de preferencia: 1) vecino alineado dentro del límite, 2) diagonal dentro
    // del límite, 3) alineado saliendo del límite, 4) diagonal saliendo del límite.
    var best = pick({ aligned: true }) ||
      pick({}) ||
      pick({ aligned: true, free: true }) ||
      pick({ free: true });
    return focus(best);
  }

  window.Navigation = { move: move, focus: focus };
}());

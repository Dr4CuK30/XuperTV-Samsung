/* Navegación espacial: mueve el foco al elemento más cercano en la dirección pulsada. */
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
    var currentRow = closest(current, 'row-items');
    var currentColumn = closest(current, 'nav-column');

    // sameColumn = true: ▲ ▼ se quedan dentro de la columna (p. ej. lista de canales).
    function pick(sameColumn) {
      var best = null;
      var bestScore = Infinity;
      candidates.forEach(function (candidate) {
        if (candidate === current) { return; }
        // Dentro de una fila horizontal, ◀ ▶ no saltan a otra fila.
        if (horizontal && currentRow && closest(candidate, 'row-items') !== currentRow) { return; }
        if (!horizontal && sameColumn && closest(candidate, 'nav-column') !== currentColumn) { return; }
        var to = candidate.getBoundingClientRect();
        var dx = (to.left + to.width / 2) - (from.left + from.width / 2);
        var dy = (to.top + to.height / 2) - (from.top + from.height / 2);
        var main = (horizontal ? dx : dy) * sign;
        var cross = Math.abs(horizontal ? dy : dx);
        if (main < 5) { return; }
        // En horizontal dentro del mismo contenedor, no cambiar de fila.
        if (horizontal && candidate.parentNode === current.parentNode && cross > from.height / 2) { return; }
        var score = main + cross * 2;
        if (score < bestScore) { bestScore = score; best = candidate; }
      });
      return best;
    }

    var best = pick(true);
    // Si no hay nada dentro de la columna (borde de la lista), ▲ ▼ pueden salir (a la barra superior, etc.).
    if (!best && !horizontal && currentColumn) { best = pick(false); }
    return focus(best);
  }

  window.Navigation = { move: move, focus: focus };
}());

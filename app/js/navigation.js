/* Navegación espacial: mueve el foco al elemento más cercano en la dirección pulsada. */
(function () {
  'use strict';

  function reveal(element) {
    var box = element.parentNode;
    if (box.id !== 'grid' && box.id !== 'categories' && box.id !== 'list-items') { return; }
    var outer = box.getBoundingClientRect();
    var inner = element.getBoundingClientRect();
    if (inner.top < outer.top + 10) { box.scrollTop -= outer.top + 10 - inner.top; }
    if (inner.bottom > outer.bottom - 10) { box.scrollTop += inner.bottom - outer.bottom + 10; }
  }

  function focus(element) {
    if (!element) { return false; }
    element.focus();
    reveal(element);
    return true;
  }

  function move(screen, direction) {
    var current = document.activeElement;
    var candidates = Array.prototype.slice.call(screen.querySelectorAll('.focusable'));
    if (candidates.indexOf(current) === -1) { return focus(candidates[0]); }
    var from = current.getBoundingClientRect();
    var horizontal = direction === 'left' || direction === 'right';
    var sign = direction === 'right' || direction === 'down' ? 1 : -1;
    var best = null;
    var bestScore = Infinity;
    candidates.forEach(function (candidate) {
      if (candidate === current) { return; }
      // Arriba y abajo no saltan entre la barra lateral y la cuadrícula.
      if (!horizontal && screen.id === 'browse' &&
        (candidate.parentNode.id === 'grid') !== (current.parentNode.id === 'grid')) { return; }
      var to = candidate.getBoundingClientRect();
      var dx = (to.left + to.width / 2) - (from.left + from.width / 2);
      var dy = (to.top + to.height / 2) - (from.top + from.height / 2);
      var main = (horizontal ? dx : dy) * sign;
      var cross = Math.abs(horizontal ? dy : dx);
      if (main < 5) { return; }
      // En horizontal dentro de la cuadrícula, no cambiar de fila.
      if (horizontal && candidate.parentNode === current.parentNode && cross > from.height / 2) { return; }
      var score = main + cross * 2;
      if (score < bestScore) { bestScore = score; best = candidate; }
    });
    return focus(best);
  }

  window.Navigation = { move: move, focus: focus };
}());

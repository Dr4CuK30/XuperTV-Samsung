/* Diferencias entre el televisor Samsung y un navegador de escritorio. */
(function () {
  'use strict';
  var isTizen = typeof window.tizen !== 'undefined';
  var KEYS = {
    37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok',
    10009: 'back', 27: 'back',
    415: 'play', 19: 'pause', 10252: 'playpause', 413: 'stop',
    412: 'rewind', 417: 'forward', 427: 'next', 428: 'prev',
    65376: 'imeDone', 65385: 'imeCancel'
  };

  function init() {
    if (!isTizen) { return; }
    // Flechas, OK y Volver llegan siempre; las teclas multimedia hay que registrarlas.
    ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaRewind',
      'MediaFastForward', 'ChannelUp', 'ChannelDown'].forEach(function (name) {
      try { window.tizen.tvinputdevice.registerKey(name); } catch (e) { /* control sin esa tecla */ }
    });
  }

  window.Platform = {
    isTizen: isTizen,
    init: init,
    keyName: function (event) { return KEYS[event.keyCode] || null; },
    exit: function () {
      if (isTizen) { window.tizen.application.getCurrentApplication().exit(); }
    }
  };
}());

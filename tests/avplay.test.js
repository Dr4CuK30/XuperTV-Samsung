const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const INFO = { firstPts: 0, durationMs: 7200000, size: 1000000, pmtPid: 4096, audio: [{ pid: 257, lang: 'spa' }, { pid: 258, lang: 'eng' }], points: [] };
const MOVIE = { movie: true, mime: 'video/mp2t' };
const MP4 = { movie: true, mime: 'video/mp4' };

// AVPlay de mentira + <video> y mpegts.js de mentira, para probar el paso de uno a otro.
function load(overrides, options = {}) {
  const calls = [];
  const loaders = [];
  const video = { events: {}, attrs: {}, style: {}, buffered: { length: 0 }, currentTime: 0, paused: true };
  Object.assign(video, {
    addEventListener: (n, fn) => { var prev = video.events[n]; video.events[n] = prev ? function () { prev(); fn(); } : fn; },
    getAttribute: () => 'blob:x', removeAttribute() {}, load() {},
    play: () => { video.paused = false; calls.push(['video.play']); }, pause: () => { video.paused = true; }
  });
  let mpegtsError;
  let listener;
  let state = 'NONE';
  const av = Object.assign({
    getState: () => state,
    open: (url) => { calls.push(['open', url]); state = 'IDLE'; },
    setListener: (l) => { listener = l; },
    setDisplayRect() {}, setDisplayMethod() {}, setStreamingProperty() {},
    prepareAsync: (ok) => { state = 'READY'; ok(); },
    play: () => { state = 'PLAYING'; calls.push(['play']); }, pause: () => { state = 'PAUSED'; }, stop() {},
    close: () => { state = 'NONE'; },
    getDuration: () => 0,
    getCurrentTime: () => 60000,
    seekTo: (ms, ok) => { calls.push(['seekTo', ms]); ok(); },
    getTotalTrackInfo: () => [
      { index: 0, type: 'VIDEO', extra_info: '{}' },
      { index: 1, type: 'AUDIO', extra_info: '{"language":"spa"}' },
      { index: 2, type: 'AUDIO', extra_info: 'no es json' }
    ],
    setSelectTrack: (type, id) => calls.push(['track', type, id])
  }, overrides);
  const classes = new Set();
  const window = {
    webapis: { avplay: av },
    TsProbe: {
      probe: (url, cb) => cb(null, Object.assign({}, INFO)),
      locate: (url, info, ms, cb) => (options.locateError ? cb(new Error(options.locateError)) : cb(null, { byte: 188 * 10, ms }))
    },
    TsLoader: { create: (o) => { loaders.push(o); return function () {}; } },
    mpegts: {
      isSupported: () => options.mse !== false, Events: { ERROR: 'error' },
      createPlayer: () => ({ on: (e, fn) => { mpegtsError = fn; }, attachMediaElement() {}, load() {}, destroy() {} })
    }
  };
  const context = vm.createContext({
    window, console: { warn() {} }, setTimeout, clearTimeout, isFinite, location: { hostname: '' }, localStorage: { getItem: () => null },
    document: {
      getElementById: () => video,
      documentElement: { classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)) } }
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/js/player.js'), 'utf8'), context);
  const events = [];
  window.Player.on({
    onTime: (a, b) => events.push(['time', a, b]), onNotice: (t) => events.push(['notice', t]),
    onError: (t) => events.push(['error', t])
  });
  return {
    player: window.Player, calls, events, loaders, video, classes,
    tick: (ms) => listener.oncurrentplaytime(ms), force: (s) => { state = s; }, buffered: () => listener.onbufferingcomplete(),
    getState: () => state, breakVideo: () => mpegtsError('MediaError', 'x')
  };
}

test('usa la duración medida cuando el televisor informa 0', () => {
  const { player, events, tick } = load();
  player.open('http://a/1.ts', MOVIE);
  tick(1000);
  assert.deepStrictEqual(events, [['time', 1000, 7200000]]);
  player.close();
});
test('un canal en vivo no se mide ni se salta', () => {
  const { player, calls } = load();
  player.open('http://a/live.ts', { mime: 'video/mp2t' });
  player.seek(10000);
  assert.deepStrictEqual(calls, [['open', 'http://a/live.ts'], ['play']]);
});
test('en una película TS nunca pide el salto a AVPlay: sigue en el <video> con el mismo idioma', () => {
  const h = load();
  h.player.open('http://a/1.ts', MOVIE);
  assert.ok(h.player.setAudio(1));
  h.player.seekTo(900000);
  assert.ok(!h.calls.some((c) => c[0] === 'seekTo'));
  assert.strictEqual(h.getState(), 'NONE');
  assert.deepStrictEqual([h.loaders[0].offset, [...h.loaders[0].hide]], [1880, [257]]);
  assert.deepStrictEqual(h.calls.pop(), ['video.play']);
  assert.ok(h.classes.has('html5') && !h.classes.has('avplay'));
  h.video.events.playing();
  h.video.currentTime = 5;
  assert.strictEqual(h.player.position(), 905000);
  h.player.close();
});
test('si no se encuentra el punto, la película sigue como estaba', () => {
  const h = load({}, { locateError: 'sin respuesta' });
  h.player.open('http://a/1.ts', MOVIE);
  h.player.seekTo(900000);
  assert.strictEqual(h.getState(), 'PLAYING');
  assert.match(h.events.pop()[1], /sin respuesta/);
  h.player.close();
});
test('si el <video> no puede, vuelve a AVPlay y no lo intenta más', () => {
  const h = load();
  h.player.open('http://a/1.ts', MOVIE);
  h.player.seekTo(900000);
  h.breakVideo();
  assert.strictEqual(h.getState(), 'PLAYING');
  assert.match(h.events.pop()[1], /vuelve a empezar/);
  h.player.seekTo(900000);
  assert.strictEqual(h.loaders.length, 1);
  assert.strictEqual(h.getState(), 'PLAYING');
  h.player.close();
});
test('un corte durante la película la retoma donde iba', () => {
  const h = load();
  h.player.open('http://a/1.ts', MOVIE);
  h.player.seekTo(900000);
  h.video.events.playing();
  h.video.currentTime = 30;
  h.breakVideo();
  assert.strictEqual(h.loaders.length, 2);
  assert.ok(!h.events.some((e) => e[0] === 'error'));
  h.player.close();
});
test('al abrir otra película vuelve a AVPlay', () => {
  const h = load();
  h.player.open('http://a/1.ts', MOVIE);
  h.player.seekTo(900000);
  h.player.open('http://a/2.ts', MOVIE);
  assert.strictEqual(h.getState(), 'PLAYING');
  assert.ok(h.classes.has('avplay') && !h.classes.has('html5'));
  h.player.close();
});
test('PLAYER_ERROR_SEEK_FAILED en otros formatos reabre el video en vez de dejarlo muerto', () => {
  const h = load({ seekTo: (ms, ok, fail) => { h.force('IDLE'); fail({ name: 'PLAYER_ERROR_SEEK_FAILED' }); } });
  h.player.open('http://a/1.mp4', MP4);
  h.player.seekTo(90000);
  assert.strictEqual(h.getState(), 'PLAYING');
  assert.match(h.events.pop()[1], /PLAYER_ERROR_SEEK_FAILED/);
  h.player.close();
});
test('si el televisor queda en pausa tras el salto, sigue; si la persona pausó, no', () => {
  const h = load({ seekTo: (ms, ok) => { h.force('PAUSED'); ok(); } });
  h.player.open('http://a/1.mp4', MP4);
  h.player.seekTo(90000);
  assert.strictEqual(h.getState(), 'PLAYING');
  h.player.toggle();
  h.player.seekTo(90000);
  h.buffered();
  assert.strictEqual(h.getState(), 'PAUSED');
  h.player.close();
});
test('con un salto en curso solo se hace después el último pedido', () => {
  const pending = [];
  const seeks = [];
  const h = load({ seekTo: (ms, ok) => { seeks.push(ms); pending.push(ok); } });
  h.player.open('http://a/1.mp4', MP4);
  [1000, 2000, 3000].forEach((ms) => h.player.seekTo(ms));
  pending.shift()();
  assert.deepStrictEqual(seeks, [1000, 3000]);
  pending.shift()();
  h.player.close();
});
test('lista y selecciona las pistas de audio por su orden', () => {
  const { player, calls } = load();
  player.open('http://a/1.ts', MOVIE);
  assert.strictEqual(JSON.stringify(player.audioTracks()), '[{"id":0,"lang":"spa"},{"id":1,"lang":""}]');
  assert.ok(player.setAudio(1));
  assert.deepStrictEqual(calls.pop(), ['track', 'AUDIO', 2]);
  player.close();
});

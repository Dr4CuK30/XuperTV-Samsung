const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(overrides) {
  const calls = [];
  let listener;
  let state = 'NONE';
  const av = Object.assign({
    getState: () => state,
    open: (url) => { calls.push(['open', url]); state = 'IDLE'; },
    setListener: (l) => { listener = l; },
    setDisplayRect() {}, setDisplayMethod() {}, setStreamingProperty() {},
    prepareAsync: (ok) => { state = 'READY'; ok(); },
    play: () => { state = 'PLAYING'; }, stop() {}, close: () => { state = 'NONE'; },
    getDuration: () => 0,
    getCurrentTime: () => 60000,
    seekTo: (ms, ok) => { calls.push(['seekTo', ms]); ok(); },
    jumpForward: (ms, ok) => { calls.push(['jumpForward', ms]); ok(); },
    jumpBackward: (ms, ok) => { calls.push(['jumpBackward', ms]); ok(); },
    getTotalTrackInfo: () => [
      { index: 0, type: 'VIDEO', extra_info: '{}' },
      { index: 1, type: 'AUDIO', extra_info: '{"language":"spa"}' },
      { index: 2, type: 'AUDIO', extra_info: 'no es json' }
    ],
    setSelectTrack: (type, id) => calls.push(['track', type, id])
  }, overrides);
  const window = {
    webapis: { avplay: av },
    TsProbe: { probe: (url, cb) => cb(null, { firstPts: 0, durationMs: 7200000, size: 1 }) }
  };
  const context = vm.createContext({
    window, console, location: { hostname: '' }, localStorage: { getItem: () => null },
    document: { documentElement: { classList: { add() {}, remove() {} } } }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/js/player.js'), 'utf8'), context);
  const events = [];
  window.Player.on({
    onTime: (a, b) => events.push(['time', a, b]), onNotice: (t) => events.push(['notice', t]),
    onError: (t) => events.push(['error', t])
  });
  return { player: window.Player, calls, events, tick: (ms) => listener.oncurrentplaytime(ms) };
}
const MOVIE = { movie: true, mime: 'video/mp2t' };

test('usa la duración medida cuando el televisor informa 0, y así permite saltar', () => {
  const { player, calls, events, tick } = load();
  player.open('http://a/1.ts', MOVIE);
  tick(1000);
  assert.deepStrictEqual(events, [['time', 1000, 7200000]]);
  player.seek(-10000);
  assert.deepStrictEqual(calls.pop(), ['seekTo', 50000]);
});
test('un canal en vivo no se mide ni se salta', () => {
  const { player, calls } = load();
  player.open('http://a/live.ts', { mime: 'video/mp2t' });
  player.seek(10000);
  assert.deepStrictEqual(calls, [['open', 'http://a/live.ts']]);
});
test('si seekTo falla prueba el salto relativo, y si también falla avisa', () => {
  const ok = load({ seekTo: (ms, done, fail) => fail({ name: 'X' }) });
  ok.player.open('http://a/1.ts', MOVIE);
  ok.player.seekTo(90000);
  assert.deepStrictEqual(ok.calls.pop(), ['jumpForward', 30000]);
  const bad = load({ seekTo: () => { throw new Error('no'); }, jumpBackward: (ms, done, fail) => fail({ name: 'InvalidStateError' }) });
  bad.player.open('http://a/1.ts', MOVIE);
  bad.player.seekTo(0);
  assert.match(bad.events.pop()[1], /InvalidStateError/);
});
test('lista y selecciona las pistas de audio', () => {
  const { player, calls } = load();
  player.open('http://a/1.ts', MOVIE);
  assert.strictEqual(JSON.stringify(player.audioTracks()), '[{"id":1,"lang":"spa"},{"id":2,"lang":""}]');
  assert.ok(player.setAudio(2));
  assert.deepStrictEqual(calls.pop(), ['track', 'AUDIO', 2]);
});

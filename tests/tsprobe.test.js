const test = require('node:test');
const assert = require('node:assert');
const TsProbe = require('../app/js/tsprobe.js');

function packet(pts, stream = 0xE0) {
  const b = Buffer.alloc(188, 0xFF);
  const p = BigInt(pts);
  Buffer.from([0x47, 0x41, 0x00, 0x10, 0, 0, 1, stream, 0, 0, 0x80, 0x80, 5,
    Number(0x21n | ((p >> 30n) << 1n)), Number((p >> 22n) & 0xFFn), Number(((p >> 14n) & 0xFEn) | 1n),
    Number((p >> 7n) & 0xFFn), Number(((p << 1n) & 0xFEn) | 1n)]).copy(b);
  return b;
}

test('lee PTS de video grandes, aunque el trozo empiece a mitad de paquete', () => {
  const big = 2 ** 33 - 12345;
  const bytes = Buffer.concat([Buffer.alloc(50, 1), packet(126000), packet(5, 0xC0), packet(big), packet(0)]);
  assert.deepStrictEqual(TsProbe.videoPts(bytes), [126000, big, 0]);
});
test('calcula el tiempo transcurrido aunque el contador dé la vuelta', () => {
  assert.strictEqual(TsProbe.elapsedMs(126000, 126000 + 90 * 5000), 5000);
  assert.strictEqual(TsProbe.elapsedMs(2 ** 33 - 90000, 90000), 2000);
});
test('devuelve vacío si no es un TS', () => {
  assert.deepStrictEqual(TsProbe.videoPts(Buffer.alloc(2000)), []);
});

function programPackets() {
  const pat = Buffer.alloc(188, 0xFF);
  Buffer.from([0x47, 0x40, 0x00, 0x10, 0, 0, 0xB0, 13, 0, 1, 0xC1, 0, 0, 0, 1, 0xF0, 0x00, 1, 2, 3, 4]).copy(pat);
  const streams = [0x24, 0xE1, 0x00, 0xF0, 0, 0x0F, 0xE1, 0x01, 0xF0, 6, 0x0A, 4, ...Buffer.from('spa'), 0, 0x0F, 0xE1, 0x02, 0xF0, 6, 0x0A, 4, ...Buffer.from('eng'), 0];
  const pmt = Buffer.alloc(188, 0xFF);
  Buffer.from([0x47, 0x50, 0x00, 0x10, 0, 2, 0xB0, 9 + streams.length + 4, 0, 1, 0xC1, 0, 0, 0xE1, 0x00, 0xF0, 0, ...streams, 1, 2, 3, 4]).copy(pmt);
  return Buffer.concat([pat, pmt, packet(1)]);
}
test('lee los idiomas del archivo y puede ocultar una pista', () => {
  const bytes = programPackets();
  const audio = [{ pid: 257, lang: 'spa' }, { pid: 258, lang: 'eng' }];
  assert.deepStrictEqual(TsProbe.program(bytes), { pmtPid: 4096, audio });
  require('../app/js/tsloader.js').hideStreams(bytes, 4096, [257]);
  assert.deepStrictEqual(TsProbe.program(bytes).audio, [audio[1]]);
});

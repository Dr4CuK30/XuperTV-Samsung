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

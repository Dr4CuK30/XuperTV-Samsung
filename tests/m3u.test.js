const test = require('node:test');
const assert = require('node:assert');
const M3U = require('../app/js/m3u.js');

test('lee título, grupo y logo, con comas dentro de comillas', () => {
  const [item] = M3U.parse('\uFEFF#EXTM3U\r\n#EXTINF:-1 tvg-logo="http://a/l.png" group-title="Cine, abierto",Uno, dos\r\nhttp://a/1.m3u8\r\n');
  assert.deepStrictEqual(item, { title: 'Uno, dos', group: 'Cine, abierto', logo: 'http://a/l.png', url: 'http://a/1.m3u8' });
});
test('usa EXTGRP y valores por defecto', () => {
  const items = M3U.parse('#EXTINF:-1,A\n#EXTGRP:Noticias\nhttps://a/1\nhttps://a/2');
  assert.strictEqual(items[0].group, 'Noticias');
  assert.strictEqual(items[1].title, 'https://a/2');
  assert.strictEqual(items[1].group, 'Sin categoría');
});
test('descarta URLs que no son HTTP', () => {
  assert.deepStrictEqual(M3U.parse('#EXTINF:-1,X\njavascript:alert(1)\nfile:///etc/passwd'), []);
});
test('distingue un manifiesto HLS de una lista', () => {
  assert.ok(M3U.isHlsManifest('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\na.m3u8'));
  assert.ok(!M3U.isHlsManifest('#EXTM3U\n#EXTINF:-1,A\nhttp://a/1'));
});

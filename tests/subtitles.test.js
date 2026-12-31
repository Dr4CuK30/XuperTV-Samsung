const test = require('node:test');
const assert = require('node:assert');
const Subtitles = require('../app/js/subtitles.js');

test('lee SRT con CRLF, etiquetas y varias líneas', () => {
  const cues = Subtitles.parse('\uFEFF1\r\n00:01:05,941 --> 00:01:10,112\r\n<i>Hola</i>\r\n{\\an8}mundo\r\n\r\n2\r\n01:00:00,5 --> 01:00:02,000\r\nFin\r\n');
  assert.deepStrictEqual(cues, [
    { start: 65941, end: 70112, text: 'Hola\nmundo' },
    { start: 3600500, end: 3602000, text: 'Fin' }
  ]);
});
test('lee VTT sin horas', () => {
  assert.deepStrictEqual(Subtitles.parse('WEBVTT\n\n00:01.000 --> 00:02.500\nA'), [{ start: 1000, end: 2500, text: 'A' }]);
});
test('encuentra el texto del momento y nada entre subtítulos', () => {
  const cues = [{ start: 1000, end: 2000, text: 'A' }, { start: 3000, end: 4000, text: 'B' }];
  assert.deepStrictEqual([500, 1000, 1999, 2000, 3500, 4000].map((ms) => Subtitles.textAt(cues, ms)), ['', 'A', 'A', '', 'B', '']);
});

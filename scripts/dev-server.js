// Dev server para Faro TV: sirve archivos estáticos de app/ y actúa como proxy
// para las requests del portal Magis, agregando el User-Agent "okhttp/3.12.12"
// que el browser no permite setear vía XHR.
//
// Uso: node scripts/dev-server.js  (puerto por defecto 8123)
// Ruta proxy:  /magis-proxy?host=<hostname>&path=<pathname>
//   - El método, body y headers útiles (apk, apkVer, spkgVer, X-Request-Trace,
//     X-Client-Meta, Content-Type) se reenvían al portal real.

var http = require('http');
var https = require('https');
var fs = require('fs');
var path = require('path');
var url = require('url');

var PORT = parseInt(process.env.PORT || '8123', 10);
var APP_ROOT = path.resolve(__dirname, '..', 'app');
var USER_AGENT = 'okhttp/3.12.12';
var PORTAL_HEADERS = ['apk', 'apkVer', 'spkgVer', 'X-Request-Trace', 'X-Client-Meta', 'Content-Type'];

var MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.xml':  'application/xml',
  '.m3u':  'audio/x-mpegurl',
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts':   'video/mp2t'
};

function sendStatic(req, res) {
  var pathname = decodeURIComponent(url.parse(req.url).pathname);
  if (pathname === '/') pathname = '/index.html';
  var filePath = path.join(APP_ROOT, pathname);
  if (filePath.indexOf(APP_ROOT) !== 0) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.stat(filePath, function (err, stat) {
    if (err || !stat.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    var ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function fail(res, e) {
  if (res.destroyed) return;
  console.log('[proxy] ERR ' + e.message);
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(502, { 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify({ error: e.message }));
}

function proxyPortal(req, res) {
  var q = url.parse(req.url, true).query;
  var host = String(q.host || '');
  var p = String(q.path || '');
  if (!host || !p) { res.writeHead(400); res.end('host y path requeridos'); return; }
  if (!/^[a-z0-9.\-]+$/i.test(host)) { res.writeHead(400); res.end('host inválido'); return; }

  var chunks = [];
  req.on('data', function (c) { chunks.push(c); });
  req.on('end', function () {
    var body = Buffer.concat(chunks);
    var headers = {
      'User-Agent': USER_AGENT,
      'Host': host,
      'Content-Length': body.length,
      'Content-Type': 'application/json;charset=utf-8'
    };
    PORTAL_HEADERS.forEach(function (h) {
      if (h === 'Content-Type') return;
      var v = req.headers[h.toLowerCase()];
      if (v) headers[h] = v;
    });

    var opts = { hostname: host, port: 443, path: p, method: req.method || 'POST', headers: headers, timeout: 15000 };
    console.log('[proxy] ' + host + p + ' (' + body.length + ' bytes)');
    var upstream = https.request(opts, function (ur) {
      res.writeHead(ur.statusCode, {
        'Content-Type': ur.headers['content-type'] || 'application/json',
        'Access-Control-Allow-Origin': '*'
      });
      ur.pipe(res);
    });
    upstream.on('error', function (e) { fail(res, e); });
    upstream.on('timeout', function () { upstream.destroy(new Error('timeout')); });
    upstream.write(body);
    upstream.end();
  });
}

// Stream proxy: el <video> HTML5 no puede enviar headers Content-Auth /
// Content-License al CDN. Guardamos los headers contra un token efímero y
// reenviamos la request con esos headers.
var streamTokens = {};
var TOKEN_TTL = 6 * 3600 * 1000;

function cleanupTokens() {
  var now = Date.now();
  for (var k in streamTokens) if (now - streamTokens[k].at > TOKEN_TTL) delete streamTokens[k];
}

function stashStream(req, res) {
  var chunks = [];
  req.on('data', function (c) { chunks.push(c); });
  req.on('end', function () {
    try {
      var body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!body.url || !/^https?:\/\//.test(body.url)) { res.writeHead(400); res.end('url requerida'); return; }
      cleanupTokens();
      var token = Math.random().toString(36).substring(2) + Date.now().toString(36);
      streamTokens[token] = { url: body.url, headers: body.headers || {}, at: Date.now() };
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ token: token, playUrl: '/stream/' + token }));
    } catch (e) { res.writeHead(400); res.end('body inválido'); }
  });
}

function pipeStream(req, res, token) {
  var slot = streamTokens[token];
  if (!slot) { res.writeHead(404); res.end('token inválido'); return; }
  var target = url.parse(slot.url);
  var mod = target.protocol === 'http:' ? http : https;
  var headers = {};
  Object.keys(slot.headers).forEach(function (k) { headers[k] = slot.headers[k]; });
  if (req.headers.range) headers['Range'] = req.headers.range;
  // ?from=<byte>: sirve la película desde ese punto (saltos en el navegador)
  var from = parseInt(url.parse(req.url, true).query.from, 10);
  if (from > 0) headers['Range'] = 'bytes=' + from + '-';
  headers['Host'] = target.hostname;
  var opts = {
    hostname: target.hostname,
    port: target.port || (target.protocol === 'http:' ? 80 : 443),
    path: target.path, method: 'GET', headers: headers, timeout: 15000,
    // Varios hosts del portal apuntan a CacheFly u otros CDN cuyo certificado
    // SSL es para *.cachefly.net, no para el nombre apuntado — Node rechaza
    // sin esto. Solo para dev local.
    rejectUnauthorized: false
  };
  console.log('[stream] ' + target.hostname + target.path + ' (range=' + (req.headers.range || 'none') + ')');
  var upstream = mod.request(opts, function (ur) {
    var h = { 'Access-Control-Allow-Origin': '*' };
    ['content-type','content-length','content-range','accept-ranges'].forEach(function (k) {
      if (ur.headers[k]) h[k] = ur.headers[k];
    });
    res.writeHead(ur.statusCode, h);
    ur.pipe(res);
  });
  upstream.on('error', function (e) { fail(res, e); });
  upstream.on('timeout', function () { upstream.destroy(new Error('timeout')); });
  res.on('close', function () { upstream.destroy(); });
  upstream.end();
}

var server = http.createServer(function (req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, apk, apkVer, spkgVer, X-Request-Trace, X-Client-Meta'
    });
    res.end();
    return;
  }
  var u = url.parse(req.url).pathname;
  if (u === '/magis-proxy') return proxyPortal(req, res);
  if (u === '/stream-token') return stashStream(req, res);
  var m = u.match(/^\/stream\/([a-z0-9]+)$/);
  if (m) return pipeStream(req, res, m[1]);
  sendStatic(req, res);
});

server.listen(PORT, function () {
  console.log('[faro-tv] dev server escuchando en http://localhost:' + PORT);
  console.log('[faro-tv] proxy Magis en http://localhost:' + PORT + '/magis-proxy?host=<host>&path=<path>');
});

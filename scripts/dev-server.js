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
    upstream.on('error', function (e) { res.writeHead(502); res.end(JSON.stringify({ error: e.message })); });
    upstream.on('timeout', function () { upstream.destroy(); res.writeHead(504); res.end('timeout'); });
    upstream.write(body);
    upstream.end();
  });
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
  sendStatic(req, res);
});

server.listen(PORT, function () {
  console.log('[faro-tv] dev server escuchando en http://localhost:' + PORT);
  console.log('[faro-tv] proxy Magis en http://localhost:' + PORT + '/magis-proxy?host=<host>&path=<path>');
});

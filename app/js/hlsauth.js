/* Cargador de HLS para TV en vivo del portal.
   La lista (.m3u8) necesita un Content-Auth firmado que caduca a los ~30-70 s,
   así que se vuelve a firmar en CADA carga de la lista. Los segmentos no llevan
   cabecera (su firma va en la URL).
   - En el TV las cabeceras van directas (Tizen con <access origin="*"> no pide CORS).
   - En localhost el navegador no deja poner cabeceras cross-origin, así que se
     pasa por el proxy, que las aplica del lado del servidor. */
(function (root) {
  'use strict';

  // base === null → TV (directo); '' o 'http://…' → por el proxy (dev / LAN).
  function proxyBase() {
    try {
      if (window.tizen || (window.webapis && window.webapis.avplay)) { return null; }
      var custom = localStorage.getItem('faro.magis.proxy');
      if (custom && /^https?:\/\//.test(custom)) { return custom.replace(/\/+$/, ''); }
      return location.protocol === 'file:' ? 'http://localhost:8123' : '';
    } catch (e) { return null; }
  }

  // stream: { cdns:[{host,authBase}], license } (de Magis.resolveLive)
  function makeLoader(stream) {
    function headersFor(url) {
      // Solo la lista necesita firma; se busca el CDN por el host de la URL.
      if (!/\.m3u8(\?|$)/.test(url)) { return null; }
      var host = url.replace(/^https?:\/\//, '').split('/')[0];
      var cdn = null;
      for (var i = 0; i < stream.cdns.length; i++) { if (stream.cdns[i].host === host) { cdn = stream.cdns[i]; break; } }
      cdn = cdn || stream.cdns[0];
      return { 'Content-Auth': window.Magis.liveContentAuth(cdn.authBase), 'Content-License': stream.license };
    }

    function Loader(config) {
      this.config = config;
      this.stats = { aborted: false, loaded: 0, total: 0, retry: 0, chunkCount: 0, bwEstimate: 0,
        loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 } };
    }

    Loader.prototype.destroy = function () { this.abort(); };
    Loader.prototype.abort = function () {
      this.stats.aborted = true;
      if (this._getToken) { this._getToken.onreadystatechange = null; try { this._getToken.abort(); } catch (e) {} }
      if (this._xhr) { this._xhr.onreadystatechange = null; try { this._xhr.abort(); } catch (e) {} }
    };

    Loader.prototype.load = function (context, config, callbacks) {
      var self = this;
      this.context = context;
      this.config = config;
      this.callbacks = callbacks;
      this.stats.loading.start = performance.now();
      var headers = headersFor(context.url);
      var base = proxyBase();

      if (base === null) {
        this._send(context.url, headers);              // TV: directo con cabeceras
      } else {
        this._viaToken(base, context.url, headers || {}); // dev/LAN: todo por el proxy
      }
    };

    // Pide un token efímero al proxy con las cabeceras recién firmadas y carga /stream/<token>.
    Loader.prototype._viaToken = function (base, url, headers) {
      var self = this;
      var x = this._getToken = new XMLHttpRequest();
      x.open('POST', base + '/stream-token', true);
      x.setRequestHeader('Content-Type', 'application/json');
      x.onreadystatechange = function () {
        if (x.readyState !== 4) { return; }
        self._getToken = null;
        if (self.stats.aborted) { return; }
        try { self._send(base + JSON.parse(x.responseText).playUrl, null); }
        catch (e) { self._fail(0, 'stream-token: ' + e.message); }
      };
      x.onerror = function () { if (!self.stats.aborted) { self._fail(0, 'stream-token caído'); } };
      x.send(JSON.stringify({ url: url, headers: headers }));
    };

    Loader.prototype._send = function (url, headers) {
      var self = this;
      var ctx = this.context;
      var stats = this.stats;
      var x = this._xhr = new XMLHttpRequest();
      x.open('GET', url, true);
      x.responseType = ctx.responseType;
      var k;
      if (headers) { for (k in headers) { try { x.setRequestHeader(k, headers[k]); } catch (e) {} } }
      if (ctx.rangeEnd) { x.setRequestHeader('Range', 'bytes=' + ctx.rangeStart + '-' + (ctx.rangeEnd - 1)); }
      x.onreadystatechange = function () {
        if (self.stats.aborted || x.readyState < 2) { return; }
        if (stats.loading.first === 0) { stats.loading.first = Math.max(performance.now(), stats.loading.start); }
        if (x.readyState !== 4) { return; }
        self._xhr = null;
        var status = x.status;
        if (status >= 200 && status < 300) {
          stats.loading.end = Math.max(performance.now(), stats.loading.first);
          var data = ctx.responseType === 'arraybuffer' ? x.response : x.responseText;
          stats.loaded = stats.total = ctx.responseType === 'arraybuffer' ? data.byteLength : data.length;
          self.callbacks.onSuccess({ url: x.responseURL || url, data: data }, stats, ctx, x);
        } else {
          self._retryOrFail(status, 'HTTP ' + status);
        }
      };
      x.onerror = function () { self._retryOrFail(0, 'error de red'); };
      x.ontimeout = function () { if (self.callbacks.onTimeout) { self.callbacks.onTimeout(stats, ctx, x); } };
      if (this.config.timeout) { x.timeout = this.config.timeout; }
      x.send();
    };

    // La lista caduca: ante un rechazo se reintenta con una firma nueva.
    Loader.prototype._retryOrFail = function (status, text) {
      var ctx = this.context;
      if (!this.stats.aborted && this.stats.retry < (this.config.maxRetry || 4) && /\.m3u8(\?|$)/.test(ctx.url)) {
        this.stats.retry += 1;
        var self = this;
        setTimeout(function () { if (!self.stats.aborted) { self.load(ctx, self.config, self.callbacks); } }, this.config.retryDelay || 800);
        return;
      }
      this._fail(status, text);
    };

    Loader.prototype._fail = function (code, text) {
      this.callbacks.onError({ code: code, text: text }, this.context, this._xhr || null, this.stats);
    };

    return Loader;
  }

  root.HlsAuth = { makeLoader: makeLoader, proxyBase: proxyBase };
}(typeof window !== 'undefined' ? window : this));

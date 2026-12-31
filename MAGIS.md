# Portal Magis — cómo funciona la conexión

El catálogo VOD se conecta al portal Magis (protocolo portalCore con 3DES).
El portal **valida el header `User-Agent`** (debe ser `okhttp/3.12.12`): si
recibe cualquier otro responde `portal200001 版本已停止使用` ("versión
descontinuada") — mensaje engañoso: es el código genérico de rechazo.

En un browser o en el webview de Tizen, `XMLHttpRequest.setRequestHeader`
**no permite setear `User-Agent`** (es forbidden header del WHATWG fetch
spec). Por eso las requests directas desde la app fallan siempre, aunque los
otros headers y el cifrado 3DES estén correctos.

Solución: todas las requests al portal pasan por un **proxy Node.js** que
corre fuera del browser e inyecta el User-Agent correcto. Está implementado
en [scripts/dev-server.js](scripts/dev-server.js) y expone la ruta
`/magis-proxy?host=<host>&path=<path>`.

## Desarrollo local

```bash
node scripts/dev-server.js
```

Abre http://localhost:8123/. La app detecta `hostname === 'localhost'` y
encamina automáticamente por `/magis-proxy`.

## En el TV Samsung (Tizen)

El webview de Tizen no permite setear `User-Agent`, y AVPlay devuelve
`PLAYER_ERROR_CONNECTION_FAILED` cuando va directo al CDN (varios hosts
apuntan a CacheFly u otros, con cert `*.cachefly.net` que no coincide con
el nombre apuntado — AVPlay valida TLS estricto y rechaza).

**Solución recomendada — proxy en la LAN**:

1. Deja corriendo `node scripts/dev-server.js` en un equipo de la LAN
   (Mac, Raspberry Pi, mini-PC). El server escucha en todas las interfaces
   del puerto 8123.

2. Abre la app en el TV, abre el inspector remoto desde Chrome
   (`chrome://inspect`) y en la consola:
   ```javascript
   localStorage.setItem('faro.magis.proxy', 'http://192.168.x.y:8123')
   ```
   Cambia `192.168.x.y` por la IP del equipo donde corre el proxy.

3. Reinicia la app. Tanto las requests al portal como el stream del VOD
   pasarán por el proxy: el proxy inyecta `User-Agent: okhttp/3.12.12`
   (para el portal) y `Ranger/4.9.4-17294ac0` + `Content-Auth` +
   `Content-License` (para el stream del CDN), e ignora la verificación
   TLS para los hosts que apuntan a CDNs compartidos.

Alternativas (no implementadas):
- **Tizen Native Service**: servicio en C++ equivalente al que XUPER
  tiene en webOS (`com.webosflux.xuptertv.fidelity.service`).
- **Ejecutable local**: empaquetar un binario proxy dentro del .wgt y
  arrancarlo desde el webview — Tizen lo permite con privilegios de
  partner. Fuera del alcance de este proyecto.

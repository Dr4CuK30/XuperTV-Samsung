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

El webview de Tizen tampoco permite setear User-Agent. Hay tres opciones:

1. **Proxy en la LAN** (recomendado): deja corriendo `node
   scripts/dev-server.js` en un equipo accesible desde el TV (Mac, Raspberry
   Pi, mini-PC) y setea en la app, desde la consola del inspector:
   ```javascript
   localStorage.setItem('faro.magis.proxy', 'http://192.168.x.y:8123')
   ```
   Reiniciar la app. Todas las requests al portal pasarán por ese host.

2. **Tizen Native Service** (no implementado): escribir un servicio en C++
   que haga las requests reales con el User-Agent correcto y exponga una
   API al webview. Equivale a lo que XUPER hace en webOS con un servicio
   Node.js.

3. **Sin proxy** (modo directo): la app intenta ir directa al portal con
   los hosts rotatorios y DoH para saltar DNS blocking. El cifrado y los
   demás headers están correctos, pero el portal rechazará por User-Agent.
   Útil solo para diagnóstico.

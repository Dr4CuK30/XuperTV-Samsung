# Xuper Samsung by Dr4CuK30

Reproductor de video para televisores Samsung (Tizen). Incluye películas abiertas y permite agregar tus propias listas M3U.

- Se maneja completo con el control remoto.
- Reproduce HLS, MPEG-TS y MP4 con AVPlay, el reproductor nativo de Samsung.
- HTML, CSS y JavaScript, sin dependencias.
- Interfaz inspirada en el diseño del port de XuperTV para webOS (tema oscuro con acento rojo, pestañas superiores, TV en vivo con vista previa y favoritos). El contenido sale únicamente de las listas M3U que tú agregues y del catálogo abierto incluido.

> **Estado:** probado en navegador. La reproducción con AVPlay todavía no se ha verificado en un televisor real. Si la pruebas, abre un *issue* con tu modelo y el resultado.

## Instalación en la TV

### Qué necesitas

- Un televisor Samsung con Tizen 3.0 o superior (modelos de 2017 en adelante).
- Un computador con Windows, macOS o Linux, en la **misma red** que la TV.
- Una cuenta Samsung gratuita, para crear el certificado.

### 1. Descarga el proyecto

En esta página, pulsa **Code > Download ZIP** y descomprímelo. También puedes clonarlo con Git.

### 2. Instala Tizen Studio

1. Descárgalo de [developer.tizen.org](https://developer.tizen.org/development/tizen-studio/download) e instálalo.
2. Abre **Package Manager** y, en **Extension SDK**, instala:
   - **TV Extensions**
   - **Samsung Certificate Extension**

### 3. Activa Developer Mode en la TV

1. Busca la IP de tu **computador**:
   - Windows: ejecuta `ipconfig`.
   - macOS: Ajustes del Sistema > Red.
   - Linux: ejecuta `hostname -I`.
2. En la TV, abre **Apps**. En algunos modelos hay que entrar también a su configuración (el engranaje).
3. Escribe `12345` con el control o con el teclado numérico en pantalla.
4. Pon **Developer mode** en **On**, escribe la IP de tu computador y pulsa **OK**.
5. Reinicia la TV: mantén pulsado el botón de encendido del control hasta que se apague y vuelva a encender.

Al abrir **Apps** de nuevo debe aparecer "Develop Mode" en la parte superior.

### 4. Conecta la TV

1. Busca la IP de la **TV** en Configuración > General > Red > Estado de red > Config. IP.
2. En Tizen Studio abre **Tools > Device Manager**.
3. Pulsa **Remote Device Manager** y luego **+**. Escribe un nombre y la IP de la TV; deja el puerto `26101`.
4. Activa la conexión. Si la TV pide permiso, acéptalo.

### 5. Crea el certificado

Samsung solo permite instalar apps firmadas para tu televisor.

1. Con la TV conectada, abre **Tools > Certificate Manager** y pulsa **+**.
2. Elige **Samsung** (no *Tizen*) y luego **TV**.
3. Ponle un nombre al perfil, por ejemplo `faro`.
4. Crea el certificado de autor e inicia sesión con tu cuenta Samsung.
5. Crea el certificado de distribuidor. El **DUID** de la TV debe aparecer solo; si no aparece, en Device Manager haz clic derecho sobre la TV y elige **DUID**.

Guarda una copia del certificado y su contraseña: los necesitas para actualizar la app sin desinstalarla.

### 6. Instala la app

Abre una terminal **dentro de la carpeta del proyecto**.

Primero, haz que la terminal encuentre las herramientas. En macOS o Linux:

```bash
export PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH"
```

En Windows (PowerShell):

```powershell
$env:Path += ";C:\tizen-studio\tools;C:\tizen-studio\tools\ide\bin"
```

Conéctate a la TV, cambiando la IP por la suya:

```bash
sdb connect 192.168.1.50
```

Mira el nombre de la TV, que es la última columna:

```bash
sdb devices
```

Empaqueta la app con tu perfil de certificado (aquí, `faro`):

```bash
tizen package -t wgt -s faro -o dist -- app
```

Instálala, cambiando `NOMBRE_TV` por el nombre que viste. Si el archivo creado en `dist` se llama distinto, usa ese nombre:

```bash
tizen install -n "Xuper Samsung by Dr4CuK30.wgt" -t NOMBRE_TV -- dist
```

Ábrela:

```bash
tizen run -p FaroTV0001.FaroTV -t NOMBRE_TV
```

Xuper Samsung queda en **Apps**, junto a tus otras aplicaciones.

## Cómo se usa

La barra superior tiene tres pestañas:

- **TV**: vista previa a la izquierda y lista de canales a la derecha. OK sobre un canal lo reproduce en la ventana; OK sobre la ventana lo pasa a pantalla completa. La estrella ☆ de cada fila lo marca como favorito, y las píldoras bajo la ventana filtran por **Todos**, **Favoritos** o categoría.
- **Destacados**: tarjetas grandes y estanterías por categoría; OK reproduce a pantalla completa.
- **Listas M3U**: agregar y quitar listas.

| Botón | En los menús | Durante el video |
|---|---|---|
| Flechas ◀ ▶ | Mover | Saltar 10 segundos |
| Flechas ▲ ▼ | Mover | Canal anterior / siguiente |
| OK | Abrir | Pausar o continuar |
| Volver | Volver a TV / salir | Volver al menú |

**Para agregar una lista M3U:** entra a **Listas M3U**, escribe la URL y pulsa **Agregar lista**. En esa misma pantalla puedes quitarla.

Agrega solo listas cuyo contenido tengas derecho a ver. El proyecto no incluye ni recomienda listas de terceros.

## Problemas frecuentes

| Problema | Solución |
|---|---|
| La TV no conecta | Revisa que ambos equipos estén en la misma red y que la IP en Developer Mode sea la del computador. Reinicia la TV. |
| Dejó de conectar después de unos días | Probablemente cambió la IP del computador. Actualízala en Developer Mode. |
| Error de certificado o firma al instalar | El perfil debe ser **Samsung**, no *Tizen*, e incluir el DUID de esa TV. |
| Error de autor distinto al actualizar | Desinstala la app de la TV y vuelve a instalarla. |
| `tizen` o `sdb` no se reconocen | Repite el primer comando del paso 6. Si instalaste Tizen Studio en otra carpeta, ajusta la ruta. |
| "No se pudo reproducir" | Prueba con "Sintel, tráiler (MP4)". Si ese funciona, el problema es el stream. |
| La lista no carga | Comprueba que la URL abra en un navegador y empiece por `http://` o `https://`. |

## Desarrollo

Para probarla en el navegador necesitas Python 3 o Node:

```bash
python3 -m http.server 8123 --directory app
```

```bash
node tools/serve.js 8123
```

Abre <http://localhost:8123>. Las flechas, Enter y Escape hacen de control remoto. Algunos navegadores no reproducen HLS, y una lista M3U solo carga si su servidor permite CORS; en la TV esa restricción no aplica.

Las pruebas necesitan Node.js 18 o superior:

```bash
node --test tests/
```

| Ruta | Función |
|---|---|
| `app/config.xml` | Manifiesto Tizen: identificador y permisos |
| `app/js/platform.js` | Teclas del control y salida |
| `app/js/navigation.js` | Movimiento del foco |
| `app/js/player.js` | AVPlay en la TV, `<video>` en el navegador |
| `app/js/m3u.js` | Lector de listas M3U |
| `app/js/sources.js` | Catálogo incluido, listas del usuario y favoritos |
| `app/js/app.js` | Pestañas, pantallas y eventos |
| `app/data/open-catalog.js` | Películas abiertas y streams de prueba |
| `tools/serve.js` | Servidor estático para probar en el navegador |

El código usa JavaScript ES5 para funcionar en los televisores más antiguos.

### Diferencias entre webOS y Tizen

| Tema | webOS (LG) | Tizen (Samsung) |
|---|---|---|
| Paquete | `appinfo.json`, `.ipk` | `config.xml`, `.wgt` firmado para cada TV |
| Botón Volver | código 461 | código 10009 |
| Teclas multimedia | llegan directamente | requieren `tvinputdevice.registerKey` |
| Video | `<video>` | AVPlay, detrás de la interfaz, en coordenadas 1920x1080 |

## Licencia

El código está bajo licencia [MIT](LICENSE). Los videos del catálogo no forman parte del repositorio: se reproducen desde sus servidores y conservan sus propias licencias.

Proyecto independiente, sin relación con Samsung ni LG.

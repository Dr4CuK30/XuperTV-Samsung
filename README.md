# Xuper Samsung by Dr4CuK30

App para televisores **Samsung (Tizen)** que reproduce el catálogo del portal **Magis / XuperTV**: películas y series (VOD) y canales de **TV en vivo**. Es un *port* a Samsung Tizen del proyecto [XUPER-HYDRA-PORT-WEBOS](https://github.com/cristianco7/XUPER-HYDRA-PORT-WEBOS) (hecho para webOS/LG).

- Se maneja completo con el **control remoto** y está pensada para ser **accesible** (texto grande opcional, foco bien visible, interfaz simple).
- Tema oscuro con acento rojo y **menú lateral**: Catálogo, TV en vivo, Favoritos, Ajustes.
- HTML, CSS y JavaScript ES5. Las únicas librerías incluidas son de reproducción/cifrado (hls.js, mpegts.js, CryptoJS).

> **Estado: beta (`v1.0.0-beta.1`).** Catálogo, reproducción, saltos y TV en vivo están probados en el navegador y con un simulador del reproductor de Samsung. La reproducción real en un televisor depende del modelo y de la velocidad de internet.

> **Aviso.** La app se conecta a un portal de terceros (XuperTV/Magis) que no es propio ni cuenta con licencia conocida. Este repositorio es privado y de uso personal/investigativo; el contenido puede dejar de funcionar en cualquier momento. Úsalo bajo tu responsabilidad.

## Cómo funciona por dentro

El portal fue hecho para una app Android. Para hablar con él desde el TV/navegador hay dos retos, resueltos así:

- **Catálogo y datos** (`portalCore`, cifrado 3DES): peticiones firmadas al portal.
- **Películas** (MPEG-TS): se reproducen con **mpegts.js**; como el archivo no declara duración, se calcula por sus marcas de tiempo, lo que permite **adelantar/retroceder**, elegir **idioma** y **subtítulos**.
- **TV en vivo** (HLS): la lista `.m3u8` lleva una firma que **caduca a los ~30-70 s**, así que se reproduce con **hls.js** usando un cargador propio que **la vuelve a firmar en cada carga**.
- **En el TV** las peticiones van directas (Tizen con `<access origin="*">` lo permite).
- **En el PC** el navegador bloquea esas peticiones (CORS, cabecera `User-Agent`, TLS), así que pasan por un **proxy local** (`scripts/dev-server.js`) que las reenvía. La app detecta si corre en el TV o en un navegador y elige el camino solo.

## Instalación en la TV

### Qué necesitas

- Un televisor Samsung con Tizen 3.0 o superior (modelos de 2017 en adelante).
- Un computador con Windows, macOS o Linux, en la **misma red** que la TV.
- Una cuenta Samsung gratuita, para crear el certificado.

### Opción rápida: el instalador del release

Descarga `Xuper Samsung by Dr4CuK30.wgt` de la pestaña **Releases** e instálalo con Tizen Studio (`tizen install`) o la extensión de VS Code. Igual necesitas Developer Mode y un certificado (pasos 2–5).

### 1. Descarga el proyecto

En esta página, pulsa **Code > Download ZIP** y descomprímelo, o clónalo con Git.

### 2. Instala Tizen Studio

1. Descárgalo de [developer.tizen.org](https://developer.tizen.org/development/tizen-studio/download) e instálalo.
2. Abre **Package Manager** y, en **Extension SDK**, instala **TV Extensions** y **Samsung Certificate Extension**.

### 3. Activa Developer Mode en la TV

1. Busca la IP de tu **computador** (Windows: `ipconfig`; macOS: Ajustes > Red; Linux: `hostname -I`).
2. En la TV abre **Apps** y escribe `12345` con el control.
3. Pon **Developer mode** en **On**, escribe la IP del computador y pulsa **OK**.
4. Reinicia la TV (mantén el botón de encendido hasta que se apague y vuelva).

### 4. Conecta la TV

1. Busca la IP de la **TV** en Configuración > General > Red > Estado de red > Config. IP.
2. En Tizen Studio abre **Tools > Device Manager > Remote Device Manager**, pulsa **+**, escribe la IP de la TV y deja el puerto `26101`. Activa la conexión.

### 5. Crea el certificado

Samsung solo instala apps firmadas para tu televisor.

1. Con la TV conectada, abre **Tools > Certificate Manager > +**.
2. Elige **Samsung** (no *Tizen*) y luego **TV**.
3. Ponle un nombre al perfil, por ejemplo `xuper`.
4. Crea el certificado de autor (inicia sesión con tu cuenta Samsung) y el de distribuidor (el **DUID** de la TV debe aparecer solo).

Guarda el certificado y su contraseña: los necesitas para actualizar la app sin desinstalarla.

### 6. Empaqueta e instala

Abre una terminal **dentro de la carpeta del proyecto** y deja las herramientas a mano.

macOS/Linux:

```bash
export PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH"
```

Windows (PowerShell):

```powershell
$env:Path += ";C:\tizen-studio\tools;C:\tizen-studio\tools\ide\bin"
```

Conéctate a la TV (cambia la IP) y mira su nombre:

```bash
sdb connect 192.168.1.50
```

```bash
sdb devices
```

Empaqueta con tu perfil (aquí, `xuper`) e instala (cambia `NOMBRE_TV` por el de `sdb devices`):

```bash
tizen package -t wgt -s xuper -o dist -- app
```

```bash
tizen install -n "Xuper Samsung by Dr4CuK30.wgt" -t NOMBRE_TV -- dist
```

```bash
tizen run -p FaroTV0001.FaroTV -t NOMBRE_TV
```

Queda en **Apps**, junto a tus otras aplicaciones.

## Cómo se usa

El menú lateral tiene cuatro secciones:

- **Catálogo**: películas y series del portal. Busca arriba, filtra por categoría (Destacado, Películas, Series, Anime, Infantil, Gratis) y abre un título para ver su ficha y reproducir.
- **TV en vivo**: vista previa a la izquierda y canales a la derecha. OK sobre un canal lo reproduce; OK sobre la vista previa lo pasa a pantalla completa. Las píldoras filtran por **Todos**, **Favoritos** o categoría del portal. La estrella ☆ marca favoritos.
- **Favoritos**: tus canales marcados.
- **Ajustes**: tamaño de texto y borrar favoritos.

| Botón | En los menús | Película | TV en vivo (pantalla completa) |
|---|---|---|---|
| ◀ ▶ | Mover | Retroceder / adelantar | — |
| ▲ ▼ | Mover | Más opciones / barra | Canal anterior / siguiente |
| OK | Abrir | Pausar o seguir | Pausar o seguir |
| Volver | Volver / salir | Salir | Salir |

En la película, abajo hay botones para **idioma**, **subtítulos**, **resolución** y volver al inicio.

## Desarrollo (probar en el PC)

Necesitas **Node.js 18+**. La app **no** funciona abriendo el archivo directamente ni con un servidor estático simple: el portal necesita el **proxy** que trae el servidor de desarrollo.

```bash
node scripts/dev-server.js
```

Abre **<http://localhost:8123>**. Las flechas, Enter y Escape hacen de control remoto.

- Para apuntar a un proxy en otra máquina (p. ej. probar con un TV en la LAN), define en el navegador: `localStorage.setItem('faro.magis.proxy', 'http://IP:8123')`.
- Detalle del protocolo del portal y del proxy en [`MAGIS.md`](MAGIS.md).

Pruebas:

```bash
node --test tests/
```

### Estructura

| Ruta | Función |
|---|---|
| `app/config.xml` | Manifiesto Tizen: identificador, icono y permisos |
| `app/index.html` · `app/css/style.css` | Interfaz (menú lateral, pantallas) |
| `app/js/platform.js` · `navigation.js` | Teclas del control y movimiento del foco |
| `app/js/magis.js` | Cliente del portal: sesión, catálogo, búsqueda, resolver VOD y TV en vivo |
| `app/js/md5.js` · `crypto-des.js` · `cryptojs.js` | Firmas y cifrado 3DES del portal |
| `app/js/player.js` | AVPlay (TV) y `<video>` (navegador); elige el reproductor según el contenido |
| `app/js/movie.js` | Controles de película (barra, idioma, subtítulos, resolución) |
| `app/js/tsprobe.js` · `tsloader.js` · `mpegts.js` | Duración y reproducción de MPEG-TS, con saltos |
| `app/js/hls.js` · `hlsauth.js` | TV en vivo (HLS) con re-firma de la lista |
| `app/js/subtitles.js` | Subtítulos SRT/VTT dibujados por la app |
| `app/js/posters.js` | Carga de carátulas priorizando lo visible |
| `app/js/app.js` | Pestañas, pantallas y eventos |
| `scripts/dev-server.js` | Servidor estático + proxy para probar en el PC |

El código usa JavaScript ES5 para funcionar en los televisores más antiguos.

## Licencia

Código bajo licencia [MIT](LICENSE). El contenido del portal no forma parte del repositorio y conserva sus propias condiciones.

Proyecto independiente, sin relación con Samsung, LG ni XuperTV.

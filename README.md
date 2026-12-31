<div align="center">

# Xuper Samsung

**Catálogo de películas, series y TV en vivo del portal Magis / XuperTV, para televisores Samsung.**

Port a Samsung **Tizen** del proyecto [XUPER-HYDRA-PORT-WEBOS](https://github.com/cristianco7/XUPER-HYDRA-PORT-WEBOS) (hecho para LG webOS). Se maneja con el control remoto y está pensado para ser accesible.

![Samsung Tizen](https://img.shields.io/badge/Samsung-Tizen%203.0+-1428A0?style=flat-square&logo=samsung&logoColor=white)
![Render](https://img.shields.io/badge/render-1920×1080-0b7285?style=flat-square)
![Port de](https://img.shields.io/badge/port%20de-XUPER%20webOS-c91923?style=flat-square)
![Versión](https://img.shields.io/badge/versión-v1.0.0--beta.1-e0a020?style=flat-square)
![Licencia](https://img.shields.io/badge/licencia-MIT-2ea44f?style=flat-square)

[Qué es](#qué-es-esto) · [Capturas](#capturas) · [Funcionalidades](#funcionalidades) · [Instalación](#instalación-en-el-televisor) · [Arquitectura](#cómo-funciona-por-dentro) · [Desarrollo](#desarrollo-local) · [Problemas](#problemas-frecuentes)

</div>

![TV en vivo](docs/screenshots/destacados.jpg)

---

## Qué es esto

Una app para televisores Samsung que reproduce el catálogo del portal **Magis / XuperTV**: películas y series bajo demanda y canales de **TV en vivo**. La interfaz imita el diseño del port de XuperTV para webOS (barra superior con módulos, tema oscuro con acento rojo) y está adaptada a Samsung Tizen.

|  |  |
|---|---|
| **Plataforma** | Samsung Tizen 3.0+ (modelos de 2017 en adelante) |
| **Contenido** | Portal Magis/XuperTV: VOD (películas, series, kids, anime) y TV en vivo |
| **Reproductor** | AVPlay (nativo Samsung), con mpegts.js y hls.js en el navegador |
| **Tecnología** | HTML + CSS + JavaScript ES5, sin framework |
| **Control** | Totalmente por control remoto (D-pad), con foco visible |

> **Aviso.** Se conecta a un portal de terceros (XuperTV/Magis) que no es propio ni cuenta con licencia conocida. Repositorio privado, de uso personal/investigativo; el contenido puede dejar de funcionar en cualquier momento. Úsalo bajo tu responsabilidad.

## Estado actual

| Área | Estado |
|---|---|
| Catálogo VOD (películas, series, kids, anime, gratis) | ✅ Funciona |
| Búsqueda | ✅ Funciona |
| Reproducción de películas con saltos, idioma y subtítulos | ✅ Funciona (probado en navegador y simulador) |
| TV en vivo (HLS con re-firma de la lista) | ✅ Funciona (probado en navegador) |
| Favoritos y tamaño de texto | ✅ Funciona |
| Reproducción real en un televisor Samsung | ❌ Depende del modelo y de la velocidad de internet |

## Capturas

| Destacados | Películas |
|---|---|
| ![Destacados](docs/screenshots/destacados.jpg) | ![Películas](docs/screenshots/peliculas.jpg) |

| Series | TV en vivo |
|---|---|
| ![Series](docs/screenshots/series.jpg) | ![TV en vivo](docs/screenshots/tv.jpg) |

| Ficha de película | Serie: temporadas y episodios |
|---|---|
| ![Detalle](docs/screenshots/detalle.jpg) | ![Serie](docs/screenshots/serie.jpg) |

| Búsqueda | Ajustes |
|---|---|
| ![Búsqueda](docs/screenshots/busqueda.jpg) | ![Ajustes](docs/screenshots/ajustes.jpg) |

## Funcionalidades

- **Barra superior por módulos:** TV en vivo · Destacados · Películas · Series · Kids · Anime · Gratis · Favoritos.
- **Catálogo** organizado en filas por categoría, con carátulas y calificación; carga priorizando lo que está en pantalla y recuerda lo visto entre sesiones.
- **Ficha del título** con sinopsis y datos.
- **Series** con navegador de **temporadas y episodios**: elige la temporada arriba y el episodio en la lista.
- **Reproductor de películas** con barra de avance, saltar adelante/atrás, **idioma**, **subtítulos** y **resolución**.
- **TV en vivo** con vista previa grande, lista de canales con logo, categorías del portal y favoritos.
- **Búsqueda** de películas y series.
- **Accesibilidad:** tamaño de texto ajustable y foco grande y visible.
- Barra con **búsqueda**, **ajustes**, **estado de conexión** y **hora**.

## Cómo funciona por dentro

El portal fue hecho para una app Android; para hablar con él desde el TV/navegador hay varios retos, resueltos así:

```
  Barra superior (TV · Destacados · Películas · Series · … · Buscar · Ajustes)
            │
            ▼
  app.js ──► magis.js  ── portalCore (3DES) ──► Portal Magis/XuperTV
            │                                     │
            │                                     ├─ VOD (MPEG-TS)  ─► mpegts.js + tsprobe (duración y saltos)
            │                                     └─ TV en vivo (HLS) ─► hls.js + hlsauth (re-firma la lista)
            ▼
  player.js ──► AVPlay (en el TV)  /  <video> (en el navegador)
```

- **Catálogo y datos:** peticiones firmadas con 3DES al portal (`portalCore`).
- **Películas (MPEG-TS):** como el archivo no declara duración, se calcula por sus marcas de tiempo, lo que permite adelantar/retroceder y elegir idioma y subtítulos.
- **TV en vivo (HLS):** la lista `.m3u8` lleva una firma que caduca a los ~30-70 s; un cargador propio la **vuelve a firmar en cada carga**.
- **En el TV** las peticiones van directas (`<access origin="*">` de Tizen lo permite). **En el navegador** pasan por un proxy local (`scripts/dev-server.js`), porque el navegador bloquea esas peticiones (CORS, `User-Agent`, TLS). La app detecta solo dónde corre.

Más detalle del protocolo en [`MAGIS.md`](MAGIS.md).

## Instalación en el televisor

### La forma fácil

Descarga `Xuper Samsung by Dr4CuK30.wgt` de la pestaña **[Releases](../../releases)** e instálalo con Tizen Studio o la extensión de VS Code. Necesitas Developer Mode y un certificado Samsung (ver abajo).

### Instalación manual

**Requisitos:** televisor Samsung Tizen 3.0+, un computador en la misma red, cuenta Samsung y [Tizen Studio](https://developer.tizen.org/development/tizen-studio/download) con **TV Extensions** y **Samsung Certificate Extension**.

**1. Activa Developer Mode en la TV** — en **Apps** escribe `12345`, ponlo en **On**, escribe la IP del computador y reinicia la TV.

**2. Crea un certificado** — en *Certificate Manager* crea un perfil **Samsung → TV** con el DUID de tu televisor.

**3. Empaqueta e instala** (cambia `NOMBRE_TV` por el de `sdb devices`):

```bash
export PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH"
sdb connect 192.168.1.50
tizen package -t wgt -s TU_PERFIL -o dist -- app
tizen install -n "Xuper Samsung by Dr4CuK30.wgt" -t NOMBRE_TV -- dist
tizen run -p FaroTV0001.FaroTV -t NOMBRE_TV
```

Queda en **Apps**, junto a tus otras aplicaciones.

## Desarrollo local

Necesitas **Node.js 18+**. La app no funciona abriendo el archivo directo ni con un servidor estático simple: el portal necesita el **proxy** del servidor de desarrollo.

```bash
node scripts/dev-server.js
```

Abre **<http://localhost:8123>**. Flechas, Enter y Escape hacen de control remoto. Para apuntar a un proxy en otra máquina (LAN/TV): `localStorage.setItem('faro.magis.proxy', 'http://IP:8123')`.

Pruebas:

```bash
node --test tests/
```

## Estructura del repositorio

```
app/
├─ config.xml              Manifiesto Tizen (id, icono, permisos)
├─ index.html · css/       Interfaz (barra superior, pantallas)
├─ icon.png                Icono (calavera pixel art)
├─ js/
│  ├─ magis.js             Cliente del portal (sesión, catálogo, VOD, TV en vivo)
│  ├─ md5·crypto-des·cryptojs   Firmas y cifrado 3DES
│  ├─ player.js            AVPlay (TV) y <video> (navegador)
│  ├─ movie.js             Controles de película (avance, idioma, subtítulos)
│  ├─ tsprobe·tsloader·mpegts   MPEG-TS con saltos
│  ├─ hls·hlsauth          TV en vivo (HLS) con re-firma
│  ├─ subtitles·posters·navigation·platform
│  └─ app.js               Barra superior, pantallas y eventos
└─ data/open-catalog.js
scripts/dev-server.js       Servidor estático + proxy para probar en el PC
tests/                      Pruebas (node --test)
```

El código usa JavaScript ES5 para funcionar en los televisores más antiguos.

## Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| En el PC no carga nada | Ábrela con `node scripts/dev-server.js` en `http://localhost:8123`, no como archivo. |
| La TV no conecta | Mismo Wi-Fi y la IP de Developer Mode debe ser la del computador. Reinicia la TV. |
| Error de certificado al instalar | El perfil debe ser **Samsung** (no *Tizen*) y con el DUID de esa TV. |
| La TV en vivo corta (“Cargando”) | Un canal pesa ~2,75 Mbps; depende de la velocidad de internet del TV. Prueba un canal "HD" en vez de "FHD" o acerca el TV al router. |

## Aviso legal y licencia

- **Código:** licencia [MIT](LICENSE).
- **Contenido:** no forma parte del repositorio; se reproduce desde el portal y conserva sus propias condiciones.
- Proyecto **independiente**, sin relación con Samsung, LG ni XuperTV.

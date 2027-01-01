# VisorTube

[![Linux](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml/badge.svg)](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml)
[![MIT](https://img.shields.io/badge/license-MIT-55e0ba)](LICENSE)

VisorTube es una aplicación de escritorio en [Blood](https://github.com/anomalyco/blood) y GTK 4 para explorar vídeos, canales y listas de YouTube. Elige entre [mpv](https://mpv.io) y el reproductor oficial de YouTube. Disponible en español e inglés.

[Descargar](https://github.com/sephirothteo/VisorTube/releases/latest) · [English](#english)

## Uso

- Escribe una consulta o pega un enlace a un vídeo, un canal o una lista. Navega en páginas de hasta 20 resultados. También se admiten vídeos cortos y directos.
- Elige **Iniciar sesión** para entrar en Google desde el navegador. **Cambiar cuenta** abre el selector de YouTube. **Mi canal** abre la pestaña personal de la cuenta activa, donde puedes pulsar **Ver canal**.
- Abre tus suscripciones, listas, historial, vídeos favoritos y pendientes desde la portada. El menú incluye la gestión de suscripciones, YouTube Studio, tus vídeos, la subida de vídeos, música y ajustes de privacidad.
- **mpv** reproduce sin cuenta. **YouTube** usa el perfil del navegador para ver, comentar o guardar vídeos. El icono de ventana de cada resultado abre solo ese vídeo en YouTube y el de persona busca más vídeos del canal cuando hay un identificador disponible.

| Atajo | Acción |
| --- | --- |
| Ctrl+L | Seleccionar el texto de búsqueda |
| Intro | Buscar o abrir el vídeo seleccionado |
| Flecha abajo | Pasar del buscador a los resultados |
| Ctrl+Intro | Abrir la consulta o el resultado enfocado en YouTube |
| Ctrl+1 / Ctrl+2 | Elegir mpv o YouTube |
| Ctrl+S / Ctrl+M / Ctrl+H | Abrir suscripciones, perfil o historial |
| Alt+Inicio | Volver a la portada |
| Esc | Cancelar la búsqueda |
| Ctrl+Q | Cerrar VisorTube |

## Instalación

Se necesita Linux de 64 bits, un escritorio Wayland o X11, GTK 4.8 o posterior y libsoup 3. Para las funciones de cuenta instala un navegador. Para las búsquedas y la reproducción local instala mpv y una versión reciente de [yt-dlp](https://github.com/yt-dlp/yt-dlp). Para YouTube, usa también un motor JavaScript compatible con yt-dlp, como Deno.

En Arch Linux o CachyOS puedes instalar las dependencias con Pacman.

```sh
sudo pacman -S --needed gtk4 libsoup3 mpv yt-dlp deno
```

### Usar el binario de Linux x86-64

Descarga `visortube-linux-x86_64.tar.gz` y `SHA256SUMS` en la misma carpeta desde [Releases](https://github.com/sephirothteo/VisorTube/releases/latest). En Linux ARM64 sustituye `x86_64` por `arm64` en estos pasos.

```sh
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf visortube-linux-x86_64.tar.gz
cd visortube-linux-x86_64
install -Dm755 visortube "$HOME/.local/bin/visortube"
install -Dm644 data/visortube.desktop "$HOME/.local/share/applications/visortube.desktop"
install -Dm644 data/visortube.svg "$HOME/.local/share/icons/hicolor/scalable/apps/visortube.svg"
```

La sesión de escritorio debe incluir `~/.local/bin` en `PATH`. Abre **VisorTube** desde el menú de aplicaciones o ejecuta `~/.local/bin/visortube`.

### Compilar desde el código fuente

Usa [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28), Clang, Python 3, Make y los archivos de desarrollo de GTK 4 y libsoup 3. En Debian o Ubuntu los paquetes de desarrollo se llaman `libgtk-4-dev` y `libsoup-3.0-dev`.

```sh
git clone https://github.com/sephirothteo/VisorTube.git
cd VisorTube
make
make install
```

Puedes indicar la ruta del compilador con `make BLOOD=/ruta/al/compilador/blood`. El destino predeterminado es `~/.local`. El Makefile admite `PREFIX` y `DESTDIR`. Para retirar los tres archivos instalados, ejecuta `make uninstall` desde el código fuente con el mismo prefijo.

## Privacidad y límites

La sesión de Google pertenece al navegador. VisorTube no lee contraseñas ni cookies y no copia datos de tu cuenta. Los accesos personales abren el sitio oficial. En navegadores compatibles con Chromium se usa una ventana de aplicación. El inicio de sesión y el cambio de cuenta muestran la barra de direcciones. El historial y los permisos de YouTube se gestionan allí.

Las consultas públicas usan yt-dlp. Las miniaturas se solicitan a `i.ytimg.com`. VisorTube no guarda el historial de búsqueda ni de reproducción. Guarda solo la elección del reproductor en `visortube/player.ini` dentro de la carpeta de configuración del usuario. Los vídeos que requieren una cuenta pueden fallar en mpv. Pulsa **Ver en YouTube** para abrirlos en el navegador.

```sh
visortube "astronomía para principiantes"
visortube --open subscriptions
visortube --open studio
VISORTUBE_BROWSER=firefox visortube
VISORTUBE_THUMBNAILS=0 visortube
VISORTUBE_LANG=en visortube
```

## Pruebas

`make check` comprueba el código y el lanzador de escritorio. `make test` ejecuta las pruebas en la máquina virtual de Blood y en código nativo. `make test-ui` abre un escritorio aislado con Xvfb y comprueba búsquedas, cancelación, manejo de errores y reproducción simulada. También verifica el cambio de reproductor entre sesiones y los accesos de cuenta con un navegador simulado. Las pruebas usan datos locales y no contactan con YouTube.

El entorno de pruebas necesita `desktop-file-utils`, Bash, D-Bus, Xvfb, xauth y xdotool. El [flujo de integración continua](.github/workflows/linux.yml) muestra cómo reproducirlo en Ubuntu.

## English

VisorTube is a desktop app built with Blood and GTK 4. Search public videos, browse channels and playlists, and play results with mpv or YouTube. Sign in and switch accounts through your browser. The library buttons open your real subscriptions, history, Watch Later, liked videos and channel on YouTube. **My channel** opens the You tab. Select **View channel** there.

The browser manages your Google session. VisorTube never imports cookies or passwords. It saves only the player choice. Public searches use yt-dlp. Thumbnails come from `i.ytimg.com` unless you set `VISORTUBE_THUMBNAILS=0`.

[Download the latest release](https://github.com/sephirothteo/VisorTube/releases/latest). Linux builds require GTK 4.8+, libsoup 3, a browser for account features, and a recent yt-dlp with a supported JavaScript runtime and mpv for native search and playback. To build from source, install Blood 0.0.28, Clang, Python 3, Make and the GTK 4 and libsoup 3 development packages. Run `make && make install` and ensure `~/.local/bin` is on your desktop session’s `PATH`. Run `make uninstall` to remove it.

Use `VISORTUBE_LANG=en` or `VISORTUBE_LANG=es` to override the UI language. Run `visortube --help` for keyboard shortcuts and account actions.

[MIT](LICENSE)

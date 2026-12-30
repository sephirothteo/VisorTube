# VisorTube

[![Linux](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml/badge.svg)](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml)
[![MIT](https://img.shields.io/badge/license-MIT-55e0ba)](LICENSE)

Un cliente de YouTube para Linux escrito en [Blood](https://github.com/anomalyco/blood), con GTK 4 y [mpv](https://mpv.io). Escribe una búsqueda, elige un resultado o pega un enlace para reproducirlo en una ventana de mpv. La interfaz está disponible en español e inglés.

[Descargar para Linux](https://github.com/sephirothteo/VisorTube/releases/latest) · [English](#english)

## Uso

- Busca hasta 20 vídeos por consulta. Cada resultado muestra el título, el canal y, cuando están disponibles, la miniatura y la duración.
- Abre enlaces de YouTube, Shorts, directos y enlaces cortos de `youtu.be`. El cliente abre el vídeo desde el principio y descarta los parámetros de seguimiento.
- Pulsa el icono de copia de una fila para llevar el enlace al portapapeles.
- Usa los controles de mpv para pausar, avanzar, cambiar los subtítulos y entrar en pantalla completa.

| Atajo | Acción |
| --- | --- |
| Ctrl+L | Seleccionar el texto de búsqueda |
| Intro | Buscar o abrir el vídeo seleccionado |
| Flecha abajo | Pasar del buscador a los resultados |
| Esc | Cancelar la búsqueda |
| Ctrl+Q | Cerrar VisorTube |

## Instalación

Se necesita Linux de 64 bits, un escritorio Wayland o X11, GTK 4.8 o posterior, libsoup 3, mpv y una versión reciente de [yt-dlp](https://github.com/yt-dlp/yt-dlp). Para YouTube, usa también un motor JavaScript compatible con yt-dlp, como Deno.

En Arch Linux o CachyOS puedes instalar las dependencias con Pacman.

```sh
sudo pacman -S --needed gtk4 libsoup3 mpv yt-dlp deno
```

### Usar el binario de Linux x86-64

Descarga `visortube-linux-x86_64.tar.gz` y `SHA256SUMS` en la misma carpeta desde [Releases](https://github.com/sephirothteo/VisorTube/releases/latest). El binario necesita glibc 2.34 o posterior.

```sh
sha256sum --check SHA256SUMS
tar -xzf visortube-linux-x86_64.tar.gz
cd visortube-linux-x86_64
install -Dm755 visortube "$HOME/.local/bin/visortube"
install -Dm644 data/visortube.desktop "$HOME/.local/share/applications/visortube.desktop"
install -Dm644 data/visortube.svg "$HOME/.local/share/icons/hicolor/scalable/apps/visortube.svg"
```

La sesión de escritorio debe incluir `~/.local/bin` en `PATH`. Abre **VisorTube** desde el menú de aplicaciones o ejecuta `~/.local/bin/visortube`.

### Compilar desde el código fuente

Usa [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28), Clang, Make y los archivos de desarrollo de GTK 4 y libsoup 3. En Debian o Ubuntu los paquetes de desarrollo se llaman `libgtk-4-dev` y `libsoup-3.0-dev`.

```sh
git clone https://github.com/sephirothteo/VisorTube.git
cd VisorTube
make
make install
```

Puedes indicar la ruta del compilador con `make BLOOD=/ruta/al/compilador/blood`. El destino predeterminado es `~/.local`. El Makefile admite `PREFIX` y `DESTDIR`. Para retirar los tres archivos instalados, ejecuta `make uninstall` desde el código fuente con el mismo prefijo.

## Privacidad y límites

VisorTube no guarda búsquedas, historial de reproducción ni miniaturas en una base de datos. Las consultas se envían a YouTube mediante yt-dlp. Las miniaturas se solicitan directamente a `i.ytimg.com`. mpv recibe únicamente un enlace de vídeo reconstruido a partir del identificador validado. La aplicación no solicita contraseñas ni importa cookies del navegador. Se ejecutan los procesos sin un intérprete de órdenes y con la configuración personal de mpv y yt-dlp desactivada.

No incluye inicio de sesión, suscripciones, listas de reproducción ni importación desde FreeTube. Algunos vídeos exigen una cuenta o tienen restricciones de disponibilidad. Si la reproducción falla, comprueba `mpv --version` y `yt-dlp --version` y actualiza yt-dlp con tu gestor de paquetes.

```sh
visortube "astronomía para principiantes"
VISORTUBE_THUMBNAILS=0 visortube
VISORTUBE_LANG=en visortube
```

## Pruebas

`make check` comprueba el código y el lanzador de escritorio. `make test` ejecuta las pruebas en la máquina virtual de Blood y en código nativo. `make test-ui` abre un escritorio aislado con Xvfb y comprueba búsquedas, cancelación, manejo de errores y reproducción simulada. Las pruebas usan datos locales y no contactan con YouTube.

El entorno de pruebas necesita `desktop-file-utils`, Bash, D-Bus, Xvfb, xauth y xdotool. El [flujo de integración continua](.github/workflows/linux.yml) muestra cómo reproducirlo en Ubuntu.

## English

VisorTube is a small Linux desktop client written in Blood. Search YouTube or paste a video URL, then open a result in mpv. It uses GTK 4, libsoup 3 and yt-dlp. It has no account system, subscriptions or persistent watch history. Queries go to YouTube and thumbnail requests go to `i.ytimg.com`. Set `VISORTUBE_THUMBNAILS=0` to skip thumbnail requests.

Download the [Linux x86-64 release](https://github.com/sephirothteo/VisorTube/releases/latest), verify `SHA256SUMS`, extract it and run `./visortube`. You need GTK 4.8+, libsoup 3, glibc 2.34+, mpv and a recent yt-dlp with a supported JavaScript runtime. To build from source, install Blood 0.0.28, Clang, Make and the GTK 4 and libsoup 3 development packages. Run `make && make install` and ensure your desktop session has `~/.local/bin` in its `PATH`. Use `make uninstall` to remove it.

The UI follows the desktop language. Override it with `VISORTUBE_LANG=en` or `VISORTUBE_LANG=es`. Press Ctrl+L to search, Down to focus results, Enter to play, Esc to cancel and Ctrl+Q to quit.

[MIT](LICENSE)

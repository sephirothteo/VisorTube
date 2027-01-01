# VisorTube

[![Linux](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml/badge.svg)](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml)
[![MIT](https://img.shields.io/badge/license-MIT-ff7040)](LICENSE)

Search YouTube, explore channels and playlists, and choose where to watch. VisorTube is built with [Blood](https://github.com/anomalyco/blood) and GTK 4. It supports English and Spanish.

[Download the latest release](https://github.com/sephirothteo/VisorTube/releases/latest) · [Keyboard shortcuts](#keyboard-shortcuts) · [Build from source](#build-from-source)

![VisorTube cover art featuring a listener wearing headphones at sunset](data/cover.jpg)

## Watch a video

Type a search or paste a YouTube video, channel or playlist link. Browse up to 20 results per page. Each row has a copy button and an option to open the video on YouTube. When channel information is available, the profile button shows more from that channel.

Choose **mpv** for local playback without an account. Choose **YouTube** to watch with your browser profile, leave comments or save a video. VisorTube remembers the player you select.

## Use your YouTube account

Select **Sign in** to open Google in your browser. Use **Switch account** to choose a different account or channel. Personal views open on the official YouTube site. Chromium-based browsers can display them in a dedicated window.

- Open **Subscriptions**, **Playlists**, **Watch later**, **Liked videos** and **History** from the library.
- Select **My channel** to open the **You** tab, then **View channel** to see your public page.
- Use the menu for subscription management, uploads, YouTube Studio, live streams, Music, notifications and privacy settings.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl+L | Select the search field |
| Enter | Search or play the selected video |
| Down | Move from the search field to the first result |
| Ctrl+Enter | Open the current search or selected video on YouTube |
| Ctrl+1 / Ctrl+2 | Choose mpv or YouTube |
| Ctrl+S / Ctrl+M / Ctrl+H | Open subscriptions, your profile or history |
| Alt+Home | Return to the library |
| Esc | Cancel the current search |
| Ctrl+Q | Quit VisorTube |

## Install on Linux

You need GTK 4.8 or later, libsoup 3 and a graphical session. Use a browser for account features. For public search and local playback, install a recent [yt-dlp](https://github.com/yt-dlp/yt-dlp), a supported JavaScript runtime such as Deno, and [mpv](https://mpv.io).

On Arch Linux or CachyOS, run the following command.

```sh
sudo pacman -S --needed gtk4 libsoup3 mpv yt-dlp deno
```

Download the archive for your CPU and `SHA256SUMS` from [Releases](https://github.com/sephirothteo/VisorTube/releases/latest). Open a terminal in the download folder. For ARM64, change `x86_64` to `arm64`.

```sh
archive=visortube-linux-x86_64
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf "$archive.tar.gz"
cd "$archive"
install -Dm755 visortube "$HOME/.local/bin/visortube"
install -Dm644 data/visortube.desktop "$HOME/.local/share/applications/visortube.desktop"
install -Dm644 data/visortube.svg "$HOME/.local/share/icons/hicolor/scalable/apps/visortube.svg"
```

Make sure your desktop session includes `~/.local/bin` in `PATH`. Start VisorTube from the application menu or run `~/.local/bin/visortube`.

## Build from source

Install [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28), Clang, Python 3, Make and the development files for GTK 4 and libsoup 3. On Ubuntu and Debian, use `libgtk-4-dev` and `libsoup-3.0-dev`.

```sh
git clone https://github.com/sephirothteo/VisorTube.git
cd VisorTube
make
make install
```

Use `make BLOOD=/path/to/blood` to select the compiler. The default installation prefix is `~/.local`. The Makefile accepts `PREFIX` and `DESTDIR`. Run `make uninstall` with the same prefix to remove the installed files.

## Command line

```sh
visortube "night photography"
visortube --open subscriptions
visortube --open studio
VISORTUBE_BROWSER=firefox visortube
VISORTUBE_THUMBNAILS=0 visortube
VISORTUBE_LANG=en visortube
visortube --help
```

## Privacy

Your browser handles the Google sign-in and stores the session. VisorTube never imports cookies or passwords. It saves the player choice in `visortube/player.ini` in the user configuration directory. It does not keep a local search or playback history.

Public searches and channel or playlist requests use yt-dlp. Thumbnails come from `i.ytimg.com`. The local player receives a canonical video URL. Videos that require a signed-in account may fail in mpv. Use **Watch on YouTube** to open those in your browser. YouTube and browser history settings apply there.

## Tests

`make check` runs the compiler checks, linter and desktop entry validation. `make test` runs the suite in the Blood VM and as native code. `make test-ui` checks search, cancellation, account links, keyboard controls and player selection across restarts. It uses an isolated X server and local substitutes for the browser, yt-dlp and mpv.

The UI tests require Bash, D-Bus, Xvfb, xauth, xdotool and desktop-file-utils. See [the Linux workflow](.github/workflows/linux.yml) for the full setup.

[MIT license](LICENSE)

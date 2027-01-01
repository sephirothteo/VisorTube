# VisorTube

[![Linux](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml/badge.svg)](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml)
[![MIT](https://img.shields.io/badge/license-MIT-ff7040)](LICENSE)

Search YouTube, explore channels and playlists, and choose where to watch. The GTK 4 desktop app and installable web app share a URL parser written in [Blood](https://github.com/anomalyco/blood). It supports English and Spanish.

[Open the web app](https://sephirothteo.github.io/VisorTube/) · [Download for Linux](https://github.com/sephirothteo/VisorTube/releases/latest) · [Keyboard shortcuts](#keyboard-shortcuts) · [Build from source](#build-from-source)

![VisorTube cover art featuring a listener wearing headphones at sunset](data/cover.jpg)

## Use VisorTube on your device

Open the [web app](https://sephirothteo.github.io/VisorTube/) in a modern browser on Windows, macOS, Linux, ChromeOS, Android or iOS. Use **Install VisorTube** where supported. On an iPhone or iPad, open the site in Safari and use **Share → Add to Home Screen**. You can also use it in a regular browser tab.

Paste a video or playlist link to use the embedded YouTube player, or choose **YouTube** to open links with your browser profile. Searches, channel links and external library shortcuts open on YouTube. The app interface can load offline after the first visit. Videos and account data need an internet connection.

**Connect** uses Google Identity Services when the site operator has registered a Google web client. Grant read-only access to see your channel, subscriptions, uploads, playlists and liked videos. Each tab keeps its own temporary session. In a deployment without a client ID, use the library links to open these pages on YouTube. See [Privacy and terms](https://sephirothteo.github.io/VisorTube/privacy.html).

## Watch a video on Linux

Type a search or paste a YouTube video, channel or playlist link. Browse up to 20 results per page. Each row has a copy button and an option to open the video on YouTube. When channel information is available, the profile button shows more from that channel.

Choose **mpv** for local playback without an account. Choose **YouTube** to watch with your browser profile, leave comments or save a video. VisorTube remembers the player you select.

## Use your browser account on Linux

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

## Build the web app

Install Node.js 22 or later, Make, the same Blood compiler, LLD and `rsvg-convert`. Run `make test-site` and serve `build/site` over HTTPS or localhost. This builds the shared Blood routing code as WebAssembly. The output is static and can live under a subdirectory.

For account access, enable YouTube Data API v3 and register the exact site's origin with a Google OAuth **Web application** client. Set `VISORTUBE_WEB_CLIENT_ID` to its public client ID at build time. Never include client secrets in the web build. During OAuth testing only explicitly authorized testers can connect.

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

Your browser handles Google account selection. The web app stores only language, playback preferences, player consent and static files on the device. It keeps temporary Google access in memory. VisorTube never imports cookies or passwords. It saves the player choice in `visortube/player.ini` in the user configuration directory. It does not keep a local search or playback history.

Public searches and channel or playlist requests use yt-dlp. Thumbnails come from `i.ytimg.com`. The local player receives a canonical video URL. Videos that require a signed-in account may fail in mpv. Use **Watch on YouTube** to open those in your browser. YouTube and browser history settings apply there.

## Tests

`make check` runs the compiler checks, linter and desktop entry validation. `make test` runs the suite in the Blood VM and as native code. `make test-ui` checks search, cancellation, account links, keyboard controls and player selection across restarts. It uses an isolated X server and local substitutes for the browser, yt-dlp and mpv.

The web tests in `make test-browser` use Playwright with Chromium, Firefox and WebKit. They use simulated Google consent and YouTube API responses. No Google account is required.

The desktop UI tests require Bash, D-Bus, Xvfb, xauth, xdotool and desktop-file-utils. See [the Linux workflow](.github/workflows/linux.yml) for the full setup.

[MIT license](LICENSE)

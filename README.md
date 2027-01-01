# VisorTube

[![Linux](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml/badge.svg)](https://github.com/sephirothteo/VisorTube/actions/workflows/linux.yml)
[![MIT](https://img.shields.io/badge/license-MIT-ff7040)](LICENSE)

Search YouTube, explore channels and playlists, and choose where to watch. The GTK 4 desktop app and installable web app share a URL parser written in [Blood](https://github.com/anomalyco/blood). It supports English and Spanish.

[Open the web app](https://sephirothteo.github.io/VisorTube/) · [Download for Linux](https://github.com/sephirothteo/VisorTube/releases/latest) · [Keyboard shortcuts](#keyboard-shortcuts) · [Build from source](#build-from-source)

![VisorTube cover art featuring a listener wearing headphones at sunset](data/cover.jpg)

## Use VisorTube on your device

Open the [web app](https://sephirothteo.github.io/VisorTube/) in a modern browser on Windows, macOS, Linux, ChromeOS, Android or iOS. Use **Install VisorTube** where supported. On an iPhone or iPad, open the site in Safari and use **Share → Add to Home Screen**. You can also use it in a regular browser tab.

Paste a video link to use the embedded YouTube player, or choose **YouTube** to open links with your browser profile. With an account connected, you can search inside VisorTube, open playlists and browse uploads from your subscriptions. Without a connection to Google, searches and library shortcuts open on YouTube. The app interface can load offline after the first visit. Videos and account data need an internet connection.

## Connect your YouTube account

**Google access is in testing.** Only accounts listed as testers in the configured Google Cloud project can connect. Everyone can use VisorTube without connecting an account.

1. Select **Connect → Continue with Google**. On Linux, **Ctrl+G** opens the same controls.
2. Select your test account in the Google window and allow read-only access to YouTube.
3. Return to VisorTube. Your subscription videos open automatically, newest first. Choose **Library** or press **Ctrl+M** on Linux to reach other account views.

**Videos** combines the public uploads available through the YouTube API. Each card shows the channel and the publication time in your time zone. **Channels** opens the list of creators. The first load can take longer with many subscriptions. VisorTube keeps loaded pages in memory for the session. Choose **Refresh** to check for new videos. An unavailable channel is flagged in the summary so you can still watch the others.

**On Linux**, leave **Stay signed in on this device** checked when connecting. The app saves a Google refresh token in your desktop keyring and opens your subscriptions each time you launch it. If you used an older version, connect once to grant offline access. An explicit shortcut such as `--open channel` still takes you to the requested view. If the keyring is unavailable, the footer indicates a temporary session. Uncheck the option before connecting on a shared device.

Google [expires refresh tokens after seven days](https://developers.google.com/identity/protocols/oauth2#expiration) for external testing projects that request YouTube access. Reconnect if that happens. A connection failure keeps the saved session so you can retry.

**On the web**, Google access lasts for the current tab until it expires or the page reloads. Enable the startup shortcut to go straight to **Open my subscriptions with Google** on your next visit. The [Google token flow](https://developers.google.com/identity/oauth2/web/guides/use-token-model) starts when you press the button.

Choose your channel name to switch accounts, sign out locally or revoke access across devices. **Sign out of VisorTube** removes the saved session on Linux or the startup shortcut on the web. It leaves your browser signed in to YouTube.

Watch Later, history, uploads to YouTube, comments and subscription management open on the official site. VisorTube cannot publish, like, subscribe or edit your channel. See [Privacy and terms](https://sephirothteo.github.io/VisorTube/privacy.html).

## Watch a video on Linux

Type a search or paste a YouTube video, channel or playlist link. While connected, VisorTube uses the YouTube Data API for browsing and opens the official player in your browser. The browser may have a different active YouTube profile.

Without a connected account you can choose **mpv** for local playback or **YouTube** for browser playback. VisorTube remembers that choice. Public search shows up to 20 results per page with buttons to copy links, open videos on YouTube and browse channels.

### Configure a desktop OAuth client

The Linux app uses [Google's installed app flow](https://developers.google.com/identity/protocols/oauth2/native-app) with PKCE and a temporary loopback address. It requests only `https://www.googleapis.com/auth/youtube.readonly`. A public desktop client ID is included. If Google requires the client secret or you prefer your own project, enable YouTube Data API v3, add your account as a tester and create an OAuth client of type **Desktop app**. Save its downloaded JSON as `$XDG_CONFIG_HOME/visortube/google-desktop.json` (normally `~/.config/visortube/google-desktop.json`). Keep the directory private and set the file permissions to `600`. The app reads the `installed` client ID and secret from that file and uses fixed Google endpoints. Never commit or share the file.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl+L | Select the search field |
| Enter | Search or play the selected video |
| Down | Move from the search field to the first result |
| Ctrl+Enter | Open the current search or selected video on YouTube |
| Ctrl+G | Connect, switch accounts or sign out |
| Ctrl+1 / Ctrl+2 | Choose mpv or YouTube while disconnected |
| Ctrl+S / Ctrl+M / Ctrl+H | Open subscription videos, your profile or history |
| Ctrl+Shift+S / Ctrl+R | List subscribed channels or refresh subscription videos while connected |
| Alt+Home | Return to the library |
| Esc | Cancel a request or return to the library |
| Ctrl+Q | Quit VisorTube |

## Install on Linux

You need GTK 4.8 or later, libsoup 3, libsecret and a graphical session. Use a browser to connect your account. Saving a session requires an unlocked desktop keyring that supports the Secret Service API. For public search and local playback, install a recent [yt-dlp](https://github.com/yt-dlp/yt-dlp), a supported JavaScript runtime such as Deno, and [mpv](https://mpv.io).

On Arch Linux or CachyOS, run the following command.

```sh
sudo pacman -S --needed gtk4 libsoup3 libsecret mpv yt-dlp deno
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

Install [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28), Clang, Python 3, Make and the development files for GTK 4, libsoup 3 and libsecret. On Ubuntu and Debian, use `libgtk-4-dev`, `libsoup-3.0-dev` and `libsecret-1-dev`.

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
visortube --open login
visortube --open subscriptions
visortube --open studio
VISORTUBE_BROWSER=firefox visortube
VISORTUBE_THUMBNAILS=0 visortube
VISORTUBE_LANG=en visortube
visortube --help
```

## Privacy

Your browser handles Google account selection. The web app stores only language, playback preferences, player consent, the startup shortcut preference and static files on the device. Both clients keep access tokens and account data in memory. For a saved Linux session the keyring holds the refresh token. The settings directory only gets a random reference in a `session-*` file. VisorTube never imports cookies or passwords. It saves the player choice in `visortube/player.ini` in the user configuration directory. It does not keep a local search or playback history.

Offline account access is unavailable. On Linux, public searches and channel or playlist requests made without a connected account use yt-dlp. Thumbnails come from `i.ytimg.com`. The local player receives a canonical video URL. Videos that require a signed-in account may fail in mpv. Use **Watch on YouTube** to open those in your browser. YouTube and browser history settings apply there.

## Tests

`make check` runs the compiler checks, linter and desktop entry validation. `make test` runs the suite in the Blood VM and as native code. `make test-ui` checks search, cancellation, the browser callback, account views, keyring storage, automatic sign-in, token rotation, expiry, sign-out, revocation, keyboard controls and player selection across restarts. It uses an isolated X server and local substitutes for Google, YouTube, the browser, yt-dlp and mpv.

The web tests in `make test-browser` use Playwright with Chromium, Firefox and WebKit. They use simulated Google consent and YouTube API responses. No Google account is required.

The desktop UI tests require Bash, D-Bus, Xvfb, xauth, xdotool, desktop-file-utils, gnome-keyring and libsecret-tools. Tests create a private bus and a disposable keyring. See [the Linux workflow](.github/workflows/linux.yml) for the full setup.

[MIT license](LICENSE)

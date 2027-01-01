#!/usr/bin/env bash
# Launch only on an isolated X server. No network, user history or real player.
set -euo pipefail
export VT_BIN
VT_BIN=$(realpath "${1:-build/visortube}")
export VT_TMP
VT_TMP=$(mktemp -d)
trap 'rm -rf -- "$VT_TMP"' EXIT
mkdir -p "$VT_TMP/bin" "$VT_TMP/home"
cat > "$VT_TMP/bin/yt-dlp" <<'STUB'
#!/usr/bin/env bash
set -eu
printf '%s\n' "$@" > "$VT_TMP/search"
case "${!#}" in
  *slow) echo $$ > "$VT_TMP/slow"; exec sleep 20 ;;
  *error) exit 1 ;;
  *partial)
    printf '%s\n' '{"id":"xYz_2345678","title":"Available video"}' '{"id":"incomplete"'
    exit 1 ;;
esac
printf '%s\n' '{"id":"Ab12_CD-ef3","title":"A & B","channel":"Año","duration_string":"1:05"}'
printf '%s\n' '{"id":"0123456789x","title":"Second row","live_status":"is_live"}'
STUB
cat > "$VT_TMP/bin/mpv" <<'STUB'
#!/usr/bin/env bash
set -eu
printf '%s\n' "$@" > "$VT_TMP/args"
printf '%s\n' "${!#}" >> "$VT_TMP/played"
STUB
cat > "$VT_TMP/bin/brave" <<'STUB'
#!/usr/bin/env bash
set -eu
test "$#" = 1 || exit 3
printf '%s\n' "$1" >> "$VT_TMP/web"
STUB
chmod +x "$VT_TMP/bin/yt-dlp" "$VT_TMP/bin/mpv" "$VT_TMP/bin/brave"
export VISORTUBE_BROWSER=brave
export PATH="$VT_TMP/bin:$PATH" HOME="$VT_TMP/home"
export XDG_CONFIG_HOME="$HOME/.config" XDG_DATA_HOME="$HOME/.local/share"
export XDG_CACHE_HOME="$HOME/.cache" XDG_RUNTIME_DIR="$VT_TMP/run"
mkdir -m 700 "$XDG_RUNTIME_DIR"
export VISORTUBE_LANG=es VISORTUBE_THUMBNAILS=0 GDK_BACKEND=x11 GSK_RENDERER=cairo GTK_A11Y=none
export LIBGL_ALWAYS_SOFTWARE=1 GDK_SCALE=1 LANG=C.UTF-8
export __EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/egl_vendor.d/50_mesa.json
unset WAYLAND_DISPLAY DBUS_SESSION_BUS_ADDRESS
timeout 55s dbus-run-session -- xvfb-run -a -s '-screen 0 1280x800x24 -extension GLX -nolisten tcp' bash -s <<'TEST'
set -euo pipefail
wait_for() {
    for _ in {1..120}; do
        if "$@" 2>/dev/null; then return; fi
        sleep 0.05
    done
    echo "Timed out waiting for $*" >&2
    return 1
}
enter() {
    xdotool key ctrl+l
    xdotool type --delay 6 -- "$1"
    xdotool key Return
}
start_window() {
    "$VT_BIN" "$@" >> "$VT_TMP/log" 2>&1 & app=$!
    id=$(timeout 8s xdotool search --sync --onlyvisible --name '^VisorTube$' | head -1)
    xdotool windowfocus "$id"
    sleep 0.3
}
trap 'cat "$VT_TMP/log"; if test -n "${app:-}"; then kill "$app" 2>/dev/null || true; fi' EXIT
# Opening the account controls must never silently open a YouTube sign-in URL.
start_window --open login
test ! -e "$VT_TMP/web"
xdotool key Return
wait_for grep -q '^https://accounts.google.com/o/oauth2/v2/auth?' "$VT_TMP/web"
python3 - "$VT_TMP/web" <<'PYTHON'
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from http.client import HTTPConnection

args = parse_qs(urlsplit(Path(sys.argv[1]).read_text().strip()).query)
assert args["scope"] == ["https://www.googleapis.com/auth/youtube.readonly"]
assert args["code_challenge_method"] == ["S256"]
assert len(args["state"][0]) == len(args["code_challenge"][0]) == 43
assert "client_secret" not in args and "code_verifier" not in args
uri = urlsplit(args["redirect_uri"][0])
assert uri.scheme == "http" and uri.hostname == "127.0.0.1" and uri.port
for state, expected in [("unrelated", 400), (args["state"][0], 200)]:
    conn = HTTPConnection(uri.hostname, uri.port, timeout=4)
    conn.request("GET", "/?" + urlencode({"state": state, "error": "access_denied"}))
    res = conn.getresponse()
    assert res.status == expected and res.getheader("Cache-Control") == "no-store"
    assert state.encode() not in res.read()
    conn.close()
PYTHON
xdotool key ctrl+q
wait "$app"
app=
"$VT_BIN" --open switch
wait_for grep -qFx 'https://www.youtube.com/channel_switcher' "$VT_TMP/web"
"$VT_BIN" --open studio
wait_for grep -qFx -- '--app=https://studio.youtube.com/' "$VT_TMP/web"
if "$VT_BIN" --open 'https://example.org/' 2>/dev/null; then exit 1; fi
if VISORTUBE_BROWSER='brave --guest' "$VT_BIN" --open home 2>/dev/null; then exit 1; fi
test "$(wc -l < "$VT_TMP/web")" -eq 3
start_window
xdotool key ctrl+s ctrl+m ctrl+h
wait_for grep -qFx -- '--app=https://www.youtube.com/feed/subscriptions' "$VT_TMP/web"
wait_for grep -qFx -- '--app=https://www.youtube.com/feed/you' "$VT_TMP/web"
wait_for grep -qFx -- '--app=https://www.youtube.com/feed/history' "$VT_TMP/web"
xdotool key ctrl+l
xdotool type --delay 8 -- 'garden & sky'
xdotool key ctrl+Return
wait_for grep -qFx -- '--app=https://www.youtube.com/results?search_query=garden%20%26%20sky' "$VT_TMP/web"
enter 'https://www.youtube.com/playlist?list=WL'
wait_for grep -qFx -- '--app=https://www.youtube.com/playlist?list=WL' "$VT_TMP/web"
enter 'https://example.org/invalid'
sleep 0.15
test ! -e "$VT_TMP/played"
test ! -e "$VT_TMP/search"
enter 'slow'
wait_for test -s "$VT_TMP/slow"
xdotool key Escape
wait_for test ! -e "/proc/$(cat "$VT_TMP/slow")"
enter 'error'
wait_for grep -q '^ytsearch20:error$' "$VT_TMP/search"
enter 'space & sky'
wait_for grep -q '^ytsearch20:space & sky$' "$VT_TMP/search"
sleep 0.4
xdotool key Down Return
wait_for grep -qFx 'https://www.youtube.com/watch?v=Ab12_CD-ef3' "$VT_TMP/played"
grep -qFx -- '--' "$VT_TMP/args"
enter 'partial'
wait_for grep -q '^ytsearch20:partial$' "$VT_TMP/search"
sleep 0.4
xdotool key Down Return
wait_for grep -qFx 'https://www.youtube.com/watch?v=xYz_2345678' "$VT_TMP/played"
enter 'https://youtu.be/0123456789x?t=20'
wait_for grep -qFx 'https://www.youtube.com/watch?v=0123456789x' "$VT_TMP/played"
test "$(wc -l < "$VT_TMP/played")" -eq 3
enter 'https://www.youtube.com/@Example/videos'
wait_for grep -qFx 'https://www.youtube.com/@Example/videos' "$VT_TMP/search"
enter 'https://www.youtube.com/playlist?list=PL0x_s9-abcA01234&index=10'
wait_for grep -qFx 'https://www.youtube.com/playlist?list=PL0x_s9-abcA01234' "$VT_TMP/search"
sleep .35
xdotool key Down ctrl+Return
wait_for grep -qFx -- '--app=https://www.youtube.com/watch?v=Ab12_CD-ef3' "$VT_TMP/web"
xdotool key alt+Home ctrl+2
wait_for grep -qFx 'YouTube=true' "$XDG_CONFIG_HOME/visortube/player.ini"
xdotool key ctrl+q
wait "$app"
app=
start_window
enter 'https://youtu.be/0123456789x'
wait_for grep -qFx -- '--app=https://www.youtube.com/watch?v=0123456789x' "$VT_TMP/web"
test "$(wc -l < "$VT_TMP/played")" -eq 3
xdotool key ctrl+1
wait_for grep -qFx 'YouTube=false' "$XDG_CONFIG_HOME/visortube/player.ini"
xdotool windowsize "$id" 510 460
sleep .2
xdotool windowsize "$id" 988 734
sleep .2
xdotool key ctrl+q
wait "$app"
app=
if grep -E 'CRITICAL|assertion .+ failed|panic|segmentation fault|Theme parser error' "$VT_TMP/log"; then exit 1; fi
echo 'Desktop test passed'
TEST

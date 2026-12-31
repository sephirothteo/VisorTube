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
chmod +x "$VT_TMP/bin/yt-dlp" "$VT_TMP/bin/mpv"
export PATH="$VT_TMP/bin:$PATH" HOME="$VT_TMP/home"
export XDG_CONFIG_HOME="$HOME/.config" XDG_DATA_HOME="$HOME/.local/share"
export XDG_CACHE_HOME="$HOME/.cache" XDG_RUNTIME_DIR="$VT_TMP/run"
mkdir -m 700 "$XDG_RUNTIME_DIR"
export VISORTUBE_LANG=es VISORTUBE_THUMBNAILS=0 GDK_BACKEND=x11 GSK_RENDERER=cairo GTK_A11Y=none
export LIBGL_ALWAYS_SOFTWARE=1 GDK_SCALE=1 LANG=C.UTF-8
export __EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/egl_vendor.d/50_mesa.json
unset WAYLAND_DISPLAY DBUS_SESSION_BUS_ADDRESS
timeout 35s dbus-run-session -- xvfb-run -a -s '-screen 0 1280x800x24 -extension GLX -nolisten tcp' bash -s <<'TEST'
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
"$VT_BIN" > "$VT_TMP/log" 2>&1 & app=$!
trap 'cat "$VT_TMP/log"; kill "$app" 2>/dev/null || true' EXIT
id=$(timeout 8s xdotool search --sync --onlyvisible --name '^VisorTube$' | head -1)
xdotool windowfocus "$id"
sleep 0.3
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
xdotool key ctrl+q
wait "$app"
if grep -E 'CRITICAL|assertion .+ failed|panic|segmentation fault' "$VT_TMP/log"; then exit 1; fi
echo 'Desktop test passed'
TEST

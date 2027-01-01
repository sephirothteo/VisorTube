"""Run a real GTK login against local, synthetic OAuth and YouTube fixtures."""
import base64
import hashlib
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import subprocess as sp
import sys
from tempfile import TemporaryDirectory
import threading
import time
from urllib.parse import parse_qs, urlencode, urlsplit

CLIENT = "101-fixture.apps.googleusercontent.com"
CHANNEL = "UC1234567890123456789012"
UPLOADS = "UU1234567890123456789012"
SCOPE = "https://www.googleapis.com/auth/youtube.readonly"
VIDEO = "ABCdef12345"
EXAMPLE = "PL1234567890"
SECOND = "UCabcdefghijklmnopqrstuv"
OTHER_UPLOADS = "UUabcdefghijklmnopqrstuv"
RECENT = "aaaaaa11111"
EARLIER = "bbbbbb22222"
FRESH = "cccccc33333"
RENEW = "synthetic/refresh+test="
ROTATED = "synthetic/rotated+test="


class FakeAPI(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send_data(self, data, status=200):
        content = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        try:
            assert self.headers["Content-Type"] == "application/x-www-form-urlencoded"
            form = parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode())
            assert "Authorization" not in self.headers
            if self.path == "/revoke":
                assert form == {"token": [self.server.refresh or self.server.bearer]}
                self.send_data({})
                self.server.calls.append(self.path)
                return
            assert self.path == "/token" and form["client_id"] == [CLIENT]
            assert form.get("client_secret") == ["fixture+value"]
            response = {"token_type": "Bearer", "expires_in": 600, "scope": SCOPE}
            if form["grant_type"] == ["refresh_token"]:
                assert set(form) == {"client_id", "client_secret", "grant_type", "refresh_token"}
                assert form["refresh_token"] == [self.server.refresh]
                mode, self.server.renew = self.server.renew, "normal"
                self.server.calls.append("renew")
                if mode == "expired":
                    self.send_data({"error": "invalid_grant"}, 400)
                    return
                if mode == "offline":
                    self.send_data({"error": "temporarily_unavailable"}, 503)
                    return
                if mode == "rotate":
                    response["refresh_token"] = self.server.refresh = ROTATED
                self.server.bearer = "synthetic-renewed-" + str(self.server.calls.count("renew"))
            else:
                assert form["grant_type"] == ["authorization_code"]
                assert form["code"] == ["only/a+test"]
                assert form["redirect_uri"] == self.server.auth["redirect_uri"]
                proof = hashlib.sha256(form["code_verifier"][0].encode("ascii")).digest()
                assert base64.urlsafe_b64encode(proof).decode().rstrip("=") == self.server.auth["code_challenge"][0]
                self.server.bearer = "synthetic"
                self.server.refresh = None
                if self.server.auth["access_type"] == ["offline"] and self.server.issue_refresh:
                    response["refresh_token"] = self.server.refresh = RENEW
                response["expires_in"] = self.server.lifetime
                self.server.calls.append(self.path)
            self.send_data({**response, "access_token": self.server.bearer})
        except Exception as error:
            self.server.errors.append(error)
            self.send_data({}, status=400)

    def do_GET(self):
        try:
            uri = urlsplit(self.path)
            assert uri.path.startswith("/youtube/v3/") and "synthetic" not in self.path
            assert self.headers.get("Authorization") == "Bearer " + self.server.bearer
            assert "Cookie" not in self.headers and "Referer" not in self.headers
            kind = uri.path.split("/")[-1]
            args = parse_qs(uri.query)
            if self.server.expire:
                self.server.expire = False
                self.send_data({}, 401)
                self.server.calls.append("expired")
                return
            if kind == "channels" and args.get("part") == ["contentDetails"]:
                assert set(args["id"][0].split(",")) == {CHANNEL, SECOND}
                assert "uploads" in args["fields"][0]
                self.send_data({"items": [
                    {"id": channel, "contentDetails": {"relatedPlaylists": {"uploads": playlist}}}
                    for channel, playlist in [(SECOND, OTHER_UPLOADS), (CHANNEL, UPLOADS)]
                ]})
                self.server.calls.append("lists")
                return
            if kind == "channels":
                if args.get("mine") == ["true"]:
                    kind = "mine"
                else:
                    assert args.get("id") == [CHANNEL]
                row = {"id": CHANNEL, "snippet": {"title": "Sample Channel", "customUrl": "@sample"},
                       "contentDetails": {"relatedPlaylists": {"uploads": UPLOADS}}}
            elif kind == "subscriptions":
                assert args["mine"] == ["true"] and args["order"] == ["alphabetical"]
                if args.get("pageToken"):
                    assert args["pageToken"] == ["second+/="]
                    kind = "more subscriptions"
                    row = {"snippet": {"title": "Other", "resourceId": {"channelId": SECOND}}}
                else:
                    row = {"snippet": {"title": "Example", "resourceId": {"channelId": CHANNEL}}}
                    self.send_data({"items": [row], "nextPageToken": "second+/="})
                    self.server.calls.append("subscriptions")
                    return
            elif kind == "playlists":
                assert args["mine"] == ["true"]
                row = {"id": EXAMPLE, "snippet": {"title": "My list"}, "contentDetails": {"itemCount": 1}}
            elif kind == "playlistItems" and "contentDetails" in args["part"][0]:
                assert "videoPublishedAt" in args["fields"][0]
                playlist = args["playlistId"][0]
                assert playlist in (UPLOADS, OTHER_UPLOADS)
                if not self.server.resume.is_set():
                    self.server.calls.append("pending")
                    assert self.server.resume.wait(timeout=8)
                    try:
                        self.send_data({"items": []})
                    except (ConnectionResetError, BrokenPipeError):
                        pass  # The subscriber signed out before the request finished.
                    return
                if playlist == UPLOADS:
                    # Later arrival and later playlist insertion, but an older video.
                    time.sleep(.09)
                    kind, video, published = "earlier", EARLIER, "2024-02-01T10:00:00+02:00"
                else:
                    kind, video, published = "recent", RECENT, "2024-02-01T09:00:00Z"
                    if self.server.fresh:
                        video, published = FRESH, "2024-03-01T09:00:00Z"
                row = {"snippet": {"title": kind, "videoOwnerChannelTitle": "Artist",
                                   "publishedAt": "2025-01-01T00:00:00Z" if video == EARLIER else published},
                       "contentDetails": {"videoId": video, "videoPublishedAt": published},
                       "status": {"privacyStatus": "public"}}
            elif kind == "playlistItems":
                assert args["playlistId"][0] in [EXAMPLE, UPLOADS]
                kind = args["playlistId"][0]
                row = {"snippet": {"title": "Video", "resourceId": {"videoId": VIDEO}}}
            elif kind == "videos":
                assert args["myRating"] == ["like"]
                row = {"id": VIDEO, "snippet": {"title": "Liked"}}
            else:
                assert kind == "search" and args["q"] == ["birds & sky"]
                row = {"id": {"videoId": VIDEO}, "snippet": {"title": "Search result"}}
            self.send_data({"items": [row]})
            self.server.calls.append(kind)
        except Exception as error:
            self.server.errors.append(error)
            self.send_data({}, status=400)


def private_test_binary(folder, port):
    # No test endpoints, tokens or redirect overrides in the shipped program.
    for name in ("package.blood", "package.lock", "build/cover.c"):
        dst = folder / name
        dst.parent.mkdir(exist_ok=True)
        shutil.copyfile(name, dst)
    shutil.copytree("src", folder / "src")
    for filename, origin in [("oauth.blood", "https://oauth2.googleapis.com"),
                             ("youtube_api.blood", "https://www.googleapis.com/youtube/v3/")]:
        path = folder / "src" / filename
        source = path.read_text()
        assert origin in source
        path.write_text(source.replace(origin, origin.replace(urlsplit(origin).netloc, f"127.0.0.1:{port}").replace("https:", "http:")))
    compiler = os.path.abspath(shutil.which(os.environ.get("BLOOD", "blood")))
    sp.run([compiler, "build", "--release", "--frozen", "-o", "test-app"], cwd=folder, check=True)


def exercise(root, server):
    # Blood keeps its object cache outside the checkout.
    checkout = root / "checkout"
    checkout.mkdir()
    private_test_binary(checkout, server.server_port)
    fake_config = root / "config" / "visortube"
    fake_config.mkdir(parents=True)
    (fake_config / "google-desktop.json").write_text(json.dumps({
        "installed": {"client_id": CLIENT, "client_secret": "fixture+value"}}))
    (root / "bin").mkdir()
    log = root / "app.log"
    opened = root / "opened"

    for name in ("brave", "yt-dlp", "mpv"):
        cmd = root / "bin" / name
        if name == "brave":
            cmd.write_text('#!/bin/sh\nprintf "%s\\n" "$@" >> "$VT_OPENED"\n')
        else:
            cmd.write_text('#!/bin/sh\ntouch "$VT_UNEXPECTED"\nexit 1\n')
        cmd.chmod(0o700)

    env = {**os.environ, "HOME": str(root / "home"), "XDG_CONFIG_HOME": str(root / "config"),
           "XDG_CACHE_HOME": str(root / "cache"), "XDG_DATA_HOME": str(root / "data"),
           "PATH": str(root / "bin") + ":" + os.environ["PATH"], "VT_OPENED": str(opened),
           "VT_UNEXPECTED": str(root / "unexpected"), "VISORTUBE_BROWSER": "brave", "VISORTUBE_LANG": "es",
           "VISORTUBE_THUMBNAILS": "0", "GDK_BACKEND": "x11", "GDK_SCALE": "1", "GTK_A11Y": "none",
           "GSK_RENDERER": "cairo", "LANG": "C.UTF-8", "NO_PROXY": "127.0.0.1", "no_proxy": "127.0.0.1"}
    env.pop("WAYLAND_DISPLAY", None)
    app = None

    def until(check, label):
        start = time.monotonic()
        while not check():
            if server.errors:
                raise server.errors[0]
            if app.poll() is not None or time.monotonic() - start > 6:
                raise AssertionError((label, server.calls, app.poll()))
            time.sleep(.04)
        time.sleep(.18)

    def called(kind, number=1):
        until(lambda: server.calls.count(kind) == number, kind)

    def x(*args):
        return sp.check_output(["xdotool", *args], text=True, timeout=7).strip()

    def keys(*values):
        x("key", "--delay", "70", *values)

    def enter(value):
        keys("ctrl+l")
        x("type", "--delay", "9", "--", value)
        keys("Return")

    def urls():
        return opened.read_text().splitlines() if opened.exists() else []

    def launch(*args, keyring=True):
        nonlocal app
        if app:
            keys("ctrl+q")
            assert app.wait(timeout=5) == 0
        server.calls.clear()
        with log.open("a") as stream:
            launch_env = env.copy()
            if not keyring:
                launch_env["DBUS_SESSION_BUS_ADDRESS"] = f"unix:path={root}/unavailable"
            app = sp.Popen([str(checkout / "test-app"), *args], env=launch_env, stdout=stream, stderr=stream)
        win = x("search", "--sync", "--onlyvisible", "--name", "^VisorTube$").splitlines()[0]
        x("windowfocus", win)
        time.sleep(.35)

    def marker():
        files = list(fake_config.glob("session-*"))
        assert len(files) == 1
        path = files[0]
        assert path.stat().st_mode & 0o777 == 0o600
        slot = path.read_text()
        assert len(slot) == 43 and "synthetic" not in slot and "Sample" not in slot
        return slot

    def lookup(slot):
        result = sp.run(["secret-tool", "lookup", "application", "VisorTube", "oauth-client", CLIENT,
                         "session-id", slot], capture_output=True, timeout=5)
        assert not result.stderr and result.returncode in (0, 1)
        return result.stdout.decode().rstrip()

    def cleared(slot):
        until(lambda: not list(fake_config.glob("session-*")) and not lookup(slot), "keyring deletion")

    def authorize(remember=True, deny=False):
        count = len(urls())
        if not remember:
            keys("shift+Tab", "space", "Tab")
        keys("Return")
        until(lambda: len(urls()) > count, "browser")
        link = urlsplit(urls()[-1])
        assert link.scheme == "https" and link.hostname == "accounts.google.com"
        auth = server.auth = parse_qs(link.query)
        assert auth["scope"] == [SCOPE] and auth["client_id"] == [CLIENT]
        assert auth["code_challenge_method"] == ["S256"]
        assert auth["access_type"] == (["offline"] if remember else ["online"])
        assert auth["prompt"] == (["consent select_account"] if remember else ["select_account"])
        assert "client_secret" not in auth and "code_verifier" not in auth
        redirect = urlsplit(auth["redirect_uri"][0])
        assert redirect.hostname == "127.0.0.1" and redirect.scheme == "http" and redirect.port
        connection = HTTPConnection("127.0.0.1", redirect.port, timeout=4)
        answer = {"error": "access_denied"} if deny else {"code": "only/a+test"}
        connection.request("GET", "/?" + urlencode({"state": auth["state"][0], **answer}))
        response = connection.getresponse()
        html = response.read()
        assert response.status == 200 and b"VisorTube" in html
        assert b"history.replaceState" in html and b"only/a+test" not in html
        connection.close()

    try:
        launch("--open", "login")
        assert not urls()
        authorize()
        called("mine")
        called("earlier")
        called("recent")
        called("more subscriptions")
        keys("ctrl+l", "Down", "Return")
        until(lambda: urls()[-1].endswith("watch?v=" + RECENT), "newest upload first")
        keys("ctrl+l", "Down", "Down", "Return")
        until(lambda: urls()[-1].endswith("watch?v=" + EARLIER), "older upload second")
        first_slot = marker()
        assert lookup(first_slot) == RENEW
        keys("ctrl+m")
        called("mine", 2)
        keys("ctrl+l", "Down", "Down", "Return")
        called(UPLOADS)
        keys("ctrl+shift+s")
        called("subscriptions", 2)
        keys("ctrl+l", "Down", "Return")
        called("channels")
        keys("ctrl+s", "ctrl+l", "Down", "Return")
        until(lambda: urls()[-1].endswith("watch?v=" + RECENT), "cached subscription feed")
        assert server.calls.count("lists") == 1
        server.fresh = True
        keys("ctrl+r")
        called("earlier", 2)
        called("recent", 2)
        keys("ctrl+l", "Down", "Return")
        until(lambda: urls()[-1].endswith("watch?v=" + FRESH), "updated subscription feed")
        enter("https://www.youtube.com/feed/playlists")
        called("playlists")
        keys("ctrl+l", "Down", "Return")
        called(EXAMPLE)
        enter("https://www.youtube.com/playlist?list=LL")
        called("videos")
        keys("ctrl+l", "Down", "Return")
        until(lambda: "--app=https://www.youtube.com/watch?v=" + VIDEO in urls(), "official playback")
        enter("birds & sky")
        called("search")
        # Normal reopen, no browser interaction. Google returns no new
        # refresh token. The original must still work on the next launch.
        count = len(urls())
        launch()
        called("renew")
        called("earlier")
        called("recent")
        assert server.calls[:3] == ["renew", "mine", "subscriptions"]
        assert len(urls()) == count and marker() == first_slot
        keys("ctrl+l", "Down", "Return")
        until(lambda: len(urls()) == count + 1 and urls()[-1].endswith("watch?v=" + FRESH), "latest on reopen")
        launch("birds & sky")
        called("search")
        assert server.calls == ["renew", "mine", "search"]
        # A change in the configured client must not disclose a stored
        # refresh token to another OAuth client, or discard the original.
        config = fake_config / "google-desktop.json"
        original = config.read_text()
        config.write_text(original.replace(CLIENT, "102-other.apps.googleusercontent.com"))
        launch()
        assert not server.calls and marker() == first_slot
        config.write_text(original)
        # A temporarily inaccessible keyring must leave the saved slot intact.
        launch(keyring=False)
        assert not server.calls and marker() == first_slot and lookup(first_slot) == RENEW
        server.renew = "rotate"
        launch("--open", "channel")
        called("mine")
        assert server.calls == ["renew", "mine"]
        slot = marker()
        assert slot != first_slot and lookup(slot) == ROTATED and not lookup(first_slot)
        server.expire = True
        keys("ctrl+s")
        called("expired")
        called("renew", 2)
        called("recent")
        called("earlier")
        assert marker() == slot

        # A temporary outage must not destroy the saved grant. Retrying
        # from the account panel takes the user straight back to their feed.
        server.renew = "offline"
        launch()
        called("renew")
        assert marker() == slot and lookup(slot) == ROTATED
        keys("Return")
        called("renew", 2)
        called("earlier")
        server.expire = True
        server.renew = "expired"
        keys("ctrl+m")
        called("expired")
        called("renew", 3)
        cleared(slot)
        keys("ctrl+s")
        until(lambda: "--app=https://www.youtube.com/feed/subscriptions" in urls(), "signed out")
        assert sum("accounts.google.com" in url for url in urls()) == 1

        # Discard late feed responses once a user signs out.
        launch("--open", "login")
        assert not server.calls
        server.resume.clear()
        authorize()
        called("pending", 2)
        slot = marker()
        keys("ctrl+g")
        time.sleep(.3)
        keys("Tab", "Return")
        server.resume.set()
        cleared(slot)
        keys("ctrl+s")
        until(lambda: urls().count("--app=https://www.youtube.com/feed/subscriptions") == 2, "manual sign out")
        launch()
        assert not server.calls
        keys("ctrl+g")
        time.sleep(.3)
        server.lifetime = 2
        authorize()
        called("earlier")
        called("renew")
        assert server.calls.count("mine") == 1 and server.calls.count("lists") == 1
        server.lifetime = 600
        # A cancelled switch keeps the existing session. A successful
        # switch installs a separate keyring item and forgets the old one.
        old = marker()
        launch("--open", "login")
        called("mine")
        authorize(deny=True)
        assert marker() == old and lookup(old) == RENEW and "/token" not in server.calls
        keys("ctrl+g")
        time.sleep(.3)
        authorize()
        called("earlier")
        slot = marker()
        assert slot != old and not lookup(old) and lookup(slot) == RENEW
        keys("ctrl+g")
        time.sleep(.3)
        # Review focuses Cancel. Cancelling leaves the grant in place.
        keys("Tab", "Tab", "Return", "Return")
        keys("ctrl+s")
        assert server.calls.count("lists") == 1 and "/revoke" not in server.calls
        assert marker() == slot
        keys("ctrl+g")
        time.sleep(.3)
        keys("Tab", "Tab", "Return", "Tab", "Return")
        called("/revoke")
        cleared(slot)
        keys("ctrl+s")
        until(lambda: urls().count("--app=https://www.youtube.com/feed/subscriptions") == 3, "revoke")
        launch("--open", "login")
        authorize(remember=False)
        called("earlier")
        assert not list(fake_config.glob("session-*"))
        launch("--open", "login", keyring=False)
        authorize()
        called("earlier")
        assert not list(fake_config.glob("session-*"))
        server.issue_refresh = False
        launch("--open", "login")
        assert not server.calls
        authorize()
        called("earlier")
        assert not list(fake_config.glob("session-*"))
        launch()
        assert not server.calls
        keys("ctrl+q")
        assert app.wait(timeout=5) == 0
        assert not server.errors and not (root / "unexpected").exists()
        assert "synthetic" not in opened.read_text() and "only/a+test" not in opened.read_text()
        assert list(fake_config.iterdir()) == [fake_config / "google-desktop.json"]
        assert not any(word in log.read_text() for word in ("CRITICAL", "panic", "synthetic", "fixture+value", "only/a+test"))
        print("Desktop PKCE, keyring, relaunch, latest subscriptions, renewal, rotation, retry, opt-out, sign-out and revocation passed")
    finally:
        if app and app.poll() is None:
            app.terminate()
            app.wait(timeout=5)


def isolated(root):
    # No keyring, browser or desktop state from the host should be visible.
    assert Path(os.environ["HOME"]) == root / "home"
    assert Path(os.environ["XDG_RUNTIME_DIR"]) == root / "runtime"
    assert os.environ.get("DBUS_SESSION_BUS_ADDRESS")
    daemon = sp.Popen(["gnome-keyring-daemon", "--foreground", "--unlock", "--components=secrets"],
                      stdin=sp.PIPE, stdout=sp.DEVNULL)
    try:
        daemon.stdin.write(b"temporary test keyring")
        daemon.stdin.close()
        for _ in range(100):
            assert daemon.poll() is None
            name = sp.check_output([
                "gdbus", "call", "--session", "--dest", "org.freedesktop.DBus",
                "--object-path", "/org/freedesktop/DBus", "--method", "org.freedesktop.DBus.NameHasOwner",
                "org.freedesktop.secrets"], timeout=4)
            if b"true" in name:
                break
            time.sleep(.05)
        else:
            raise TimeoutError("Isolated keyring did not start")
        with ThreadingHTTPServer(("127.0.0.1", 0), FakeAPI) as api:
            api.calls, api.errors, api.expire, api.fresh = [], [], False, False
            api.renew, api.lifetime, api.issue_refresh = "normal", 600, True
            api.resume = threading.Event()
            api.resume.set()
            runner = threading.Thread(target=api.serve_forever, daemon=True)
            runner.start()
            try:
                exercise(root, api)
            finally:
                api.shutdown()
                runner.join()
    finally:
        if daemon.poll() is None:
            daemon.terminate()
            daemon.wait(timeout=5)


def run_private():
    with TemporaryDirectory(prefix="visortube-tests-") as directory:
        root = Path(directory)
        env = os.environ.copy()
        for name in ("DBUS_SESSION_BUS_ADDRESS", "GNOME_KEYRING_CONTROL", "SECRET_BACKEND",
                     "DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY"):
            env.pop(name, None)
        for key, folder in {"HOME": "home", "XDG_DATA_HOME": "data", "XDG_CONFIG_HOME": "config",
                            "XDG_CACHE_HOME": "cache", "XDG_STATE_HOME": "state", "XDG_RUNTIME_DIR": "runtime"}.items():
            (root / folder).mkdir(mode=0o700)
            env[key] = str(root / folder)
        sp.run(["dbus-run-session", "--", "xvfb-run", "-a", "-s", "-screen 0 1280x800x24 -extension GLX -nolisten tcp",
                sys.executable, __file__, "--isolated", directory], env=env, check=True)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--isolated":
        isolated(Path(sys.argv[2]))
    else:
        run_private()

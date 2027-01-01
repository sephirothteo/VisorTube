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
                assert form == {"token": ["synthetic"]}
                self.send_data({})
            else:
                assert self.path == "/token" and form["client_id"] == [CLIENT]
                assert form["grant_type"] == ["authorization_code"]
                assert form["code"] == ["only/a+test"]
                assert form["redirect_uri"] == self.server.auth["redirect_uri"]
                assert form.get("client_secret") == ["fixture+value"]
                proof = hashlib.sha256(form["code_verifier"][0].encode("ascii")).digest()
                assert base64.urlsafe_b64encode(proof).decode().rstrip("=") == self.server.auth["code_challenge"][0]
                self.send_data({"access_token": "synthetic", "token_type": "Bearer", "expires_in": 600, "scope": SCOPE})
            self.server.calls.append(self.path)
        except Exception as error:
            self.server.errors.append(error)
            self.send_data({}, status=400)

    def do_GET(self):
        try:
            uri = urlsplit(self.path)
            assert uri.path.startswith("/youtube/v3/") and "synthetic" not in self.path
            assert self.headers.get("Authorization") == "Bearer synthetic"
            assert "Cookie" not in self.headers and "Referer" not in self.headers
            kind = uri.path.split("/")[-1]
            args = parse_qs(uri.query)
            if self.server.expire:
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
    private_test_binary(root, server.server_port)
    fake_config = root / "config" / "visortube"
    fake_config.mkdir(parents=True)
    (fake_config / "google-desktop.json").write_text(json.dumps({
        "installed": {"client_id": CLIENT, "client_secret": "fixture+value"}}))
    (root / "home").mkdir()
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
    with log.open("w") as stream:
        app = sp.Popen([str(root / "test-app"), "--open", "login"], env=env, stdout=stream, stderr=stream)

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

    def authorize():
        count = len(urls())
        keys("Return")
        until(lambda: len(urls()) > count, "browser")
        link = urlsplit(urls()[-1])
        assert link.scheme == "https" and link.hostname == "accounts.google.com"
        auth = server.auth = parse_qs(link.query)
        assert auth["scope"] == [SCOPE] and auth["client_id"] == [CLIENT]
        assert auth["code_challenge_method"] == ["S256"]
        assert "client_secret" not in auth and "code_verifier" not in auth
        redirect = urlsplit(auth["redirect_uri"][0])
        assert redirect.hostname == "127.0.0.1" and redirect.scheme == "http" and redirect.port
        connection = HTTPConnection("127.0.0.1", redirect.port, timeout=4)
        connection.request("GET", "/?" + urlencode({"state": auth["state"][0], "code": "only/a+test"}))
        response = connection.getresponse()
        html = response.read()
        assert response.status == 200 and b"VisorTube" in html
        assert b"history.replaceState" in html and b"only/a+test" not in html
        connection.close()

    try:
        win = x("search", "--sync", "--onlyvisible", "--name", "^VisorTube$").splitlines()[0]
        x("windowfocus", win)
        time.sleep(.35)
        assert not urls()
        authorize()
        called("mine")
        keys("ctrl+l", "Down", "Down", "Return")
        called(UPLOADS)
        keys("ctrl+s")
        called("earlier")
        called("recent")
        called("more subscriptions")
        keys("ctrl+l", "Down", "Return")
        until(lambda: urls()[-1].endswith("watch?v=" + RECENT), "newest upload first")
        keys("ctrl+l", "Down", "Down", "Return")
        until(lambda: urls()[-1].endswith("watch?v=" + EARLIER), "older upload second")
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
        server.expire = True
        keys("ctrl+m")
        called("expired")
        keys("ctrl+s")
        until(lambda: "--app=https://www.youtube.com/feed/subscriptions" in urls(), "signed out")
        server.expire = False
        keys("ctrl+g")
        time.sleep(.3)
        authorize()
        called("mine", 2)
        server.resume.clear()
        keys("ctrl+s")
        called("pending", 2)
        keys("ctrl+g")
        time.sleep(.3)
        keys("Tab", "Return")
        server.resume.set()
        keys("ctrl+s")
        until(lambda: urls().count("--app=https://www.youtube.com/feed/subscriptions") == 2, "manual sign out")
        keys("ctrl+g")
        time.sleep(.3)
        authorize()
        called("mine", 3)
        keys("ctrl+g")
        time.sleep(.3)
        # Review focuses Cancel. Cancelling leaves the grant in place.
        keys("Tab", "Tab", "Return", "Return")
        keys("ctrl+s")
        called("earlier", 3)
        called("recent", 3)
        assert server.calls.count("lists") == 4
        assert "/revoke" not in server.calls
        keys("ctrl+g")
        time.sleep(.3)
        keys("Tab", "Tab", "Return", "Tab", "Return")
        called("/revoke")
        keys("ctrl+s")
        until(lambda: urls().count("--app=https://www.youtube.com/feed/subscriptions") == 3, "revoke")
        keys("ctrl+q")
        assert app.wait(timeout=5) == 0
        assert not server.errors and not (root / "unexpected").exists()
        assert "synthetic" not in opened.read_text() and "only/a+test" not in opened.read_text()
        assert list(fake_config.iterdir()) == [fake_config / "google-desktop.json"]
        assert not any(word in log.read_text() for word in ("CRITICAL", "panic", "synthetic", "fixture+value", "only/a+test"))
        print("Desktop consent, PKCE, account views, newest subscriptions, refresh, official playback, expiry, sign-out and revocation passed")
    finally:
        if app.poll() is None:
            app.terminate()
            app.wait(timeout=5)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="visortube-tests-") as directory, ThreadingHTTPServer(("127.0.0.1", 0), FakeAPI) as api:
        api.calls, api.errors, api.expire, api.fresh = [], [], False, False
        api.resume = threading.Event()
        api.resume.set()
        runner = threading.Thread(target=api.serve_forever, daemon=True)
        runner.start()
        try:
            exercise(Path(directory), api)
        finally:
            api.shutdown()
            runner.join()

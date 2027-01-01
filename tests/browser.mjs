import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname } from "node:path";
import { once } from "node:events";

const browsers = createRequire(import.meta.url)("playwright");
const client = "101-fixture.apps.googleusercontent.com";
const fakeScope = "https://www.googleapis.com/auth/youtube.readonly";
const mime = { ".wasm": "application/wasm", ".mjs": "text/javascript", ".js": "text/javascript",
  ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
  ".html": "text/html; charset=utf-8", ".webmanifest": "application/manifest+json" };
let update = false;
const server = createServer(async (req, res) => {
  const match = /^\/(VisorTube|Unconfigured)\/([\w.-]*)$/.exec(req.url);
  const name = match?.[2] || "index.html";
  const type = mime[extname(name)];
  if (match && type) {
    try {
      let body = await readFile("build/site/" + name);
      if (update && name === "sw.js") body = body.toString().replace('const name = prefix + "', 'const name = prefix + "new-');
      if (name === "index.html") {
        const id = match[1] === "VisorTube" || update ? client : "";
        body = body.toString().replace(/name="google-client-id" content="[^"]*"/, 'name="google-client-id" content="' + id + '"');
      }
      res.writeHead(200, { "Content-Type": type });
      res.end(body);
      return;
    } catch { /* Missing build asset. */ }
  }
  res.writeHead(404);
  res.end();
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const host = "http://127.0.0.1:" + server.address().port;
const scope = host + "/VisorTube/";

// Simulate user choices and exercise the real app via the published GIS interface.
function fixture() {
  window.google = { accounts: { oauth2: {
    initTokenClient(options) {
      window.requested = [options.client_id, options.scope, options.prompt, options.include_granted_scopes];
      return { requestAccessToken() {
        if (window.answer === "close") options.error_callback({ type: "popup_closed" });
        else if (window.answer === "block") options.error_callback({ type: "popup_failed_to_open" });
        else if (window.answer === "deny") options.callback({ error: "access_denied" });
        else if (window.answer === "wait") window.late = () => options.callback({ access_token: "unused", expires_in: 60 });
        else options.callback({ access_token: "synthetic", expires_in: 120, scope: options.scope });
      } };
    },
    hasGrantedAllScopes(response, expected) { return response.scope === expected; },
    revoke(value, done) { window.revoked = value === "synthetic"; done({ successful: window.revoked }); },
  } } };
}

async function check(browser, engine) {
  const errors = [];
  const ctx = await browser.newContext({ locale: "es-ES", viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  const calls = [];
  let status = 200;
  let loads = 0;
  let videos = 0;
  await ctx.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === host) return route.continue();
    if (url.href === "https://accounts.google.com/gsi/client") {
      ++loads;
      return route.fulfill({ contentType: "text/javascript", body: "(" + fixture + ")();" });
    }
    if (url.origin === "https://i.ytimg.com") {
      assert.match(url.pathname, /^\/vi\/[\w-]{11}\/mqdefault\.jpg$/);
      assert(!req.headers().authorization && !req.headers().cookie && !req.headers().referer);
      return route.fulfill({ path: "build/site/icon-180.png", headers: { "Access-Control-Allow-Origin": "*" } });
    }
    if (url.origin === "https://www.youtube-nocookie.com") {
      ++videos;
      return route.fulfill({ contentType: "text/html", body: "<title>Player</title>" });
    }
    if (url.origin !== "https://www.googleapis.com" || !url.pathname.startsWith("/youtube/v3/")) {
      errors.push("Unexpected request to " + url.origin);
      return route.abort();
    }
    const headers = { "Access-Control-Allow-Origin": host, "Access-Control-Allow-Headers": "authorization",
      "Access-Control-Allow-Methods": "GET" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    assert.equal(req.method(), "GET");
    assert.equal(req.headers().authorization, "Bearer synthetic");
    assert(!req.url().includes("synthetic") && !req.headers().cookie);
    const endpoint = url.pathname.split("/").pop();
    calls.push(endpoint);
    const p = url.searchParams;
    if (["subscriptions", "playlists"].includes(endpoint)) assert.equal(p.get("mine"), "true");
    if (endpoint === "channels") {
      if (p.get("part") === "contentDetails") {
        assert.equal(p.get("id"), "UC1234567890123456789012,UC0123456789012345678901");
        return route.fulfill({ headers, json: { items: p.get("id").split(",").reverse().map(id => ({
          id, contentDetails: { relatedPlaylists: { uploads: "UU" + id.slice(2) } },
        })) } });
      }
      if (p.has("id")) assert(["UC1234567890123456789012", "UC0123456789012345678901"].includes(p.get("id")));
      else if (p.has("forHandle")) assert.equal(p.get("forHandle"), "@mar");
      else assert.equal(p.get("mine"), "true");
    }
    if (endpoint === "search") {
      assert.equal(p.get("type"), "video");
      assert.equal(p.get("q"), "río & mar");
    }
    if (endpoint === "videos") assert.equal(p.get("myRating"), "like");
    const id = "UC1234567890123456789012";
    const next = p.get("pageToken") === "demo & next";
    const entries = {
      search: { id: { videoId: "01aBC34_56x" }, snippet: { title: "Río", channelTitle: "Mar" } },
      channels: { id, snippet: { title: p.has("mine") ? "Luz ☀" : "Mar", customUrl: p.has("mine") ? "@luz" : "@mar" },
        contentDetails: { relatedPlaylists: { uploads: "UU1234567890123456789012" } } },
      subscriptions: { snippet: { title: next ? "Otra" : "<b>Primera</b>", resourceId: { channelId: next ? "UC0123456789012345678901" : id } } },
      playlists: { id: "PL0123456789", snippet: { title: "Favoritas" }, contentDetails: { itemCount: 2 } },
      playlistItems: { snippet: { title: "Video de prueba", resourceId: { videoId: "01aBC34_56x" } } },
      videos: { id: "0123456789x", snippet: { title: "Like" } },
    };
    assert(Object.hasOwn(entries, endpoint));
    const page = { items: [entries[endpoint]] };
    if (endpoint === "playlistItems" && p.get("part").includes("contentDetails")) {
      assert(p.get("fields").includes("videoPublishedAt"));
      const newer = p.get("playlistId") === "UU0123456789012345678901";
      page.items = [{ contentDetails: {
        videoId: newer ? "8123456789A" : "9123456789B",
        videoPublishedAt: newer ? "2025-02-01T10:01:00Z" : "2025-02-01T08:30:00Z",
      }, snippet: { title: newer ? "Último vídeo" : "Primer vídeo",
        videoOwnerChannelTitle: newer ? "Mi canal dos" : "Luz ☀" } }];
    }
    if (endpoint === "subscriptions") {
      if (next) page.prevPageToken = "start";
      else page.nextPageToken = "demo & next";
    }
    return route.fulfill({ headers, status, json: status === 200 ? page : { error: { errors: [{ reason: "quotaExceeded" }] } } });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => { window.open = url => { window.destination = url; }; });
  const click = q => page.locator(q).click();
  const shown = q => page.locator(q).waitFor({ state: "visible" });
  const ready = async url => {
    await page.goto(url);
    await page.waitForSelector('html[data-engine="blood"]');
  };
  await ready(host + "/Unconfigured/");
  await click("#connect");
  await shown("#account-dialog");
  assert(await page.locator("#authorize").isHidden());
  assert.match(await page.textContent("#auth-status"), /configurado/);
  assert.equal(loads, 0);
  await ready(scope);
  assert.equal(await page.getAttribute("html", "lang"), "es");
  for (const width of [1440, 780, 390, 320]) {
    await page.setViewportSize({ width, height: 812 });
    const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert(dimensions[0] <= dimensions[1], "Horizontal overflow at " + width);
    if (process.env.VT_PREVIEW && engine === "chromium") {
      await page.screenshot({ path: process.env.VT_PREVIEW + "/site" + width + ".png", fullPage: true });
    }
  }
  await click("footer .install");
  await shown("#install-guide");
  await page.keyboard.press("Escape");
  const input = page.locator('input[type="search"]');
  await input.fill("https://youtu.be/01aBC34_56x?t=20");
  await input.press("Enter");
  await shown("#player-dialog");
  assert.equal(videos, 0);
  await click("#allow-player");
  await shown("iframe");
  assert.equal(await page.getAttribute("iframe", "src"), "https://www.youtube-nocookie.com/embed/01aBC34_56x");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("iframe").count(), 0);
  await input.fill("río & mar");
  await input.press("Control+Enter");
  assert.equal(await page.evaluate(() => window.destination), "https://www.youtube.com/results?search_query=r%C3%ADo%20%26%20mar");
  await input.fill("https://example.org/");
  await input.press("Enter");
  await shown("#message");
  assert.equal(loads, 0);
  await click("#connect");
  for (const [result, message] of [["close", /cancelada/], ["block", /emergentes/], ["deny", /permiso|acceso/]]) {
    await page.evaluate(value => { window.answer = value; }, result);
    await click("#authorize");
    assert.match(await page.textContent("#auth-status"), message);
    assert.deepEqual(calls, []);
  }
  await page.evaluate(() => { window.answer = "wait"; });
  await click("#authorize");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#account-dialog:not([open])", { state: "attached" });
  await page.evaluate(() => { window.late(); window.answer = "ok"; });
  assert.deepEqual(calls, []);
  async function connect(prompt = "select_account") {
    if (!await page.locator("#account-dialog").isVisible()) await click("#connect");
    await click("#authorize");
    await shown("#rows .record:first-child time");
    assert.equal(await page.textContent("#library-title"), "Suscripciones");
    assert.equal(await page.textContent("#connect span"), "Luz ☀");
    assert.deepEqual(await page.evaluate(() => window.requested), [client, fakeScope, prompt, false]);
    assert.deepEqual(await page.locator("#rows .record strong").allTextContents(), ["Último vídeo", "Primer vídeo"]);
  }
  await connect();
  const afterLogin = calls.length;
  await page.reload();
  await shown("#account-dialog");
  await shown("#choose-account");
  assert.match(await page.textContent("#authorize"), /mis suscripciones/);
  assert.equal(await page.evaluate(() => window.requested), undefined);
  assert.equal(calls.length, afterLogin);
  assert(!JSON.stringify(await ctx.storageState()).includes("synthetic"));
  await connect("");
  await click("#back-library");
  await click('.grid [data-view="channel"]');
  await shown("#rows .record:nth-child(5)");
  assert.equal(await page.textContent("#library-title"), "Luz ☀");
  assert.equal(await page.getAttribute("#source", "href"), "https://www.youtube.com/channel/UC1234567890123456789012");
  await click('#rows button:has-text("Mis vídeos")');
  await shown('#rows button:has-text("Video de prueba")');
  await click("#back-library");
  await shown('#rows button:has-text("Mis vídeos")');
  await click("#back-library");
  await click('.grid [data-view="subscriptions"]');
  await shown("#rows .record:first-child time");
  assert.deepEqual(await page.locator("#rows .record strong").allTextContents(), ["Último vídeo", "Primer vídeo"]);
  assert.match(await page.textContent("#collection-message"), /Más recientes primero/);
  assert.equal(await page.getAttribute("#rows .record:first-child time", "datetime"), "2025-02-01T10:01:00.000Z");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.getAttribute("#subscription-videos", "aria-pressed"), "true");
  await click("#rows .record:first-child");
  await shown("iframe");
  assert.equal(await page.getAttribute("iframe", "src"), "https://www.youtube-nocookie.com/embed/8123456789A");
  await click("#back");
  await shown("#rows .record:first-child time");
  const count = calls.filter(kind => kind === "playlistItems").length;
  await click("#subscription-refresh");
  await page.waitForFunction(() => !document.querySelector("#subscription-refresh").disabled);
  assert.equal(calls.filter(kind => kind === "playlistItems").length, count + 2);
  await click("#subscription-channels");
  await shown("#next");
  await click("#subscription-videos");
  await shown("#rows .record:first-child time");
  assert.equal(calls.filter(kind => kind === "playlistItems").length, count + 2);
  await click("#subscription-channels");
  await shown("#next");
  assert.equal(await page.textContent(".record strong"), "<b>Primera</b>");
  assert.equal(await page.locator(".record b").count(), 0);
  await click("#next");
  await shown("#prev");
  assert.equal(await page.textContent(".record strong"), "Otra");
  await click('.record');
  await shown('#rows button:has-text("@mar")');
  assert.equal(await page.textContent("#connect span"), "Luz ☀");
  await click('#rows button:has-text("Vídeos del canal")');
  await shown('#rows button:has-text("Video de prueba")');
  await click("#back-library");
  await shown('#rows button:has-text("@mar")');
  await click("#back-library");
  await shown("#prev");
  assert.equal(await page.textContent(".record strong"), "Otra");
  await click("#prev");
  await shown("#next");
  await click("#back-library");
  await click('.grid [data-view="playlists"]');
  await click('#rows button:has-text("Favoritas")');
  await click('#rows button:has-text("Video de prueba")');
  await shown("iframe");
  await click("#back");
  await click("#back-library");
  await shown('#rows button:has-text("Favoritas")');
  await click("#back-library");
  await click('.grid [data-view="liked"]');
  await shown('#rows button:has-text("Like")');
  await page.waitForFunction(() => document.querySelector(".record img")?.naturalWidth > 0);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await input.fill("río & mar");
  await input.press("Enter");
  await shown('#rows button:has-text("Río")');
  assert.equal(new URL(await page.getAttribute("#source", "href")).searchParams.get("search_query"), "río & mar");
  await input.fill("https://www.youtube.com/@mar");
  await input.press("Enter");
  await shown('#rows button:has-text("@mar")');
  await input.fill("https://www.youtube.com/playlist?list=PL0123456789");
  await input.press("Enter");
  await shown('#rows button:has-text("Video de prueba")');
  await click(".brand");
  await shown(".grid");
  await click("summary");
  await click('[data-view="uploads"]');
  await shown('#rows button:has-text("Video de prueba")');
  assert.equal(await page.getAttribute("#source", "href"), "https://www.youtube.com/playlist?list=UU1234567890123456789012");
  assert(!JSON.stringify(await ctx.storageState()).includes("synthetic"));
  await click("#connect");
  await click("#local-signout");
  assert(!(await page.textContent("body")).includes("Luz ☀"));
  assert.equal(await page.locator(".record").count(), 0);
  await page.reload();
  await page.waitForSelector('html[data-engine="blood"]');
  assert(!await page.locator("#account-dialog").isVisible());
  await click("#connect");
  await page.locator("#resume-start").uncheck();
  await connect();
  status = 403;
  await click("#subscription-refresh");
  await shown('#rows button:has-text("Reintentar")');
  assert.match(await page.textContent("#collection-message"), /cuota/);
  status = 401;
  await click('#rows button:has-text("Reintentar")');
  await shown("#message");
  assert.match(await page.textContent("#message"), /caducado/);
  status = 200;
  await connect();
  await click("#connect");
  page.once("dialog", dialog => dialog.accept());
  await click("#disconnect");
  await page.waitForFunction(() => window.revoked);
  assert.equal(await page.evaluate(() => localStorage.getItem("visortube.subscription-start")), "off");
  assert.match(await page.textContent("#message"), /Acceso retirado/);
  await click("summary");
  await Promise.all([page.waitForNavigation(), click(".language")]);
  await page.waitForSelector('html[data-engine="blood"]');
  assert.equal(await page.getAttribute("html", "lang"), "en");
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log(engine, "passed mobile and desktop UI, consent, playback, account, pagination and expiry");
}

async function upgrade(browser) {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(host + "/Unconfigured/");
    await page.waitForFunction(() => navigator.serviceWorker?.controller);
    const second = await ctx.newPage();
    await second.goto(host + "/Unconfigured/");
    await page.locator("#connect").click();
    assert(await page.locator("#authorize").isHidden());
    await page.keyboard.press("Escape");
    update = true;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await page.locator("#reload").waitFor({ state: "visible" });
    await second.locator("#reload").waitFor({ state: "visible" });
    await Promise.all([page.waitForNavigation(), page.locator("#reload").click()]);
    assert.equal(await page.locator('meta[name="google-client-id"]').getAttribute("content"), client);
    console.log("The new web client is available with a second tab still open");
  } finally {
    update = false;
    await ctx.close();
  }
}

async function offline(browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(scope);
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  assert(await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys())
    .every(request => request.url.startsWith(location.href))));
  await ctx.setOffline(true);
  await page.locator("#message").waitFor({ state: "visible" });
  assert.match(await page.textContent("#message"), /internet/);
  await page.reload();
  await page.waitForSelector('html[data-engine="blood"]');
  // Chromium Headless Shell can report navigator.onLine as true in a new
  // document while requests still fail. Verify the actual network boundary.
  assert.equal(await page.evaluate(() => fetch("./uncached").then(() => true, () => false)), false);
  await ctx.close();
  console.log("Offline app shell and static-only cache passed");
}

try {
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : ["chromium", "firefox", "webkit"]) {
    const executablePath = name === "chromium" ? process.env.VISORTUBE_CHROMIUM : undefined;
    const browser = await browsers[name].launch({ executablePath });
    try {
      await check(browser, name);
      if (name === "chromium") {
        await offline(browser);
        await upgrade(browser);
      }
    } finally { await browser.close(); }
  }
} finally { server.close(); }

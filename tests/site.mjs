import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { makeRouter } from "../web/engine.mjs";

const file = name => readFile("build/site/" + name);
const source = await file("routes.wasm");
const module = new WebAssembly.Module(source);
assert.deepEqual(WebAssembly.Module.imports(module), []);
const route = await makeRouter(source);
const html = (await file("index.html")).toString();
assert(!html.includes("{{") && !html.includes("__WEB_CLIENT_ID__"));
assert(!html.includes("/signin?"));
assert.equal(new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1])).size,
  [...html.matchAll(/\sid="/g)].length, "Unique element IDs");
assert((await file("privacy.html")).toString().includes("https://myaccount.google.com/permissions"));
for (const name of ["switch", "subscriptions", "channels", "channel", "history",
  "playlists", "liked", "later", "studio", "videos", "upload", "music", "live", "shorts",
  "account", "notifications", "privacy"]) {
  const url = route(name, true);
  assert.match(url, /^https:\/\/(www|studio|music)\.youtube\.com\//);
  assert(html.includes('href="' + url + '"'), name);
}
const base = "https://www.youtube.com/";
assert.equal(route("channel", true), base + "feed/you");
assert.equal(route("unknown", true), "");
assert.equal(route("río & mar"), base + "results?search_query=r%C3%ADo%20%26%20mar");
assert.equal(route("youtu.be/01aBC34_56x?t=20"), base + "watch?v=01aBC34_56x");
assert.equal(route("youtube.com/@Example"), base + "@Example/videos");
assert.equal(route(base + "playlist?list=WL"), base + "playlist?list=WL");
assert.equal(route(base + "playlist?list=PLabcdefghij&index=1"), base + "playlist?list=PLabcdefghij");
for (const value of ["", " ", "https://example.com/", "https://youtube.com.example.org/@abc",
  "file:///test", "javascript:void(0)", "https://youtu.be/bad", "x".repeat(1025), "á".repeat(513)]) {
  assert.equal(route(value), "");
}
for (let i = 0; i < 2048; ++i) assert.equal(route("video " + i), base + "results?search_query=video%20" + i);
const manifest = JSON.parse(await file("manifest.webmanifest"));
assert.equal(manifest.display, "standalone");
assert.equal(manifest.start_url, "./");
assert.equal(manifest.scope, "./");
for (const icon of manifest.icons) {
  const bytes = await file(icon.src);
  if (icon.type === "image/png") {
    const size = parseInt(icon.sizes, 10);
    assert.equal(bytes.readUInt32BE(16), size);
    assert.equal(bytes.readUInt32BE(20), size);
  }
}
const sw = (await file("sw.js")).toString();
assert(!sw.includes("__SHELL__") && !sw.includes("__REVISION__"));
assert(sw.includes("routes.wasm") && !sw.includes("https://"));
console.log("Portable app routes, static links, icons and offline manifest passed.");

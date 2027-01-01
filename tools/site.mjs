import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { makeRouter } from "../web/engine.mjs";

const target = resolve("build/site");
const tmp = await mkdtemp(join(tmpdir(), "visortube-web-"));
try {
  await mkdir(join(tmp, "src"));
  // Keep the browser build free of GTK or native system calls.
  await writeFile(join(tmp, "package.blood"), [
    'Package { name: "visortube", entry: "visortube.route",',
    '    ffi: Ffi { symbols: ["vt_*"] } }', "",
  ].join("\n"));
  await copyFile("package.lock", join(tmp, "package.lock"));
  for (const name of ["video", "collections", "routes"]) {
    await copyFile("src/" + name + ".blood", join(tmp, "src", name + ".blood"));
  }
  await copyFile("web/bridge.blood", join(tmp, "src/bridge.blood"));
  await mkdir(target, { recursive: true });
  execFileSync(process.env.BLOOD || "blood", [
    "build", "--release", "--frozen", "--target", "wasm32-unknown-unknown",
    "--emit", "cdylib", "-o", join(target, "routes.wasm"),
  ], { cwd: tmp, stdio: "inherit", env: { ...process.env, BLOOD_CPU: "-mno-simd128" } });
} finally {
  await rm(tmp, { recursive: true, force: true });
}

const route = await makeRouter(await readFile(join(target, "routes.wasm")));
const assets = ["index.html", "routes.wasm"];
// Only the public identifier of a Web application belongs in this build.
const client = process.env.VISORTUBE_WEB_CLIENT_ID || "";
if (client && !/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(client)) {
  throw new Error("Expected a public Google web client ID.");
}
const html = (await readFile("web/index.html", "utf8")).replace("__WEB_CLIENT_ID__", client).replace(/\{\{([a-z]+)\}\}/g, (_, name) => {
  const url = route(name, true);
  if (!url) throw new Error("Unknown YouTube page " + name);
  return url.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
});
await writeFile(join(target, "index.html"), html);
for (const file of ["data/visortube.svg", "data/cover.jpg", "web/app.css", "web/app.mjs", "web/engine.mjs", "web/account.mjs", "web/feed.mjs", "web/privacy.html", "web/manifest.webmanifest"]) {
  const name = file.split("/").pop();
  await copyFile(file, join(target, name));
  assets.push(name);
}
for (const width of [180, 192, 512]) {
  const name = "icon-" + width + ".png";
  execFileSync("rsvg-convert", ["-w", String(width), "-h", String(width), "-o", join(target, name), "data/visortube.svg"]);
  assets.push(name);
}
const worker = await readFile("web/sw.js", "utf8");
const revision = createHash("sha256").update(worker);
for (const name of assets) revision.update(name).update(await readFile(join(target, name)));
await writeFile(join(target, "sw.js"), worker
  .replace("__REVISION__", revision.digest("hex").slice(0, 16))
  .replace("__SHELL__", JSON.stringify(assets)));
await writeFile(join(target, ".nojekyll"), "");

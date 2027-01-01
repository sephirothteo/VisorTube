import { library } from "./account.mjs";
import { makeRouter } from "./engine.mjs";

const find = query => document.querySelector(query);
const menu = find("#more");
const search = find("[role=search]");
const input = search.querySelector("input");
const message = find("#message");
const guide = find("#install-guide");
const watch = find("#watch");
const player = find("#player");
const open = find("#open");
const key = "visortube.";
function preference(name, fallback) {
  try { return localStorage.getItem(key + name) ?? fallback; }
  catch { return fallback; }
}
function remember(name, value) {
  try { localStorage.setItem(key + name, value); }
  catch { /* Private browsing may disable storage. */ }
}

const es = preference("language", navigator.language).toLowerCase().startsWith("es");
function tr(english, spanish) { return es ? spanish : english; }
if (es) {
  document.documentElement.lang = "es";
  for (const element of document.querySelectorAll("[data-es]")) element.textContent = element.dataset.es;
  for (const element of document.querySelectorAll("[data-label-es]")) element.setAttribute("aria-label", element.dataset.labelEs);
}
const compact = matchMedia("(max-width: 470px)");
function searchHint() {
  input.placeholder = compact.matches ? tr("Search or link", "Buscar o pegar URL") :
    tr("Search or paste a link", "Buscar o pegar un enlace");
}
searchHint();
compact.addEventListener("change", searchHint);
find(".language").addEventListener("click", () => {
  const language = es ? "en" : "es";
  remember("language", language);
  if (preference("language", "") === language) location.reload();
  else notify(tr("Language settings require local storage.", "El idioma requiere almacenamiento local."));
});
function notify(text) {
  message.textContent = text;
  message.hidden = !text;
}
function online() {
  if (navigator.onLine) return true;
  notify(tr("Connect to the internet to use YouTube.", "Conéctate a internet para usar YouTube."));
  return false;
}
window.addEventListener("offline", online);
window.addEventListener("online", () => notify(""));
online();

let external = preference("player", "inline") === "external";
function selectPlayer(useBrowser) {
  external = useBrowser;
  find("#inline").setAttribute("aria-pressed", String(!external));
  find("#external").setAttribute("aria-pressed", String(external));
}
selectPlayer(external);
for (const mode of ["inline", "external"]) {
  find("#" + mode).addEventListener("click", () => {
    selectPlayer(mode === "external");
    remember("player", mode);
    if (external && !watch.hidden && online()) {
      open.click();
      closePlayer();
    }
  });
}

function closePlayer() {
  player.replaceChildren();
  open.href = "https://www.youtube.com/";
  watch.hidden = true;
  document.body.classList.remove("playing");
  input.focus();
  input.select();
  notify("");
}
const consent = find("#player-dialog");
const skip = find("#skip-player");
const accept = find("#allow-player");
let embedAllowed = preference("embed-v1", "") === "agree";
consent.addEventListener("close", () => {
  skip.href = "https://www.youtube.com/";
  accept.onclick = null;
});
skip.addEventListener("click", () => consent.close());
function playHere(url, source) {
  if (!embedAllowed) {
    skip.href = url.href;
    accept.onclick = () => {
      consent.close();
      embedAllowed = true;
      remember("embed-v1", "agree");
      if (online()) playHere(url, source);
    };
    consent.showModal();
    return;
  }
  open.href = url.href;
  const frame = document.createElement("iframe");
  frame.allow = "encrypted-media; picture-in-picture; fullscreen; web-share";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.title = tr("YouTube player", "Reproductor de YouTube");
  frame.src = "https://www.youtube-nocookie.com/embed/" + source;
  player.replaceChildren(frame);
  watch.hidden = false;
  document.body.classList.add("playing");
  watch.scrollIntoView({ block: "nearest" });
  find("#back").focus({ preventScroll: true });
}

function go(target, inBrowser) {
  if (!target) {
    notify(tr("Enter a search or a YouTube video, channel or playlist link.",
      "Escribe una búsqueda o un enlace de vídeo, canal o lista de YouTube."));
    return;
  }
  const url = new URL(target);
  if (url.origin !== "https://www.youtube.com") return;
  notify("");
  if (!inBrowser && url.pathname === "/watch") {
    return playHere(url, url.searchParams.get("v"));
  }
  const list = url.searchParams.get("list");
  if (!inBrowser && url.pathname === "/playlist" && list && list !== "LL" && list !== "WL") {
    return playHere(url, "videoseries?list=" + encodeURIComponent(list));
  }
  window.open(url.href, "_blank", "noopener");
}

// The plain HTML search form and the account links remain usable without Wasm.
let route;
async function loadRoutes() {
  const response = await fetch("./routes.wasm");
  if (!response.ok) throw new Error("Missing routes.");
  route = await makeRouter(await response.arrayBuffer());
  document.documentElement.dataset.engine = "blood";
}
loadRoutes().catch(() => {
  notify(tr("Search will open on YouTube. Reload to restore inline playback.",
    "La búsqueda se abrirá en YouTube. Recarga para recuperar el reproductor."));
});
search.addEventListener("submit", event => {
  if (!online()) { event.preventDefault(); return; }
  if (!route) return;
  event.preventDefault();
  const url = route(input.value);
  if (!account.browse(url)) go(url, external);
});
find("#back").addEventListener("click", closePlayer);
find("#copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(open.href);
    notify(tr("Link copied.", "Enlace copiado."));
  } catch {
    input.value = open.href;
    input.focus();
    input.select();
    notify(tr("Copy the selected link.", "Copia el enlace seleccionado."));
  }
});

const account = library({ tr, notify, online, go, preference, remember,
  playExternally: () => external,
  clearPlayer() {
    if (consent.open) consent.close();
    if (!watch.hidden) closePlayer();
  },
});

let install;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  install = event;
});
window.addEventListener("appinstalled", () => {
  install = null;
  document.querySelectorAll(".install").forEach(button => { button.hidden = true; });
});
for (const button of document.querySelectorAll(".install")) {
  button.addEventListener("click", async () => {
    if (install) {
      const current = install;
      install = null;
      await current.prompt();
    } else {
      guide.showModal();
    }
  });
}
document.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (link?.target === "_blank" && !online()) event.preventDefault();
  if (!menu.contains(event.target) || event.target.closest(".flyout a, .flyout button")) menu.open = false;
});
document.addEventListener("keydown", event => {
  if (event.isComposing || document.querySelector("dialog[open]")) return;
  if (event.key === "Escape") {
    if (menu.open) {
      menu.open = false;
      find("summary").focus();
    } else if (!watch.hidden) closePlayer();
    else account.back();
  } else if (event.key === "/" && event.target !== input && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    menu.open = false;
    input.focus();
    input.select();
  } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && event.target === input && route) {
    event.preventDefault();
    if (online()) go(route(input.value), true);
  }
});
if ("serviceWorker" in navigator && window.isSecureContext) {
  // Claim the updated shell even if a different tab is still open. Leave
  // reloading up to the user so a connected session cannot disappear.
  const worker = navigator.serviceWorker;
  let previousWorker = worker.controller;
  worker.addEventListener("controllerchange", () => {
    if (previousWorker) find("#updated").hidden = false;
    previousWorker = worker.controller;
  });
  find("#reload").addEventListener("click", () => location.reload());
  worker.register("./sw.js", { updateViaCache: "none" }).then(registration => {
    window.addEventListener("online", () => registration.update().catch(() => {}));
  }).catch(() => {
    if (navigator.onLine) notify(tr("Offline access is unavailable in this browser.", "Este navegador no permite acceso sin conexión."));
  });
}

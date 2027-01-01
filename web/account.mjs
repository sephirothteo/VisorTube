// Access tokens stay in the tab that requested them. Never put them into a
// navigation URL, persistent storage, the media player or the service worker.
const scope = "https://www.googleapis.com/auth/youtube.readonly";
const base = "https://www.youtube.com/";
const channelID = id => typeof id === "string" && /^UC[\w-]{22}$/.test(id);
const listID = id => typeof id === "string" && /^[\w-]{10,80}$/.test(id);
const videoID = id => typeof id === "string" && /^[\w-]{11}$/.test(id);
const find = query => document.querySelector(query);

function apiURL(type, id, page) {
  const creator = channelID(id) ? { id } : { forHandle: id };
  const endpoints = {
    creator: ["channels", { ...creator, part: "snippet,contentDetails" },
      "items(id,snippet(title,customUrl),contentDetails(relatedPlaylists(uploads)))"],
    search: ["search", { type: "video", q: id },
      "items(id(videoId),snippet(title,channelTitle))"],
    channel: ["channels", { mine: "true", part: "snippet,contentDetails" },
      "items(id,snippet(title,customUrl),contentDetails(relatedPlaylists(uploads)))"],
    subscriptions: ["subscriptions", { mine: "true", order: "alphabetical" },
      "items(snippet(title,resourceId(channelId)))"],
    playlists: ["playlists", { mine: "true", part: "snippet,contentDetails" },
      "items(id,snippet(title),contentDetails(itemCount))"],
    liked: ["videos", { myRating: "like" }, "items(id,snippet(title,channelTitle))"],
    playlist: ["playlistItems", { playlistId: id },
      "items(snippet(title,videoOwnerChannelTitle,resourceId(videoId)))"],
  };
  if (!Object.hasOwn(endpoints, type) || (type === "playlist" && !listID(id))) throw new Error("list");
  if (type === "creator" && !channelID(id) && !/^@[^/?#\s]{1,160}$/u.test(id)) throw new Error("channel");
  if (type === "search" && (!id || id.length > 1024)) throw new Error("search");
  const [path, args, fields] = endpoints[type];
  const url = new URL("https://www.googleapis.com/youtube/v3/" + path);
  url.search = new URLSearchParams({ part: "snippet", maxResults: "50",
    fields: "nextPageToken,prevPageToken," + fields, ...args });
  if (page) url.searchParams.set("pageToken", page);
  return url;
}

function googleLibrary() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    const timeout = setTimeout(() => { script.remove(); reject(); }, 15000);
    script.onload = () => { clearTimeout(timeout); resolve(); };
    script.onerror = () => { clearTimeout(timeout); script.remove(); reject(); };
    document.head.append(script);
  });
}

export function library({ tr, notify, online, go, playExternally, clearPlayer }) {
  const client = find('meta[name="google-client-id"]').content;
  const connect = find("#connect");
  const anonymous = connect.querySelector("span").textContent;
  const dialog = find("#account-dialog");
  const authorize = find("#authorize");
  const status = find("#auth-status");
  const heading = find("#library-title");
  const libraryTitle = heading.textContent;
  const rows = find("#rows");
  const info = find("#collection-message");
  const source = find("#source");
  const prev = find("#prev");
  const next = find("#next");
  const back = find("#back-library");
  const titles = {
    subscriptions: tr("Subscriptions", "Suscripciones"),
    playlists: tr("Playlists", "Listas"),
    liked: tr("Liked videos", "Me gusta"),
    channel: tr("My channel", "Mi canal"),
    creator: tr("Channel", "Canal"),
    playlist: tr("Playlist", "Lista"),
    search: tr("Search results", "Resultados"),
    uploads: tr("My videos", "Mis vídeos"),
  };
  let token = "", profile, timer, request, current, attempt = 0;
  let attemptTimer;

  function setProfile(user) {
    profile = user;
    connect.querySelector("span").textContent = user?.name || anonymous;
    connect.title = user?.name || tr("Connect a YouTube account", "Conectar una cuenta de YouTube");
    document.body.classList.toggle("connected", !!token);
    for (const id of ["#switch", "#signout", "#revoke"]) find(id).hidden = !token;
  }

  function cancelRequest() {
    request?.abort();
    request = null;
  }

  function home() {
    cancelRequest();
    current = null;
    rows.replaceChildren();
    info.textContent = "";
    heading.textContent = libraryTitle;
    back.hidden = find("#collection").hidden = true;
    document.body.classList.remove("browsing");
    find(".grid").hidden = find("#youtube-library").hidden = false;
    source.href = base;
    prev.hidden = next.hidden = true;
    prev.onclick = next.onclick = null;
  }

  function forget(message) {
    ++attempt;
    clearTimeout(timer);
    clearTimeout(attemptTimer);
    token = "";
    setProfile(null);
    home();
    clearPlayer();
    if (dialog.open) dialog.close();
    find("#account-title").textContent = "";
    find("#account-info").textContent = "";
    status.textContent = "";
    find('[role=search] input').value = "";
    notify(message);
  }
  function expired() {
    forget(tr("Your session expired. Connect again.", "Tu sesión ha caducado. Vuelve a conectar."));
  }
  function signOut() {
    forget(tr("Signed out of VisorTube. Your browser is still signed in to YouTube.",
      "Has cerrado sesión en VisorTube. Sigues conectado en YouTube en el navegador."));
  }
  function revoke() {
    if (!token || !online()) return;
    if (!window.confirm(tr("Remove VisorTube access to your Google account on all devices?",
      "¿Retirar el acceso de VisorTube a tu cuenta de Google en todos tus dispositivos?"))) return;
    const grant = token;
    forget(tr("Removing access…", "Retirando el acceso…"));
    const id = attempt;
    const timeout = setTimeout(() => done(null), 15000);
    const done = response => {
      clearTimeout(timeout);
      if (id !== attempt) return;
      notify(response?.successful ? tr("Access removed.", "Acceso retirado.") :
        tr("Signed out. Check access at myaccount.google.com/permissions.",
          "Sesión cerrada. Revisa el acceso en myaccount.google.com/permissions."));
    };
    try { window.google.accounts.oauth2.revoke(grant, done); }
    catch { done(null); }
  }

  function record(icon, title, caption, click, video) {
    const button = document.createElement("button");
    button.className = "record";
    const glyph = find('.grid use[href="#' + icon + '"]').parentNode.cloneNode(true);
    if (videoID(video)) {
      const preview = new Image();
      preview.alt = "";
      preview.loading = "lazy";
      preview.crossOrigin = "anonymous";
      preview.referrerPolicy = "no-referrer";
      preview.addEventListener("error", () => preview.replaceWith(glyph), { once: true });
      preview.src = "https://i.ytimg.com/vi/" + video + "/mqdefault.jpg";
      button.append(preview);
    } else button.append(glyph);
    const text = document.createElement("span");
    const name = document.createElement("strong");
    name.dir = "auto";
    name.textContent = title;
    text.append(name);
    if (caption) {
      const by = document.createElement("small");
      by.dir = "auto";
      by.textContent = caption;
      text.append(by);
    }
    button.append(text);
    button.addEventListener("click", click);
    rows.append(button);
  }

  function render(view, page) {
    const { type } = view;
    for (const item of page.items) {
      const s = item?.snippet;
      if (!s || typeof s.title !== "string" || !s.title) continue;
      if (type === "subscriptions") {
        const id = s.resourceId?.channelId;
        if (channelID(id)) record("profile", s.title, tr("Channel and videos", "Canal y vídeos"),
          () => show({ type: "creator", id, title: s.title, parent: view }));
      } else if (type === "playlists") {
        const id = item.id;
        const count = item.contentDetails?.itemCount;
        const caption = count === 1 ? tr("1 video", "1 vídeo") :
          Number.isInteger(count) ? count + tr(" videos", " vídeos") : "";
        if (listID(id)) record("list", s.title, caption,
          () => show({ type: "playlist", id, title: s.title, parent: view }));
      } else {
        const id = type === "liked" ? item.id : type === "search" ? item.id?.videoId : s.resourceId?.videoId;
        if (videoID(id)) record("screen", s.title, s.channelTitle || s.videoOwnerChannelTitle,
          () => go(base + "watch?v=" + id, playExternally()), id);
      }
    }
    if (!rows.childElementCount) info.textContent = tr("No items here yet.", "Todavía no hay elementos.");
    for (const [button, value] of [[prev, page.prevPageToken], [next, page.nextPageToken]]) {
      button.hidden = typeof value !== "string" || !value || value.length > 2048;
      button.onclick = button.hidden ? null : () => show({ ...view, page: value });
    }
  }

  function errorText(error) {
    if (error === "quotaExceeded" || error === "dailyLimitExceeded") {
      return tr("The YouTube API quota is exhausted. Try again later.",
        "Se ha agotado la cuota de YouTube. Inténtalo más tarde.");
    }
    if (error === "youtubeSignupRequired" || error === "channel") {
      return tr("This account has no YouTube channel. Choose another account.",
        "Esta cuenta no tiene canal de YouTube. Elige otra cuenta.");
    }
    if (error === "accessNotConfigured") {
      return tr("YouTube Data API is disabled for this client.", "La API de YouTube está desactivada para este cliente.");
    }
    return tr("Could not load this view. Try again or open YouTube.",
      "No se pudo cargar esta vista. Vuelve a intentarlo o abre YouTube.");
  }

  function youtubeLink(view) {
    if (view.link) return view.link;
    if (view.type === "playlist") return base + "playlist?list=" + view.id;
    if (view.type === "creator") return base + "channel/" + view.id;
    if (view.type === "channel" && profile?.id) return base + "channel/" + profile.id;
    return find('.grid a[data-view="' + view.type + '"]').href;
  }

  function renderChannel(view, entry) {
    if (!channelID(entry?.id) || !entry.snippet?.title) throw new Error("channel");
    const mine = view.type === "channel";
    const name = entry.snippet.title;
    const uploads = entry.contentDetails?.relatedPlaylists?.uploads;
    if (mine) setProfile({ id: entry.id, name, uploads });
    heading.textContent = name;
    source.href = base + "channel/" + entry.id;
    record("profile", entry.snippet.customUrl || name, tr("Open channel on YouTube ↗", "Abrir canal en YouTube ↗"),
      () => go(source.href, true));
    const title = mine ? titles.uploads : tr("Channel videos", "Vídeos del canal");
    if (listID(uploads)) record("screen", title, name,
      () => show({ type: "playlist", id: uploads, title, parent: view }));
    if (mine) {
      record("screen", titles.subscriptions, "", () => show({ type: "subscriptions" }));
      record("list", titles.playlists, "", () => show({ type: "playlists" }));
      record("heart", titles.liked, "", () => show({ type: "liked" }));
    }
  }

  async function show(view) {
    if (!token || !online()) return;
    cancelRequest();
    current = view;
    const { type, id, page, parent } = view;
    notify("");
    document.body.classList.add("browsing");
    const ctrl = request = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 20000);
    clearPlayer();
    find(".grid").hidden = find("#youtube-library").hidden = true;
    back.hidden = find("#collection").hidden = false;
    back.querySelector("span").textContent = parent ? titles[parent.type] : tr("Library", "Biblioteca");
    prev.hidden = next.hidden = true;
    heading.textContent = view.title || titles[type];
    source.href = youtubeLink(view);
    rows.replaceChildren();
    info.textContent = tr("Loading from YouTube…", "Cargando desde YouTube…");
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "nearest" });
    try {
      const result = await fetch(apiURL(type, id, page), {
        headers: { Authorization: "Bearer " + token }, credentials: "omit", redirect: "error",
        referrerPolicy: "no-referrer", cache: "no-store", signal: ctrl.signal,
      });
      if (ctrl !== request) return;
      if (result.status === 401) return expired();
      const data = await result.json();
      if (ctrl !== request) return;
      if (!result.ok || !Array.isArray(data?.items)) throw new Error(data?.error?.errors?.[0]?.reason || "api");
      info.textContent = "";
      if (type === "channel" || type === "creator") renderChannel(view, data.items[0]);
      else render(view, data);
    } catch (error) {
      if (ctrl !== request) return;
      info.textContent = errorText(error.message);
      record("history", tr("Retry", "Reintentar"), "", () => show(view));
    } finally {
      clearTimeout(timeout);
      if (ctrl === request) request = null;
    }
  }

  function start() {
    if (!client || !navigator.onLine || !window.google?.accounts?.oauth2) {
      status.textContent = tr("Check your connection and try again.", "Comprueba la conexión e inténtalo de nuevo.");
      return;
    }
    const id = ++attempt;
    const oauth = window.google.accounts.oauth2;
    const fail = message => {
      if (attempt !== id || !dialog.open) return;
      clearTimeout(attemptTimer);
      ++attempt;
      authorize.disabled = false;
      status.textContent = message;
    };
    const cancelled = tr("Connection cancelled. Try again when ready.", "Conexión cancelada. Puedes volver a intentarlo.");
    const blocked = tr("Allow pop-ups for VisorTube and try again.", "Permite las ventanas emergentes de VisorTube y vuelve a intentarlo.");
    authorize.disabled = true;
    status.textContent = tr("Choose an account in Google…", "Elige una cuenta en Google…");
    attemptTimer = setTimeout(() => fail(tr("Connection timed out. Try again.", "Se agotó el tiempo. Vuelve a intentarlo.")), 180000);
    try {
      const flow = oauth.initTokenClient({
        client_id: client, scope, include_granted_scopes: false, prompt: "select_account",
        error_callback: error => fail(error?.type === "popup_closed" ? cancelled : blocked),
        callback: response => {
          if (id !== attempt || !dialog.open) return;
          const seconds = Number(response?.expires_in);
          if (response?.error || !response?.access_token || !Number.isFinite(seconds) || seconds < 1 ||
              !oauth.hasGrantedAllScopes(response, scope)) {
            return fail(tr("Read-only YouTube access was not granted. Try another account or cancel.",
              "No se concedió el acceso de lectura a YouTube. Prueba con otra cuenta o cancela."));
          }
          forget("");
          token = response.access_token;
          setProfile({ name: tr("Account", "Cuenta") });
          timer = setTimeout(expired, Math.min(86400, seconds) * 1000);
          show({ type: "channel" });
        },
      });
      flow.requestAccessToken();
    } catch { fail(blocked); }
  }

  async function settings() {
    const id = ++attempt;
    find("#account-title").textContent = profile?.name || tr("Connect your account", "Conecta tu cuenta");
    find("#account-info").textContent = tr(
      "VisorTube reads your channel, subscriptions, playlists and likes from YouTube. Access ends when this tab closes or the session expires. Choose an authorized test account. VisorTube cannot change your account.",
      "VisorTube lee tu canal, suscripciones, listas y vídeos que te gustan en YouTube. El acceso dura hasta que cierres la pestaña o caduque la sesión. Elige la cuenta de prueba autorizada. VisorTube no puede modificar tu cuenta.");
    for (const selector of ["#local-signout", "#disconnect", "#permissions"]) find(selector).hidden = !token;
    authorize.textContent = token ? tr("Switch account", "Cambiar cuenta") : tr("Continue with Google", "Continuar con Google");
    authorize.hidden = !client;
    authorize.disabled = true;
    status.textContent = "";
    dialog.showModal();
    if (!client) {
      status.textContent = tr("Google sign-in is not configured for this site yet. Use the YouTube links in the library.",
        "Todavía no se ha configurado Google para este sitio. Puedes usar los enlaces a YouTube de la biblioteca.");
      return;
    }
    status.textContent = tr("Preparing Google…", "Preparando Google…");
    try {
      await googleLibrary();
      if (attempt !== id) return;
      if (!window.google?.accounts?.oauth2) throw new Error();
      authorize.disabled = false;
      status.textContent = "";
      authorize.focus();
    } catch {
      if (attempt !== id) return;
      status.textContent = tr("Could not load Google. Check your connection and browser settings.",
        "No se pudo cargar Google. Comprueba la conexión y los permisos del navegador.");
    }
  }

  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    clearTimeout(attemptTimer);
    status.textContent = "";
  });
  authorize.addEventListener("click", start);
  connect.addEventListener("click", settings);
  find("#switch").addEventListener("click", settings);
  for (const id of ["#local-signout", "#signout"]) find(id).addEventListener("click", signOut);
  for (const id of ["#revoke", "#disconnect"]) find(id).addEventListener("click", revoke);
  for (const link of document.querySelectorAll("a[data-view]")) {
    link.addEventListener("click", event => {
      if (!token || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (link.dataset.view === "uploads") {
        if (listID(profile?.uploads)) show({ type: "playlist", id: profile.uploads, title: titles.uploads });
        else show({ type: "channel" });
      } else show({ type: link.dataset.view });
    });
  }
  function returnToLibrary() {
    if (current?.parent) show(current.parent);
    else {
      const last = current;
      home();
      find('.grid a[data-view="' + last?.type + '"]')?.focus();
    }
  }
  back.addEventListener("click", returnToLibrary);
  window.addEventListener("pagehide", () => { if (token) forget(""); });
  // Only process URLs canonicalized by the shared Blood parser.
  function browse(link) {
    if (!token || !link) return false;
    const url = new URL(link);
    if (url.origin !== "https://www.youtube.com") return false;
    const list = url.searchParams.get("list");
    const query = url.searchParams.get("search_query");
    const channel = /^\/(?:channel\/)?([^/]+)\/videos$/.exec(url.pathname);
    if (url.pathname === "/results" && query) show({ type: "search", id: query, link });
    else if (url.pathname === "/playlist" && listID(list)) show({ type: "playlist", id: list, link });
    else if (channel) show({ type: "creator", id: decodeURIComponent(channel[1]), link });
    else {
      const shortcut = [...document.querySelectorAll(".grid [data-view]")].find(a => a.href === link);
      if (!shortcut) return false;
      show({ type: shortcut.dataset.view });
    }
    return true;
  }
  find(".brand").addEventListener("click", event => {
    if (!token || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    clearPlayer();
    home();
    heading.focus();
  });
  return { browse, back() { if (current) returnToLibrary(); } };
}

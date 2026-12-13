export function libraryName(file) {
  const name = file.name || "gslides-library.index.json";
  return name === "gslides-library.index.json"
    ? "Principale"
    : name.replace(/^gslides-library - /, "").replace(/\.index\.json$/, "");
}
const api = "https://www.googleapis.com/drive/v3/files";
const folder = "application/vnd.google-apps.folder";
const scopes = [
  "drive.metadata.readonly",
  "presentations.readonly",
  "drive.file",
].map((s) => "https://www.googleapis.com/auth/" + s);
export function login(client_id) {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts)
      return reject(Error("Google Identity non caricato. Riprova."));
    google.accounts.oauth2
      .initTokenClient({
        client_id,
        scope: scopes.join(" "),
        callback: (r) =>
          r.access_token &&
          google.accounts.oauth2.hasGrantedAllScopes(r, ...scopes)
            ? resolve(drive(r.access_token))
            : reject(Error(r.error || "Permessi incompleti")),
        error_callback: (e) => reject(Error(e.type)),
      })
      .requestAccessToken();
  });
}
export function drive(token) {
  async function request(url, opts = {}, attempt = 0) {
    const r = await fetch(url, {
      ...opts,
      headers: { Authorization: "Bearer " + token, ...opts.headers },
    });
    if (
      [429, 500, 502, 503, 504].includes(r.status) &&
      attempt < 5 &&
      !opts.method
    ) {
      await new Promise((ok) => setTimeout(ok, 1100 * 2 ** attempt));
      return request(url, opts, attempt + 1);
    }
    const data = await r.json();
    if (!r.ok)
      throw Error(
        r.status === 401
          ? "Sessione scaduta. Riconnettiti."
          : data.error?.message || r.status,
      );
    return data;
  }
  async function list(q) {
    const all = [];
    let pageToken = "";
    do {
      const data = await request(
        api +
          "?" +
          new URLSearchParams({
            q: "trashed=false and " + q,
            fields:
              "nextPageToken,incompleteSearch,files(id,name,mimeType,modifiedTime,version,capabilities(canListChildren))",
            pageSize: 1000,
            supportsAllDrives: true,
            includeItemsFromAllDrives: true,
            ...(pageToken ? { pageToken } : {}),
          }),
      );
      if (data.incompleteSearch) throw Error("Ricerca Drive incompleta");
      all.push(...data.files);
      pageToken = data.nextPageToken;
    } while (pageToken);
    return all;
  }
  async function scan({ roots, excluded, recursive }, progress = () => {}) {
    let count = 0;
    const visited = new Set(excluded),
      files = new Map();
    async function visit(id, path = "") {
      if (!/^[\w-]+$/.test(id)) throw Error("ID cartella non valido");
      if (visited.has(id)) return;
      visited.add(id);
      const dir = await request(
        api +
          "/" +
          id +
          "?supportsAllDrives=true&fields=name,mimeType,trashed,capabilities(canListChildren)",
      );
      if (
        dir.trashed ||
        dir.mimeType !== folder ||
        !dir.capabilities?.canListChildren
      )
        throw Error("Cartella non accessibile " + id);
      path += dir.name;
      progress(++count, path);
      for (const f of await list(
        "'" +
          id +
          "' in parents and (mimeType='" +
          folder +
          "' or mimeType='application/vnd.google-apps.presentation')",
      )) {
        if (f.mimeType === folder) {
          if (recursive) await visit(f.id, path + " / ");
        } else files.set(f.id, { ...f, folder: id, path });
      }
    }
    for (const id of roots) await visit(id);
    return [...files.values()];
  }
  const lookup = () =>
    list(
      "appProperties has { key='gslidesLibrary' and value='index-v1' } and 'me' in owners",
    );
  async function open(id, items) {
    items = items ?? (await lookup());
    const file = id ? items.find((f) => f.id === id) : items[0];
    if (id && !file) throw Error("Libreria non disponibile. Riconnettiti.");
    const index = file
      ? await request(api + "/" + file.id + "?alt=media")
      : { version: 1, decks: [] };
    if (index.version !== 1 || !Array.isArray(index.decks))
      throw Error("Indice incompatibile");
    return { file, index };
  }
  function checkVersion(items, file) {
    const current = items.find((f) => f.id === file?.id);
    if (!current || current.version !== file.version)
      throw Error("Indice cambiato. Riconnettiti.");
  }
  function filename(items, name, except) {
    name = name.trim();
    if (!name || name.length > 80)
      throw Error("Il nome deve contenere da 1 a 80 caratteri");
    if (
      items.some(
        (f) =>
          f.id !== except &&
          libraryName(f).toLowerCase() === name.toLowerCase(),
      )
    )
      throw Error("Nome della libreria già in uso");
    return name === "Principale"
      ? "gslides-library.index.json"
      : "gslides-library - " + name + ".index.json";
  }
  async function changeIndex(file, patch) {
    const items = await lookup();
    checkVersion(items, file);
    return request(
      api +
        "/" +
        encodeURIComponent(file.id) +
        "?fields=id,version,name,trashed",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch(items)),
      },
    );
  }
  const rename = (file, name) =>
    changeIndex(file, (items) => ({ name: filename(items, name, file.id) }));
  const trash = (file) => changeIndex(file, () => ({ trashed: true }));
  async function save(file, index, name = "Principale") {
    const items = await lookup();
    if (file) checkVersion(items, file);
    const url = api.replace("/drive", "/upload/drive");
    const body = JSON.stringify(index);
    const fields = "fields=id,version,name";
    if (file)
      return request(url + "/" + file.id + "?uploadType=media&" + fields, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body,
      });
    const meta = {
      name: filename(items, name),
      mimeType: "application/json",
      appProperties: { gslidesLibrary: "index-v1" },
    };
    const b = crypto.randomUUID();
    return request(url + "?uploadType=multipart&" + fields, {
      method: "POST",
      headers: { "Content-Type": "multipart/related; boundary=" + b },
      body:
        "--" +
        b +
        "\r\nContent-Type: application/json\r\n\r\n" +
        JSON.stringify(meta) +
        "\r\n--" +
        b +
        "\r\nContent-Type: application/json\r\n\r\n" +
        body +
        "\r\n--" +
        b +
        "--",
    });
  }
  const load = (id) =>
    request(
      "https://slides.googleapis.com/v1/presentations/" +
        id +
        "?fields=slides(objectId,pageElements(shape(text,placeholder),table,wordArt,elementGroup),slideProperties(notesPage(notesProperties,pageElements(objectId,shape(text)))))",
    );
  async function thumbnail(deck, page) {
    const { contentUrl } = await request(
      "https://slides.googleapis.com/v1/presentations/" +
        encodeURIComponent(deck) +
        "/pages/" +
        encodeURIComponent(page) +
        "/thumbnail?thumbnailProperties.thumbnailSize=LARGE&thumbnailProperties.mimeType=PNG",
    );
    if (!contentUrl) throw Error("Immagine non disponibile");
    return contentUrl;
  }
  return {
    libraries: lookup,
    rename,
    trash,
    open,
    scan,
    save,
    load,
    thumbnail,
  };
}

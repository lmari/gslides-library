import { login, libraryName } from "./drive.mjs";
import { sync, terms, matches } from "./core.mjs";
const $ = (id) => document.getElementById(id);
let api,
  file,
  decks = [],
  hits = [],
  selected = -1,
  words = [],
  active;
const message = (t) => ($("status").textContent = t);
$("client").value = localStorage.getItem("gslides-client") || "";
function showSettings(visible) {
  $("setup").hidden = !visible;
  $("options").setAttribute("aria-expanded", String(visible));
}
$("options").onclick = () => showSettings($("setup").hidden);
function ids(key) {
  return $(key)
    .value.trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((s) => {
      const id = s.match(/\/folders\/([\w-]+)/)?.[1] || s;
      if (!/^[\w-]+$/.test(id)) throw Error("URL o ID non valido " + s);
      return id;
    });
}
let libraries = [],
  dirty = false;
const controls = ["name", "roots", "excluded", "recursive"];
for (const id of controls)
  $(id).oninput = () => {
    dirty = true;
  };
function picker() {
  const labels = libraries.map(libraryName);
  $("library").replaceChildren(
    ...libraries.map(
      (f, i) =>
        new Option(
          labels[i] +
            (labels.indexOf(labels[i]) !== labels.lastIndexOf(labels[i])
              ? " · " + f.id.slice(-6)
              : ""),
          f.id,
        ),
    ),
    new Option("+ Nuova libreria", ""),
  );
  $("library").value = file?.id || "";
  $("rename").hidden = $("trash").hidden = !file;
  $("picker").hidden = !api;
  $("librarySettings").hidden = !api;
  $("libraryHeading").textContent = file
    ? "Libreria corrente · " + libraryName(file)
    : "Nuova libreria";
  $("client").readOnly = !!api;
  $("naming").hidden = !api || !!file;
  $("update").textContent = file ? "Aggiorna indice" : "Crea e indicizza";
}
function selectLibrary(data) {
  file = data.file;
  const c = data.index.config;
  $("roots").value = c?.roots.join("\n") || "";
  $("excluded").value = c?.excluded.join("\n") || "";
  $("recursive").checked = c?.recursive ?? true;
  $("name").value = libraries.length ? "" : "Principale";
  $("query").value = "";
  dirty = false;
  picker();
  display(data.index);
  showSettings(!c);
  if (!file)
    message("Scegli un nome e le cartelle, poi premi Crea e indicizza.");
}
$("library").onchange = () =>
  run(async () => {
    const id = $("library").value;
    if (
      dirty &&
      !confirm("Cambiare libreria e scartare le modifiche non salvate?")
    )
      return;
    if (!id) return selectLibrary({ index: { decks: [] } });
    message("Apertura libreria…");
    const data = await api.open(id);
    selectLibrary(data);
    localStorage.setItem("gslides-last", id);
  });
function rememberFile() {
  libraries = [...libraries.filter((f) => f.id !== file.id), file].sort(
    (a, b) => libraryName(a).localeCompare(libraryName(b), "it"),
  );
  localStorage.setItem("gslides-last", file.id);

  picker();
}
$("rename").onclick = () =>
  run(async () => {
    if (!file) return;
    const old = libraryName(file);
    const name = prompt("Nuovo nome della libreria «" + old + "»", old)?.trim();
    if (name === undefined || name === old) return;
    message("Rinomina in corso…");
    file = await api.rename(file, name);
    rememberFile();
    message("Libreria rinominata in «" + libraryName(file) + "».");
  });
$("trash").onclick = () =>
  run(async () => {
    if (!file) return;
    const label = $("library").selectedOptions[0].text;
    if (
      !confirm(
        "Spostare nel cestino di Google Drive l’indice della libreria «" +
          label +
          "»?\n\n" +
          file.name +
          "\n\nLe presentazioni e le altre librerie rimarranno intatte." +
          (dirty ? " Le modifiche non salvate andranno perse." : ""),
      )
    )
      return;
    message("Spostamento nel cestino…");
    await api.trash(file);
    libraries = libraries.filter((f) => f.id !== file.id);
    localStorage.removeItem("gslides-last");
    selectLibrary({ index: { decks: [] } });
    const notice = "Indice di «" + label + "» spostato nel cestino.";
    if (libraries.length) {
      try {
        selectLibrary(await api.open(libraries[0].id));
        localStorage.setItem("gslides-last", file.id);
      } catch (e) {
        message(
          notice + " Impossibile aprire la libreria successiva. " + e.message,
        );
        return;
      }
    }
    message(
      notice +
        (file
          ? " Libreria aperta: " + libraryName(file)
          : " Puoi creare una nuova libreria."),
    );
  });
async function run(fn) {
  for (const id of [
    ...controls,
    "rename",
    "trash",
    "library",
    "client",
    "connect",
    "update",
  ])
    $(id).disabled = true;
  try {
    await fn();
  } catch (e) {
    message("Operazione interrotta · " + e.message);
    showSettings(true);
  } finally {
    for (const id of [...controls, "rename", "trash", "library"])
      $(id).disabled = false;
    $("library").value = file?.id || "";
    $("progress").hidden = true;
    $("update").hidden = !api;
    $("client").disabled = false;
    $("connect").disabled = false;
    $("update").disabled = !api;
  }
}
$("connect").onclick = () =>
  run(async () => {
    if (api) {
      api = file = null;
      libraries = [];
      dirty = false;
      picker();
      $("name").value = "";
      $("roots").value = $("excluded").value = "";
      display({ decks: [] });

      $("connect").textContent = "Connetti Drive";
      showSettings(true);
      message("Disconnesso");
      return;
    }
    const client = $("client").value.trim();
    if (!client.endsWith(".apps.googleusercontent.com"))
      throw Error("Inserisci l’ID client OAuth web");
    localStorage.setItem("gslides-client", client);
    message("Connessione a Google Drive…");
    const session = await login(client);
    const items = await session.libraries();
    const last = items.find(
      (f) => f.id === localStorage.getItem("gslides-last"),
    );
    const data = await session.open(last?.id, items);
    api = session;
    libraries = items;
    selectLibrary(data);

    $("connect").textContent = "Disconnetti";
  });
$("update").onclick = () =>
  run(async () => {
    const name = $("name").value.trim();
    if (
      !file &&
      (!name ||
        libraries.some(
          (f) => libraryName(f).toLowerCase() === name.toLowerCase(),
        ))
    )
      throw Error("Scegli un nome nuovo per la libreria");
    const config = {
      roots: ids("roots"),
      excluded: ids("excluded"),
      recursive: $("recursive").checked,
    };
    if (!config.roots.length) throw Error("Specifica almeno una cartella");
    const bar = $("progress");
    bar.removeAttribute("value");
    bar.hidden = false;
    message("Lettura cartelle…");
    const files = await api.scan(config, (n, path) =>
      message("Scansione · cartella " + n + " · " + path),
    );
    const found = new Set(files.map((f) => f.id));
    const removed = decks.filter((d) => !found.has(d.id));
    if (
      removed.length &&
      !confirm(
        "Rimuovere solo dall’indice " +
          removed.length +
          " presentazioni?\n" +
          removed
            .slice(0, 8)
            .map((d) => d.name)
            .join("\n"),
      )
    )
      return message("Aggiornamento annullato");
    const next = await sync(decks, files, api.load, (done, total, name) => {
      bar.max = total;
      bar.value = done;
      message(
        Math.floor((100 * done) / total) +
          "% · " +
          done +
          " / " +
          total +
          " deck elaborati · In corso: " +
          name,
      );
    });
    const index = {
      version: 1,
      config,
      updatedAt: new Date().toISOString(),
      decks: next,
    };
    bar.removeAttribute("value");
    message(next.length + " deck elaborati · Salvataggio su Drive…");
    file = await api.save(file, index, name);
    dirty = false;
    rememberFile();
    display(index);
    showSettings(false);
  });
function options(key, label, items) {
  $(key).replaceChildren(
    new Option(label, ""),
    ...items.map(([id, name]) => new Option(name, id)),
  );
}
function display(index) {
  decks = index.decks;
  options(
    "folder",
    "Tutte le cartelle",
    [...new Map(decks.map((d) => [d.folder, d.path]))].sort((a, b) =>
      a[1].localeCompare(b[1]),
    ),
  );
  filter();
  message(
    index.updatedAt
      ? decks.length +
          " presentazioni · " +
          decks.reduce((n, d) => n + d.slides.length, 0) +
          " slide · " +
          new Date(index.updatedAt).toLocaleString("it-IT")
      : "Nessun indice. Configura le cartelle e premi Aggiorna indice.",
  );
}
function inside(d) {
  return !$("folder").value || d.folder === $("folder").value;
}
function filter() {
  options(
    "deck",
    "Tutte le presentazioni",
    decks.filter(inside).map((d) => [d.id, d.name]),
  );
  search();
}
function search() {
  words = terms($("query").value);
  hits = [];
  for (const d of decks) {
    if (!inside(d) || ($("deck").value && d.id !== $("deck").value)) continue;
    for (const s of d.slides) {
      const text = (
        s.text + ($("notes").checked && s.notes ? " Note · " + s.notes : "")
      ).replace(/\s+/g, " ");
      if (matches(text, words, $("logic").selectedIndex === 1))
        hits.push({ d, s, text });
    }
  }
  selected = -1;
  active = null;
  $("count").textContent = hits.length + " risultati · ↑ ↓";
  $("results").replaceChildren();
  $("viewer").hidden = true;
  $("empty").hidden = false;
  clearImage();
  $("detail").textContent = $("title").textContent = "";
  $("edit").removeAttribute("href");
  renderDecks();
}
function highlight(node, text) {
  node.replaceChildren();
  const lower = text.toLowerCase();
  let pos = 0;
  while (pos < text.length) {
    const choices = words
      .map((w) => [lower.indexOf(w, pos), w.length])
      .filter(([i]) => i >= 0)
      .sort((a, b) => a[0] - b[0]);
    if (!choices.length) {
      node.append(text.slice(pos));
      break;
    }
    const [i, n] = choices[0],
      mark = document.createElement("mark");
    mark.textContent = text.slice(i, i + n);
    node.append(text.slice(pos, i), mark);
    pos = i + n;
  }
}
function renderDecks() {
  const groups = new Map();
  hits.forEach((hit, i) => {
    if (!groups.has(hit.d)) groups.set(hit.d, []);
    groups.get(hit.d).push(i);
  });
  $("count").textContent =
    groups.size + " deck · " + hits.length + " slide · ↑ ↓";
  for (const [d, indices] of groups) {
    const group = document.createElement("details");
    const head = document.createElement("summary");
    head.textContent = d.name;
    head.title = d.path;
    const count = document.createElement("span");
    count.textContent =
      indices.length === d.slides.length
        ? indices.length
        : indices.length + " / " + d.slides.length;
    head.append(count);
    group.append(head);
    // Build rows only on first expansion, including keyboard navigation.
    const expand = () => {
      if (group.children.length > 1) return;
      for (const i of indices) {
        const hit = hits[i],
          { s, text } = hit;
        const b = document.createElement("button");
        hit.button = b;
        const title = s.title?.replace(/\s+/g, " ").trim();
        const line =
          s.text
            .split("\n")
            .find((t) => t.trim())
            ?.trim() || "";
        const label =
          title ||
          (line.length > 95 ? line.slice(0, 95) + "…" : line) ||
          "Senza testo";
        highlight(b, label);
        const number = document.createElement("span");
        number.textContent = s.number;
        b.prepend(number);
        if (!title) b.className = "excerpt";
        if (words.length) {
          const offsets = words
            .filter((w) => !label.toLowerCase().includes(w))
            .map((w) => text.toLowerCase().indexOf(w))
            .filter((n) => n >= 0);
          if (offsets.length) {
            const start = Math.max(0, Math.min(...offsets) - 42);
            const excerpt = document.createElement("small");
            highlight(
              excerpt,
              (start ? "…" : "") +
                text.slice(start, start + 140) +
                (text.length > start + 140 ? "…" : ""),
            );
            b.append(excerpt);
          }
        }
        b.onclick = () => choose(i);
        group.append(b);
      }
    };
    for (const i of indices) Object.assign(hits[i], { group, expand });
    group.ontoggle = () => {
      if (group.open) expand();
    };
    if (groups.size === 1 || (words.length && hits.length <= 60)) {
      group.open = true;
      expand();
    }
    $("results").append(group);
  }
}
function choose(i) {
  const hit = hits[i];
  if (!hit) return;
  hits[selected]?.button?.removeAttribute("aria-current");
  selected = i;
  hit.group.open = true;
  hit.expand();
  hit.button.setAttribute("aria-current", "true");
  hit.button.scrollIntoView({ block: "nearest" });
  preview(hit.d, hit.s);
}
let pending;
function clearImage() {
  clearTimeout(pending);
  const img = $("image");
  img.onload = img.onerror = null;
  img.hidden = true;
  img.removeAttribute("src");
  $("imageStatus").textContent = "";
}
function loadImage(selection) {
  clearImage();
  const { d, s } = selection;
  const status = $("imageStatus");
  status.textContent = "Caricamento anteprima…";
  pending = setTimeout(async () => {
    try {
      const url = await api.thumbnail(d.id, s.id);
      if (active !== selection) return;
      const img = $("image");
      img.alt = d.name + " · Slide " + s.number;
      img.onload = () => {
        img.hidden = false;
        status.textContent = "";
      };
      img.onerror = () => {
        status.textContent =
          "Immagine non disponibile. Apri la slide in Google Slides.";
      };
      img.src = url;
    } catch (e) {
      if (active === selection)
        status.textContent = "Anteprima non disponibile · " + e.message;
    }
  }, 200);
}
function preview(d, s) {
  active = { d, s };
  $("empty").hidden = true;
  $("viewer").hidden = false;
  $("title").textContent = d.name + " · " + s.number + " / " + d.slides.length;
  const base =
    "https://docs.google.com/presentation/d/" + encodeURIComponent(d.id) + "/";
  const id = encodeURIComponent(s.id);
  $("edit").href = base + "edit#slide=id." + id;
  loadImage(active);
  $("prev").disabled = s.number === 1;
  $("next").disabled = s.number === d.slides.length;
  highlight(
    $("detail"),
    s.text + ($("notes").checked && s.notes ? "\n\nNote · " + s.notes : ""),
  );
}
$("prev").onclick = () =>
  preview(active.d, active.d.slides[active.s.number - 2]);
$("next").onclick = () => preview(active.d, active.d.slides[active.s.number]);
$("folder").onchange = filter;
for (const key of ["query", "deck", "notes", "logic"]) $(key).oninput = search;
document.onkeydown = (e) => {
  if (
    e.target.matches("select,textarea,#client") ||
    !["ArrowDown", "ArrowUp"].includes(e.key)
  )
    return;
  e.preventDefault();
  choose(Math.max(0, selected + (e.key === "ArrowDown" ? 1 : -1)));
};
display({ decks: [] });
message(
  "Inserisci l’ID client e connetti Drive. Al primo accesso indica le cartelle da indicizzare.",
);
